"""
Single-file Owner / Executive Dashboard API (erp_core/backend/dashboard.py)

Zero new database tables. Read-only consolidated endpoint strictly isolated
per tenant via `tenant_db`:
    GET /api/dashboard/owner/?from_date=YYYY-MM-DD&to_date=YYYY-MM-DD

Returns everything a business owner needs in one fast payload:
  - Profit & Loss waterfall (Revenue, COGS, Gross Profit, Salaries, OpEx, Net Profit & Margins)
  - 6-Month Revenue vs Expense vs Net Profit trend series
  - Expense breakdown slices (for Donut chart)
  - Cash & Bank liquidity + Money In / Out + Unreconciled count
  - Receivables vs Payables & Aging buckets (Current, 1-30, 31-60, 61-90, 90+)
  - GST / Tax net payable or credit position
  - Inventory valuation & low-stock alerts
  - Top 5 Customers & Top 5 Selling Items
  - CRM Pipeline, Manufacturing & HRM/Payroll pulse
  - Clickable Action Alerts & Latest 10 posted business vouchers
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP

from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from tenant_db import connection

_TWO_DP = Decimal("0.01")
_ZERO = Decimal("0.00")


def _dec(val) -> Decimal:
    if val is None or val == "":
        return _ZERO
    return Decimal(str(val)).quantize(_TWO_DP, rounding=ROUND_HALF_UP)


def _s(val) -> str:
    return "" if val is None else str(val).strip()


def _parse_date(val) -> date:
    if isinstance(val, date):
        return val
    try:
        return date.fromisoformat(str(val or "").strip()[:10])
    except ValueError:
        return date.today()


def _safe_rows(cursor, sql: str, params=None) -> list[dict]:
    cursor.execute(sql, params or [])
    if not cursor.description:
        return []
    cols = [c[0] for c in cursor.description]
    out = []
    for row in cursor.fetchall():
        d = {}
        for k, v in zip(cols, row):
            if isinstance(v, Decimal):
                d[k] = str(v)
            elif hasattr(v, "isoformat"):
                d[k] = v.isoformat()
            else:
                d[k] = v
        out.append(d)
    return out


def _safe_one(cursor, sql: str, params=None, default=None):
    try:
        cursor.execute(sql, params or [])
        row = cursor.fetchone()
        return row if row is not None else default
    except Exception:
        return default


def _safe_try(fn, fallback):
    try:
        return fn()
    except Exception:
        return fallback


def _pct(num: Decimal, denom: Decimal) -> float:
    if denom <= _ZERO:
        return 0.0
    return round(float((num / denom) * Decimal("100")), 1)


def _last_n_months(ref: date, n: int = 6) -> list[tuple[int, int, str]]:
    out = []
    y, m = ref.year, ref.month
    for _ in range(n):
        label = date(y, m, 1).strftime("%b %y")
        out.append((y, m, label))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    out.reverse()
    return out


def _aging_buckets(cursor, table: str, ref_date: date) -> dict:
    rows = _safe_try(
        lambda: _safe_rows(
            cursor,
            f"SELECT posting_date, due_date, outstanding_amount FROM {table} WHERE status='Submitted' AND outstanding_amount > 0",
        ),
        [],
    )
    b = {"current": _ZERO, "d1_30": _ZERO, "d31_60": _ZERO, "d61_90": _ZERO, "d90_plus": _ZERO}
    overdue_count = 0
    for r in rows:
        due = _parse_date(r.get("due_date") or r.get("posting_date"))
        age = (ref_date - due).days
        amt = _dec(r.get("outstanding_amount"))
        if age <= 0:
            b["current"] += amt
        else:
            overdue_count += 1
            if age <= 30:
                b["d1_30"] += amt
            elif age <= 60:
                b["d31_60"] += amt
            elif age <= 90:
                b["d61_90"] += amt
            else:
                b["d90_plus"] += amt
    total = sum(b.values(), _ZERO).quantize(_TWO_DP)
    return {
        "total": str(total),
        "overdue_count": overdue_count,
        "overdue_total": str((total - b["current"]).quantize(_TWO_DP)),
        "current": str(b["current"].quantize(_TWO_DP)),
        "days_1_30": str(b["d1_30"].quantize(_TWO_DP)),
        "days_31_60": str(b["d31_60"].quantize(_TWO_DP)),
        "days_61_90": str(b["d61_90"].quantize(_TWO_DP)),
        "days_90_plus": str(b["d90_plus"].quantize(_TWO_DP)),
    }


def _build_owner_dashboard(cursor, params: dict) -> dict:
    today = date.today()
    f_date = _s(params.get("from_date"))
    t_date = _s(params.get("to_date")) or today.isoformat()
    ref_date = _parse_date(t_date)

    # ---- 1. Profit & Loss Waterfall (from GL entries) ----
    gl_clauses, gl_params = [], []
    if f_date:
        gl_clauses.append("g.posting_date >= %s")
        gl_params.append(f_date)
    if t_date:
        gl_clauses.append("g.posting_date <= %s")
        gl_params.append(t_date)
    gl_where = f"WHERE {' AND '.join(gl_clauses)}" if gl_clauses else ""

    pl_rows = _safe_try(
        lambda: _safe_rows(
            cursor,
            f"""
            SELECT a.root_type, a.account_code, a.account_name, a.account_type,
                   COALESCE(SUM(g.debit), 0) AS dr, COALESCE(SUM(g.credit), 0) AS cr
            FROM acc_account a
            JOIN acc_gl_entries g ON g.account_code = a.account_code
            {gl_where}
            GROUP BY a.root_type, a.account_code, a.account_name, a.account_type
            """,
            gl_params,
        ),
        [],
    )

    total_income = _ZERO
    total_expense = _ZERO
    cogs = _ZERO
    salaries = _ZERO
    operating_exp = _ZERO
    expense_slices = []

    for r in pl_rows:
        rt = r.get("root_type")
        dr, cr = _dec(r.get("dr")), _dec(r.get("cr"))
        if rt == "Income":
            amt = cr - dr
            total_income += amt
        elif rt == "Expense":
            amt = dr - cr
            if amt == _ZERO:
                continue
            total_expense += amt
            code = str(r.get("account_code") or "")
            if code in {"5010", "5020", "5030"} or r.get("account_type") in {"Cost of Goods Sold", "Direct Expense"}:
                cogs += amt
            elif code == "5410" or "salary" in str(r.get("account_name") or "").lower():
                salaries += amt
            else:
                operating_exp += amt
            if amt > _ZERO:
                expense_slices.append({
                    "account_code": code,
                    "label": r.get("account_name") or code,
                    "amount": str(amt.quantize(_TWO_DP)),
                })

    expense_slices.sort(key=lambda x: _dec(x["amount"]), reverse=True)
    top_expenses = expense_slices[:6]
    if len(expense_slices) > 6:
        other_amt = sum((_dec(x["amount"]) for x in expense_slices[6:]), _ZERO)
        if other_amt > _ZERO:
            top_expenses.append({"account_code": "OTHER", "label": "Other Expenses", "amount": str(other_amt)})

    gross_profit = (total_income - cogs).quantize(_TWO_DP)
    net_profit = (total_income - total_expense).quantize(_TWO_DP)

    pnl = {
        "total_income": str(total_income.quantize(_TWO_DP)),
        "cogs": str(cogs.quantize(_TWO_DP)),
        "gross_profit": str(gross_profit),
        "gross_margin_pct": _pct(gross_profit, total_income),
        "salaries": str(salaries.quantize(_TWO_DP)),
        "operating_expenses": str(operating_exp.quantize(_TWO_DP)),
        "total_expense": str(total_expense.quantize(_TWO_DP)),
        "net_profit": str(net_profit),
        "net_margin_pct": _pct(net_profit, total_income),
        "expense_breakdown": top_expenses,
    }

    # ---- 2. 6-Month Revenue vs Expense vs Net Profit Trend ----
    months = _last_n_months(ref_date, 6)
    first_y, first_m, _ = months[0]
    trend_start = date(first_y, first_m, 1).isoformat()
    trend_raw = _safe_try(
        lambda: _safe_rows(
            cursor,
            """
            SELECT YEAR(g.posting_date) AS yr, MONTH(g.posting_date) AS mo,
                   a.root_type, COALESCE(SUM(g.debit), 0) AS dr, COALESCE(SUM(g.credit), 0) AS cr
            FROM acc_gl_entries g
            JOIN acc_account a ON a.account_code = g.account_code
            WHERE g.posting_date >= %s AND a.root_type IN ('Income', 'Expense')
            GROUP BY YEAR(g.posting_date), MONTH(g.posting_date), a.root_type
            """,
            [trend_start],
        ),
        [],
    )
    trend_map = {(y, m): {"inc": _ZERO, "exp": _ZERO} for y, m, _ in months}
    for r in trend_raw:
        key = (int(r["yr"]), int(r["mo"]))
        if key not in trend_map:
            continue
        if r["root_type"] == "Income":
            trend_map[key]["inc"] += _dec(r["cr"]) - _dec(r["dr"])
        else:
            trend_map[key]["exp"] += _dec(r["dr"]) - _dec(r["cr"])

    monthly_trend = []
    for y, m, label in months:
        inc = trend_map[(y, m)]["inc"].quantize(_TWO_DP)
        exp = trend_map[(y, m)]["exp"].quantize(_TWO_DP)
        prof = (inc - exp).quantize(_TWO_DP)
        monthly_trend.append({
            "label": label,
            "revenue": str(inc),
            "expense": str(exp),
            "profit": str(prof),
            "margin_pct": _pct(prof, inc),
        })

    # ---- 3. Cash & Bank Liquidity ----
    bank_rows = _safe_try(
        lambda: _safe_rows(
            cursor,
            "SELECT bank_code, bank_account_name, gl_account_code, account_category, opening_balance FROM acc_bank_account WHERE disabled=0 ORDER BY is_default DESC, bank_code ASC",
        ),
        [],
    )
    bank_accounts = []
    total_cash_bank = _ZERO
    for b in bank_rows:
        gl_row = _safe_one(
            cursor,
            "SELECT COALESCE(SUM(debit - credit), 0) FROM acc_gl_entries WHERE account_code=%s",
            [b["gl_account_code"]],
            (_ZERO,),
        )
        bal = (_dec(b.get("opening_balance")) + _dec(gl_row[0])).quantize(_TWO_DP)
        total_cash_bank += bal
        bank_accounts.append({
            "bank_code": b["bank_code"],
            "name": b["bank_account_name"],
            "category": b["account_category"],
            "balance": str(bal),
        })

    bt_cl, bt_pa = ["status='Submitted'"], []
    if f_date:
        bt_cl.append("posting_date >= %s"); bt_pa.append(f_date)
    if t_date:
        bt_cl.append("posting_date <= %s"); bt_pa.append(t_date)
    bt_agg = _safe_one(
        cursor,
        f"""
        SELECT
            COALESCE(SUM(CASE WHEN txn_type='Bank Deposit' THEN amount ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN txn_type='Bank Credit' THEN amount ELSE 0 END), 0)
        FROM acc_bank_transaction WHERE {' AND '.join(bt_cl)}
        """,
        bt_pa,
        (_ZERO, _ZERO),
    )
    unrec_row = _safe_one(
        cursor,
        "SELECT COUNT(*) FROM acc_bank_transaction WHERE status='Submitted' AND is_reconciled=0",
        [],
        (0,),
    )
    banking = {
        "total_balance": str(total_cash_bank.quantize(_TWO_DP)),
        "money_in": str(_dec(bt_agg[0])),
        "money_out": str(_dec(bt_agg[1])),
        "net_cash_flow": str((_dec(bt_agg[0]) - _dec(bt_agg[1])).quantize(_TWO_DP)),
        "unreconciled_count": int(unrec_row[0] or 0),
        "accounts": bank_accounts,
    }

    # ---- 4. Receivables & Payables Aging ----
    ar = _aging_buckets(cursor, "sales_invoice", ref_date)
    ap = _aging_buckets(cursor, "purchase_invoice", ref_date)

    # ---- 5. GST / Tax Position ----
    def _tax_sum(tbl):
        cl, pa = ["status='Submitted'"], []
        if f_date: cl.append("posting_date >= %s"); pa.append(f_date)
        if t_date: cl.append("posting_date <= %s"); pa.append(t_date)
        row = _safe_one(cursor, f"SELECT COUNT(*), COALESCE(SUM(tax_total),0), COALESCE(SUM(grand_total),0) FROM {tbl} WHERE {' AND '.join(cl)}", pa, (0, _ZERO, _ZERO))
        return int(row[0] or 0), _dec(row[1]), _dec(row[2])

    si_cnt, si_tax, si_tot = _tax_sum("sales_invoice")
    _, sr_tax, sr_tot = _tax_sum("sales_return")
    pi_cnt, pi_tax, pi_tot = _tax_sum("purchase_invoice")
    _, pr_tax, pr_tot = _tax_sum("purchase_return")
    out_tax = (si_tax - sr_tax).quantize(_TWO_DP)
    in_tax = (pi_tax - pr_tax).quantize(_TWO_DP)
    tax = {
        "output_tax": str(out_tax),
        "input_tax": str(in_tax),
        "net_tax": str((out_tax - in_tax).quantize(_TWO_DP)),
        "sales_invoice_count": si_cnt,
        "sales_total": str((si_tot - sr_tot).quantize(_TWO_DP)),
        "purchase_bill_count": pi_cnt,
        "purchase_total": str((pi_tot - pr_tot).quantize(_TWO_DP)),
    }

    # ---- 6. Inventory Valuation & Low Stock ----
    inv_row = _safe_one(cursor, "SELECT COUNT(*), COALESCE(SUM(stock_value), 0) FROM stock_bin", [], (0, _ZERO))
    low_row = _safe_one(
        cursor,
        """
        SELECT COUNT(*) FROM (
            SELECT it.item_code
            FROM inventory_item it
            LEFT JOIN stock_bin b ON b.item_code = it.item_code
            WHERE it.disabled=0 AND it.maintain_stock=1
            GROUP BY it.item_code, it.reorder_level
            HAVING COALESCE(SUM(b.actual_qty), 0) <= it.reorder_level AND it.reorder_level > 0
        ) t
        """,
        [],
        (0,),
    )
    inventory = {
        "sku_count": int(inv_row[0] or 0),
        "total_value": str(_dec(inv_row[1])),
        "low_stock_count": int(low_row[0] or 0),
    }

    # ---- 7. Top 5 Customers & Top 5 Selling Items ----
    c_cl, c_pa = ["status='Submitted'"], []
    if f_date: c_cl.append("posting_date >= %s"); c_pa.append(f_date)
    if t_date: c_cl.append("posting_date <= %s"); c_pa.append(t_date)
    top_customers = _safe_try(
        lambda: _safe_rows(
            cursor,
            f"""
            SELECT customer_code, customer_name, COUNT(*) AS invoices,
                   SUM(grand_total) AS revenue, SUM(outstanding_amount) AS outstanding
            FROM sales_invoice WHERE {' AND '.join(c_cl)}
            GROUP BY customer_code, customer_name ORDER BY revenue DESC LIMIT 5
            """,
            c_pa,
        ),
        [],
    )
    ic_cl, ic_pa = ["i.status='Submitted'"], []
    if f_date: ic_cl.append("i.posting_date >= %s"); ic_pa.append(f_date)
    if t_date: ic_cl.append("i.posting_date <= %s"); ic_pa.append(t_date)
    top_items = _safe_try(
        lambda: _safe_rows(
            cursor,
            f"""
            SELECT d.item_code, COALESCE(it.item_name, d.item_code) AS item_name,
                   SUM(d.qty) AS qty_sold, SUM(d.line_amount) AS revenue
            FROM sales_invoice_details d
            JOIN sales_invoice i ON i.id = d.parent_id
            LEFT JOIN inventory_item it ON it.item_code = d.item_code
            WHERE {' AND '.join(ic_cl)}
            GROUP BY d.item_code, it.item_name ORDER BY revenue DESC LIMIT 5
            """,
            ic_pa,
        ),
        [],
    )

    # ---- 8. CRM Pipeline Pulse ----
    crm_leads = _safe_one(cursor, "SELECT COUNT(*) FROM crm_lead WHERE status IN ('Lead','Open','Replied','Opportunity','Quotation')", [], (0,))
    crm_opp = _safe_one(cursor, "SELECT COUNT(*), COALESCE(SUM(estimated_amount),0), COALESCE(SUM(estimated_amount * probability / 100),0) FROM crm_opportunity WHERE status IN ('Open','Quotation')", [], (0, _ZERO, _ZERO))
    crm_quotes = _safe_one(cursor, "SELECT COUNT(*) FROM crm_quotation WHERE status IN ('Sent','Accepted')", [], (0,))
    crm_overdue = _safe_one(cursor, "SELECT COUNT(*) FROM crm_activity WHERE status='Open' AND due_date < %s", [today.isoformat()], (0,))
    crm = {
        "open_leads": int(crm_leads[0] or 0),
        "active_deals": int(crm_opp[0] or 0),
        "pipeline_value": str(_dec(crm_opp[1])),
        "weighted_forecast": str(_dec(crm_opp[2])),
        "pending_quotes": int(crm_quotes[0] or 0),
        "overdue_followups": int(crm_overdue[0] or 0),
    }

    # ---- 9. Manufacturing Pulse ----
    wo_open = _safe_one(cursor, "SELECT COUNT(*) FROM mfg_work_order WHERE status IN ('Draft','Submitted')", [], (0,))
    pe_agg = _safe_one(cursor, "SELECT COALESCE(SUM(qty_produced),0), COALESCE(SUM(total_cost),0) FROM mfg_production_entry WHERE status='Submitted'", [], (_ZERO, _ZERO))
    manufacturing = {
        "open_work_orders": int(wo_open[0] or 0),
        "qty_produced": str(_dec(pe_agg[0])),
        "production_cost": str(_dec(pe_agg[1])),
    }

    # ---- 10. HRM & Payroll Pulse ----
    emp_cnt = _safe_one(cursor, "SELECT COUNT(*) FROM hrm_employee WHERE status='Active'", [], (0,))
    att_today = _safe_one(
        cursor,
        """
        SELECT
            SUM(CASE WHEN status IN ('Present','Work From Home') THEN 1 ELSE 0 END),
            SUM(CASE WHEN status='Absent' THEN 1 ELSE 0 END),
            SUM(CASE WHEN status='On Leave' THEN 1 ELSE 0 END)
        FROM hrm_attendance WHERE attendance_date=%s
        """,
        [today.isoformat()],
        (0, 0, 0),
    )
    leave_pend = _safe_one(cursor, "SELECT COUNT(*) FROM hrm_leave_request WHERE status='Pending'", [], (0,))
    pay_row = _safe_one(
        cursor,
        "SELECT COALESCE(SUM(net_pay), 0) FROM hrm_salary_slip WHERE payroll_month=%s AND payroll_year=%s AND status != 'Cancelled'",
        [today.month, today.year],
        (_ZERO,),
    )
    hrm = {
        "active_employees": int(emp_cnt[0] or 0),
        "present_today": int(att_today[0] or 0),
        "absent_today": int(att_today[1] or 0),
        "on_leave_today": int(att_today[2] or 0),
        "pending_leaves": int(leave_pend[0] or 0),
        "monthly_payroll": str(_dec(pay_row[0])),
    }

    # ---- 11. Action Alerts ----
    alerts = []
    if ar["overdue_count"] > 0:
        alerts.append({"severity": "high", "label": f"{ar['overdue_count']} overdue customer invoice(s)", "value": ar["overdue_total"], "route": "/sales"})
    if ap["overdue_count"] > 0:
        alerts.append({"severity": "medium", "label": f"{ap['overdue_count']} overdue supplier bill(s)", "value": ap["overdue_total"], "route": "/purchase"})
    if inventory["low_stock_count"] > 0:
        alerts.append({"severity": "medium", "label": f"{inventory['low_stock_count']} item(s) at or below reorder level", "value": "", "route": "/inventory"})
    if hrm["pending_leaves"] > 0:
        alerts.append({"severity": "info", "label": f"{hrm['pending_leaves']} pending leave approval(s)", "value": "", "route": "/hrm"})
    if banking["unreconciled_count"] > 0:
        alerts.append({"severity": "info", "label": f"{banking['unreconciled_count']} unreconciled bank entry(ies)", "value": "", "route": "/accounts"})
    if crm["overdue_followups"] > 0:
        alerts.append({"severity": "info", "label": f"{crm['overdue_followups']} overdue CRM follow-up(s)", "value": "", "route": "/customer"})

    # ---- 12. Recent Posted Business Activity ----
    recent_activity = _safe_try(
        lambda: _safe_rows(
            cursor,
            """
            SELECT posting_date, module, voucher_type, voucher_no,
                   MAX(party_name) AS party_name, SUM(debit) AS amount
            FROM acc_gl_entries
            WHERE is_reversal = 0
            GROUP BY posting_date, module, voucher_type, voucher_no
            ORDER BY posting_date DESC, MAX(id) DESC
            LIMIT 10
            """,
        ),
        [],
    )

    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "from_date": f_date,
        "to_date": t_date,
        "pnl": pnl,
        "monthly_trend": monthly_trend,
        "banking": banking,
        "ar": ar,
        "ap": ap,
        "tax": tax,
        "inventory": inventory,
        "top_customers": top_customers,
        "top_items": top_items,
        "crm": crm,
        "manufacturing": manufacturing,
        "hrm": hrm,
        "alerts": alerts,
        "recent_activity": recent_activity,
    }


@api_view(["GET"])
def owner_dashboard_view(request):
    try:
        with connection.cursor() as cursor:
            data = _build_owner_dashboard(cursor, request.query_params)
        return Response(data)
    except Exception as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)
