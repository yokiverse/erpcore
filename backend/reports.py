"""
Single-file Reports Backend Engine (erp_core/backend/reports.py)

Zero new database tables. Read-only analytical SQL queries strictly isolated
per tenant via `tenant_db`. Provides 33 standardized reports across 7 categories:
  1. Accounts & Banking (8)
  2. Sales & Receivables (6)
  3. Purchase & Payables (5)
  4. Inventory & Stock (5)
  5. Manufacturing (3)
  6. HRM & Payroll (3)
  7. CRM & Pipeline (3)

Uniform Response Envelope:
  {
    "report_id": "...",
    "title": "...",
    "generated_at": "...",
    "summary": [{"label": "...", "value": "...", "type": "currency|number|text|badge"}],
    "columns": [{"key": "...", "label": "...", "align": "left|right|center", "type": "text|currency|number|date|badge"}],
    "rows": [...],
    "totals": {...}
  }
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP

from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from tenant_db import connection

_TWO_DP = Decimal("0.01")
_FOUR_DP = Decimal("0.0001")
_ZERO = Decimal("0.00")


def _dec(val, q: Decimal = _TWO_DP) -> Decimal:
    if val is None or val == "":
        return _ZERO.quantize(q)
    return Decimal(str(val)).quantize(q, rounding=ROUND_HALF_UP)


def _s(val) -> str:
    return "" if val is None else str(val).strip()


def _parse_date(val) -> date:
    if isinstance(val, date):
        return val
    raw = str(val or "").strip()[:10]
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return date.today()


def _table_exists(cursor, table_name: str) -> bool:
    cursor.execute(
        """
        SELECT 1 FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s LIMIT 1
        """,
        [table_name],
    )
    return bool(cursor.fetchone())


def _safe_query(cursor, sql: str, params=None) -> list[dict]:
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


def _col(key, label, align="left", ctype="text"):
    return {"key": key, "label": label, "align": align, "type": ctype}


def _kpi(label, value, ktype="currency"):
    return {"label": label, "value": str(value), "type": ktype}


def _resp(report_id, title, columns, rows, summary=None, totals=None):
    return {
        "report_id": report_id,
        "title": title,
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "summary": summary or [],
        "columns": columns,
        "rows": rows,
        "totals": totals or {},
    }


def _where(clauses: list[str]) -> str:
    return f"WHERE {' AND '.join(clauses)}" if clauses else ""


# ============================================================================
# A. ACCOUNTS & BANKING (8 REPORTS)
# ============================================================================
def _r_trial_balance(cur, p):
    f_date, t_date = _s(p.get("from_date")), _s(p.get("to_date"))
    clauses, params = [], []
    if f_date: clauses.append("posting_date >= %s"); params.append(f_date)
    if t_date: clauses.append("posting_date <= %s"); params.append(t_date)
    accs = _safe_query(cur, "SELECT account_code, account_name, root_type FROM acc_account WHERE is_group=0 ORDER BY account_code ASC")
    period_rows = _safe_query(cur, f"SELECT account_code, COALESCE(SUM(debit),0) dr, COALESCE(SUM(credit),0) cr FROM acc_gl_entries {_where(clauses)} GROUP BY account_code", params)
    pmap = {r["account_code"]: (_dec(r["dr"]), _dec(r["cr"])) for r in period_rows}
    omap = {}
    if f_date:
        op_rows = _safe_query(cur, "SELECT account_code, COALESCE(SUM(debit),0) dr, COALESCE(SUM(credit),0) cr FROM acc_gl_entries WHERE posting_date < %s GROUP BY account_code", [f_date])
        omap = {r["account_code"]: (_dec(r["dr"]), _dec(r["cr"])) for r in op_rows}
    rows = []
    tot_dr = tot_cr = tot_cdr = tot_ccr = _ZERO
    for a in accs:
        odr, ocr = omap.get(a["account_code"], (_ZERO, _ZERO))
        dr, cr = pmap.get(a["account_code"], (_ZERO, _ZERO))
        if odr == ocr == dr == cr == _ZERO:
            continue
        net = (odr - ocr) + (dr - cr)
        cdr = net if net > _ZERO else _ZERO
        ccr = abs(net) if net < _ZERO else _ZERO
        tot_dr += dr; tot_cr += cr; tot_cdr += cdr; tot_ccr += ccr
        rows.append({
            "account_code": a["account_code"], "account_name": a["account_name"], "root_type": a["root_type"],
            "opening_net": str((odr - ocr).quantize(_TWO_DP)),
            "period_debit": str(dr), "period_credit": str(cr),
            "closing_debit": str(cdr), "closing_credit": str(ccr),
        })
    balanced = tot_cdr == tot_ccr
    return _resp(
        "trial_balance", "Trial Balance",
        [
            _col("account_code", "Code"), _col("account_name", "Account"), _col("root_type", "Type"),
            _col("opening_net", "Opening Net", "right", "currency"),
            _col("period_debit", "Period Debit", "right", "currency"),
            _col("period_credit", "Period Credit", "right", "currency"),
            _col("closing_debit", "Closing Debit", "right", "currency"),
            _col("closing_credit", "Closing Credit", "right", "currency"),
        ],
        rows,
        [
            _kpi("Total Period Debit", tot_dr), _kpi("Total Period Credit", tot_cr),
            _kpi("Closing Balance Check", "Balanced" if balanced else "Variance", "badge"),
        ],
        {"period_debit": str(tot_dr), "period_credit": str(tot_cr), "closing_debit": str(tot_cdr), "closing_credit": str(tot_ccr)},
    )


def _r_profit_loss(cur, p):
    f_date, t_date = _s(p.get("from_date")), _s(p.get("to_date"))
    clauses, params = ["a.root_type IN ('Income', 'Expense')"], []
    if f_date: clauses.append("g.posting_date >= %s"); params.append(f_date)
    if t_date: clauses.append("g.posting_date <= %s"); params.append(t_date)
    raw = _safe_query(cur, f"""
        SELECT a.root_type, a.account_code, a.account_name,
               COALESCE(SUM(g.debit),0) dr, COALESCE(SUM(g.credit),0) cr
        FROM acc_account a JOIN acc_gl_entries g ON g.account_code = a.account_code
        {_where(clauses)} GROUP BY a.root_type, a.account_code, a.account_name
        ORDER BY FIELD(a.root_type,'Income','Expense'), a.account_code ASC
    """, params)
    inc = exp = _ZERO
    rows = []
    for r in raw:
        amt = (_dec(r["cr"]) - _dec(r["dr"])) if r["root_type"] == "Income" else (_dec(r["dr"]) - _dec(r["cr"]))
        if amt == _ZERO: continue
        if r["root_type"] == "Income": inc += amt
        else: exp += amt
        rows.append({"root_type": r["root_type"], "account_code": r["account_code"], "account_name": r["account_name"], "amount": str(amt.quantize(_TWO_DP))})
    net_pl = (inc - exp).quantize(_TWO_DP)
    return _resp(
        "profit_and_loss", "Profit & Loss Statement",
        [_col("root_type", "Category", "left", "badge"), _col("account_code", "Code"), _col("account_name", "Account"), _col("amount", "Amount", "right", "currency")],
        rows,
        [_kpi("Total Income", inc), _kpi("Total Expenses", exp), _kpi("Net Profit / (Loss)", net_pl)],
        {"amount": str(net_pl)},
    )


def _r_balance_sheet(cur, p):
    as_of = _s(p.get("as_of_date")) or date.today().isoformat()
    raw = _safe_query(cur, """
        SELECT a.root_type, a.account_code, a.account_name,
               COALESCE(SUM(g.debit),0) dr, COALESCE(SUM(g.credit),0) cr
        FROM acc_account a JOIN acc_gl_entries g ON g.account_code = a.account_code
        WHERE g.posting_date <= %s
        GROUP BY a.root_type, a.account_code, a.account_name
        ORDER BY FIELD(a.root_type,'Asset','Liability','Equity','Income','Expense'), a.account_code ASC
    """, [as_of])
    assets = liab = eq = inc = exp = _ZERO
    rows = []
    for r in raw:
        dr, cr = _dec(r["dr"]), _dec(r["cr"])
        rt = r["root_type"]
        if rt == "Asset":
            amt = dr - cr; assets += amt
        elif rt == "Liability":
            amt = cr - dr; liab += amt
        elif rt == "Equity":
            amt = cr - dr; eq += amt
        elif rt == "Income":
            inc += (cr - dr); continue
        else:
            exp += (dr - cr); continue
        if amt == _ZERO: continue
        rows.append({"root_type": rt, "account_code": r["account_code"], "account_name": r["account_name"], "amount": str(amt.quantize(_TWO_DP))})
    cur_pl = (inc - exp).quantize(_TWO_DP)
    if cur_pl != _ZERO:
        rows.append({"root_type": "Equity", "account_code": "P&L", "account_name": "Current Period Profit / (Loss)", "amount": str(cur_pl)})
    tot_le = (liab + eq + cur_pl).quantize(_TWO_DP)
    return _resp(
        "balance_sheet", f"Balance Sheet (As of {as_of})",
        [_col("root_type", "Category", "left", "badge"), _col("account_code", "Code"), _col("account_name", "Account"), _col("amount", "Balance", "right", "currency")],
        rows,
        [_kpi("Total Assets", assets), _kpi("Liabilities & Equity", tot_le), _kpi("Check", "Balanced" if assets.quantize(_TWO_DP) == tot_le else "Variance", "badge")],
    )


def _r_general_ledger(cur, p):
    clauses, params = [], []
    if _s(p.get("account_code")): clauses.append("account_code=%s"); params.append(_s(p.get("account_code")))
    if _s(p.get("module")) and _s(p.get("module")) != "All": clauses.append("module=%s"); params.append(_s(p.get("module")))
    if _s(p.get("party_code")): clauses.append("party_code=%s"); params.append(_s(p.get("party_code")))
    if _s(p.get("from_date")): clauses.append("posting_date >= %s"); params.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): clauses.append("posting_date <= %s"); params.append(_s(p.get("to_date")))
    opening = _ZERO
    if _s(p.get("from_date")) and _s(p.get("account_code")):
        op = _safe_query(cur, "SELECT COALESCE(SUM(debit-credit),0) bal FROM acc_gl_entries WHERE account_code=%s AND posting_date < %s", [_s(p.get("account_code")), _s(p.get("from_date"))])
        opening = _dec(op[0]["bal"]) if op else _ZERO
    raw = _safe_query(cur, f"""
        SELECT posting_date, account_code, account_name, module, voucher_type, voucher_no, party_name, debit, credit, remarks
        FROM acc_gl_entries {_where(clauses)} ORDER BY posting_date ASC, id ASC LIMIT 1000
    """, params)
    run = opening
    tdr = tcr = _ZERO
    for r in raw:
        dr, cr = _dec(r["debit"]), _dec(r["credit"])
        tdr += dr; tcr += cr; run = (run + dr - cr).quantize(_TWO_DP)
        r["balance"] = str(run)
    return _resp(
        "general_ledger", "General Ledger Statement",
        [
            _col("posting_date", "Date", "left", "date"), _col("account_code", "Code"), _col("account_name", "Account"),
            _col("module", "Module"), _col("voucher_no", "Voucher"), _col("party_name", "Party"),
            _col("debit", "Debit", "right", "currency"), _col("credit", "Credit", "right", "currency"), _col("balance", "Running Bal", "right", "currency"),
        ],
        raw,
        [_kpi("Opening", opening), _kpi("Total Debit", tdr), _kpi("Total Credit", tcr), _kpi("Closing", run)],
        {"debit": str(tdr), "credit": str(tcr), "balance": str(run)},
    )


def _r_day_book(cur, p):
    clauses, params = [], []
    if _s(p.get("from_date")): clauses.append("posting_date >= %s"); params.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): clauses.append("posting_date <= %s"); params.append(_s(p.get("to_date")))
    if _s(p.get("module")) and _s(p.get("module")) != "All": clauses.append("module=%s"); params.append(_s(p.get("module")))
    rows = _safe_query(cur, f"""
        SELECT posting_date, module, voucher_type, voucher_no,
               MAX(party_name) AS party_name, SUM(debit) AS total_debit, SUM(credit) AS total_credit,
               COUNT(*) AS line_count
        FROM acc_gl_entries {_where(clauses)}
        GROUP BY posting_date, module, voucher_type, voucher_no
        ORDER BY posting_date DESC, voucher_no DESC LIMIT 500
    """, params)
    tdr = sum((_dec(r["total_debit"]) for r in rows), _ZERO)
    tcr = sum((_dec(r["total_credit"]) for r in rows), _ZERO)
    return _resp(
        "day_book", "Day Book (Voucher Register)",
        [
            _col("posting_date", "Date", "left", "date"), _col("module", "Module"), _col("voucher_type", "Voucher Type"),
            _col("voucher_no", "Voucher No."), _col("party_name", "Party"), _col("line_count", "Lines", "right", "number"),
            _col("total_debit", "Debit", "right", "currency"), _col("total_credit", "Credit", "right", "currency"),
        ],
        rows,
        [_kpi("Vouchers", len(rows), "number"), _kpi("Total Debit", tdr), _kpi("Total Credit", tcr)],
        {"total_debit": str(tdr), "total_credit": str(tcr)},
    )


def _r_cash_bank_book(cur, p):
    clauses, params = ["status='Submitted'"], []
    if _s(p.get("bank_account_code")): clauses.append("bank_account_code=%s"); params.append(_s(p.get("bank_account_code")))
    if _s(p.get("from_date")): clauses.append("posting_date >= %s"); params.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): clauses.append("posting_date <= %s"); params.append(_s(p.get("to_date")))
    raw = _safe_query(cur, f"""
        SELECT posting_date, doc_no, bank_account_code, txn_type, sub_type, party_name, reference_no,
               source_voucher_no, amount, is_reconciled
        FROM acc_bank_transaction {_where(clauses)} ORDER BY posting_date ASC, id ASC LIMIT 500
    """, params)
    run = tot_in = tot_out = _ZERO
    for r in raw:
        amt = _dec(r["amount"])
        if r["txn_type"] == "Bank Deposit":
            tot_in += amt; run += amt; r["deposit"] = str(amt); r["withdrawal"] = "0.00"
        else:
            tot_out += amt; run -= amt; r["deposit"] = "0.00"; r["withdrawal"] = str(amt)
        r["balance"] = str(run.quantize(_TWO_DP))
        r["reconciled"] = "Yes" if int(r.get("is_reconciled") or 0) == 1 else "Pending"
    return _resp(
        "cash_bank_book", "Cash & Bank Book",
        [
            _col("posting_date", "Date", "left", "date"), _col("doc_no", "Entry No."), _col("bank_account_code", "Account"),
            _col("sub_type", "Purpose"), _col("party_name", "Party"), _col("source_voucher_no", "Source"),
            _col("deposit", "Deposit (In)", "right", "currency"), _col("withdrawal", "Credit (Out)", "right", "currency"),
            _col("balance", "Running Bal", "right", "currency"), _col("reconciled", "Reconciled", "center", "badge"),
        ],
        raw,
        [_kpi("Total Deposits", tot_in), _kpi("Total Credits", tot_out), _kpi("Net Movement", (tot_in - tot_out).quantize(_TWO_DP))],
        {"deposit": str(tot_in), "withdrawal": str(tot_out), "balance": str(run)},
    )


def _r_bank_reconciliation(cur, p):
    clauses, params = [], []
    if _s(p.get("bank_account_code")): clauses.append("bank_code=%s"); params.append(_s(p.get("bank_account_code")))
    banks = _safe_query(cur, f"SELECT bank_code, bank_account_name, gl_account_code, opening_balance, last_reconciled_date FROM acc_bank_account {_where(clauses)} ORDER BY bank_code ASC", params)
    rows = []
    tot_book = tot_rec = tot_pend = _ZERO
    for b in banks:
        gl_bal = _safe_query(cur, "SELECT COALESCE(SUM(debit-credit),0) bal FROM acc_gl_entries WHERE account_code=%s", [b["gl_account_code"]])
        book = _dec(b["opening_balance"]) + (_dec(gl_bal[0]["bal"]) if gl_bal else _ZERO)
        agg = _safe_query(cur, """
            SELECT
              COALESCE(SUM(CASE WHEN is_reconciled=1 THEN (CASE WHEN txn_type='Bank Deposit' THEN amount ELSE -amount END) ELSE 0 END), 0) AS rec_net,
              COALESCE(SUM(CASE WHEN is_reconciled=0 AND txn_type='Bank Deposit' THEN amount ELSE 0 END), 0) AS pend_dep,
              COALESCE(SUM(CASE WHEN is_reconciled=0 AND txn_type='Bank Credit' THEN amount ELSE 0 END), 0) AS pend_cr
            FROM acc_bank_transaction WHERE bank_account_code=%s AND status='Submitted'
        """, [b["bank_code"]])[0]
        rec_bal = (_dec(b["opening_balance"]) + _dec(agg["rec_net"])).quantize(_TWO_DP)
        p_dep, p_cr = _dec(agg["pend_dep"]), _dec(agg["pend_cr"])
        diff = (book - rec_bal).quantize(_TWO_DP)
        tot_book += book; tot_rec += rec_bal; tot_pend += diff
        rows.append({
            "bank_code": b["bank_code"], "bank_account_name": b["bank_account_name"],
            "book_balance": str(book), "reconciled_balance": str(rec_bal),
            "pending_deposits": str(p_dep), "pending_credits": str(p_cr),
            "difference": str(diff), "last_reconciled_date": b.get("last_reconciled_date") or "—",
        })
    return _resp(
        "bank_reconciliation", "Bank Reconciliation Statement",
        [
            _col("bank_code", "Code"), _col("bank_account_name", "Account"),
            _col("book_balance", "Book Balance", "right", "currency"),
            _col("reconciled_balance", "Reconciled Bal", "right", "currency"),
            _col("pending_deposits", "Pending Deposits", "right", "currency"),
            _col("pending_credits", "Pending Credits", "right", "currency"),
            _col("difference", "Difference", "right", "currency"),
            _col("last_reconciled_date", "Last Reconciled", "center"),
        ],
        rows,
        [_kpi("Total Book Balance", tot_book), _kpi("Reconciled Balance", tot_rec), _kpi("Unreconciled Diff", tot_pend)],
        {"book_balance": str(tot_book), "reconciled_balance": str(tot_rec), "difference": str(tot_pend)},
    )


def _r_gst_tax_summary(cur, p):
    f_date, t_date = _s(p.get("from_date")), _s(p.get("to_date"))
    def _sum_tax(tbl, date_col="posting_date"):
        cl, pa = ["status='Submitted'"], []
        if f_date: cl.append(f"{date_col} >= %s"); pa.append(f_date)
        if t_date: cl.append(f"{date_col} <= %s"); pa.append(f_date if False else t_date)
        r = _safe_query(cur, f"SELECT COUNT(*) cnt, COALESCE(SUM(net_subtotal),0) net, COALESCE(SUM(tax_total),0) tax, COALESCE(SUM(grand_total),0) gt FROM {tbl} {_where(cl)}", pa)
        return r[0] if r else {"cnt": 0, "net": "0", "tax": "0", "gt": "0"}
    si = _sum_tax("sales_invoice")
    sr = _sum_tax("sales_return")
    pi = _sum_tax("purchase_invoice")
    pr = _sum_tax("purchase_return")
    out_tax = (_dec(si["tax"]) - _dec(sr["tax"])).quantize(_TWO_DP)
    in_tax = (_dec(pi["tax"]) - _dec(pr["tax"])).quantize(_TWO_DP)
    net_pay = (out_tax - in_tax).quantize(_TWO_DP)
    rows = [
        {"section": "Output Tax (Sales Invoices)", "count": si["cnt"], "taxable": str(_dec(si["net"])), "tax_amount": str(_dec(si["tax"])), "gross": str(_dec(si["gt"]))},
        {"section": "Less: Sales Returns (Credit Notes)", "count": sr["cnt"], "taxable": str(-_dec(sr["net"])), "tax_amount": str(-_dec(sr["tax"])), "gross": str(-_dec(sr["gt"]))},
        {"section": "Input Tax (Purchase Invoices)", "count": pi["cnt"], "taxable": str(_dec(pi["net"])), "tax_amount": str(_dec(pi["tax"])), "gross": str(_dec(pi["gt"]))},
        {"section": "Less: Purchase Returns (Debit Notes)", "count": pr["cnt"], "taxable": str(-_dec(pr["net"])), "tax_amount": str(-_dec(pr["tax"])), "gross": str(-_dec(pr["gt"]))},
    ]
    return _resp(
        "gst_tax_summary", "GST / Tax Summary",
        [_col("section", "Component"), _col("count", "Documents", "right", "number"), _col("taxable", "Taxable Value", "right", "currency"), _col("tax_amount", "Tax Amount", "right", "currency"), _col("gross", "Gross Total", "right", "currency")],
        rows,
        [_kpi("Net Output Tax", out_tax), _kpi("Net Input Tax Credit", in_tax), _kpi("Net Tax Payable / (Credit)", net_pay)],
        {"tax_amount": str(net_pay)},
    )


# ============================================================================
# B. SALES & RECEIVABLES (6 REPORTS)
# ============================================================================
def _r_sales_register(cur, p):
    cl, pa = [], []
    if _s(p.get("from_date")): cl.append("posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("posting_date <= %s"); pa.append(_s(p.get("to_date")))
    if _s(p.get("customer_code")): cl.append("customer_code=%s"); pa.append(_s(p.get("customer_code")))
    if _s(p.get("status")) and _s(p.get("status")) != "All": cl.append("status=%s"); pa.append(_s(p.get("status")))
    rows = _safe_query(cur, f"""
        SELECT doc_no, posting_date, customer_name, net_subtotal, additional_discount_amt, tax_total,
               grand_total, outstanding_amount, status
        FROM sales_invoice {_where(cl)} ORDER BY posting_date DESC, id DESC LIMIT 500
    """, pa)
    tot_gt = sum((_dec(r["grand_total"]) for r in rows), _ZERO)
    tot_tax = sum((_dec(r["tax_total"]) for r in rows), _ZERO)
    tot_out = sum((_dec(r["outstanding_amount"]) for r in rows), _ZERO)
    return _resp(
        "sales_register", "Sales Register",
        [
            _col("doc_no", "Invoice No."), _col("posting_date", "Date", "left", "date"), _col("customer_name", "Customer"),
            _col("net_subtotal", "Subtotal", "right", "currency"), _col("additional_discount_amt", "Discount", "right", "currency"),
            _col("tax_total", "Tax", "right", "currency"), _col("grand_total", "Grand Total", "right", "currency"),
            _col("outstanding_amount", "Outstanding", "right", "currency"), _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("Invoices", len(rows), "number"), _kpi("Total Sales", tot_gt), _kpi("Total Tax", tot_tax), _kpi("Outstanding", tot_out)],
        {"tax_total": str(tot_tax), "grand_total": str(tot_gt), "outstanding_amount": str(tot_out)},
    )


def _r_sales_by_customer(cur, p):
    cl, pa = ["status='Submitted'"], []
    if _s(p.get("from_date")): cl.append("posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("posting_date <= %s"); pa.append(_s(p.get("to_date")))
    inv = _safe_query(cur, f"""
        SELECT customer_code, customer_name, COUNT(*) cnt, SUM(grand_total) gross, SUM(outstanding_amount) out_amt
        FROM sales_invoice {_where(cl)} GROUP BY customer_code, customer_name ORDER BY gross DESC
    """, pa)
    ret_rows = _safe_query(cur, f"SELECT customer_code, SUM(grand_total) ret FROM sales_return {_where(cl)} GROUP BY customer_code", pa)
    rmap = {r["customer_code"]: _dec(r["ret"]) for r in ret_rows}
    rows, tot_net, tot_out = [], _ZERO, _ZERO
    for r in inv:
        gross, ret, out_a = _dec(r["gross"]), rmap.get(r["customer_code"], _ZERO), _dec(r["out_amt"])
        net = (gross - ret).quantize(_TWO_DP)
        tot_net += net; tot_out += out_a
        rows.append({"customer_code": r["customer_code"], "customer_name": r["customer_name"], "invoice_count": r["cnt"], "gross_sales": str(gross), "returns": str(ret), "net_sales": str(net), "outstanding": str(out_a)})
    return _resp(
        "sales_by_customer", "Sales by Customer",
        [
            _col("customer_code", "Code"), _col("customer_name", "Customer"), _col("invoice_count", "Invoices", "right", "number"),
            _col("gross_sales", "Gross Sales", "right", "currency"), _col("returns", "Returns", "right", "currency"),
            _col("net_sales", "Net Sales", "right", "currency"), _col("outstanding", "Outstanding", "right", "currency"),
        ],
        rows,
        [_kpi("Customers", len(rows), "number"), _kpi("Net Sales", tot_net), _kpi("Outstanding", tot_out)],
        {"net_sales": str(tot_net), "outstanding": str(tot_out)},
    )


def _r_sales_by_item(cur, p):
    cl, pa = ["i.status='Submitted'"], []
    if _s(p.get("from_date")): cl.append("i.posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("i.posting_date <= %s"); pa.append(_s(p.get("to_date")))
    if _s(p.get("item_group")): cl.append("it.item_group=%s"); pa.append(_s(p.get("item_group")))
    rows = _safe_query(cur, f"""
        SELECT d.item_code, COALESCE(it.item_name, d.item_code) AS item_name, COALESCE(it.item_group, '') AS item_group,
               SUM(d.qty) AS qty_sold, SUM(d.line_net) AS net_sales, SUM(d.line_tax) AS tax_amt, SUM(d.line_amount) AS gross_sales
        FROM sales_invoice_details d
        JOIN sales_invoice i ON i.id = d.parent_id
        LEFT JOIN inventory_item it ON it.item_code = d.item_code
        {_where(cl)} GROUP BY d.item_code, it.item_name, it.item_group ORDER BY gross_sales DESC
    """, pa)
    tot_qty = sum((_dec(r["qty_sold"], _FOUR_DP) for r in rows), _ZERO)
    tot_g = sum((_dec(r["gross_sales"]) for r in rows), _ZERO)
    for r in rows:
        q = _dec(r["qty_sold"], _FOUR_DP)
        r["avg_rate"] = str((_dec(r["net_sales"]) / q).quantize(_TWO_DP) if q > 0 else _ZERO)
    return _resp(
        "sales_by_item", "Sales by Item",
        [
            _col("item_code", "Item Code"), _col("item_name", "Item Name"), _col("item_group", "Group"),
            _col("qty_sold", "Qty Sold", "right", "number"), _col("avg_rate", "Avg Rate", "right", "currency"),
            _col("net_sales", "Net Sales", "right", "currency"), _col("tax_amt", "Tax", "right", "currency"), _col("gross_sales", "Gross Total", "right", "currency"),
        ],
        rows,
        [_kpi("Items Sold", len(rows), "number"), _kpi("Total Qty", tot_qty, "number"), _kpi("Gross Revenue", tot_g)],
        {"qty_sold": str(tot_qty), "gross_sales": str(tot_g)},
    )


def _aging_report(cur, p, *, table, code_col, name_col, report_id, title):
    as_of = _parse_date(_s(p.get("as_of_date")) or date.today().isoformat())
    cl, pa = ["status='Submitted'", "outstanding_amount > 0"], []
    if _s(p.get(code_col)): cl.append(f"{code_col}=%s"); pa.append(_s(p.get(code_col)))
    raw = _safe_query(cur, f"SELECT {code_col} AS party_code, {name_col} AS party_name, posting_date, due_date, outstanding_amount FROM {table} {_where(cl)}", pa)
    buckets = {}
    t_cur = t_30 = t_60 = t_90 = t_over = _ZERO
    for r in raw:
        key = (r["party_code"], r["party_name"])
        b = buckets.setdefault(key, {"cur": _ZERO, "d30": _ZERO, "d60": _ZERO, "d90": _ZERO, "over": _ZERO})
        ref_d = _parse_date(r.get("due_date") or r.get("posting_date"))
        age = (as_of - ref_d).days
        amt = _dec(r["outstanding_amount"])
        if age <= 0: b["cur"] += amt; t_cur += amt
        elif age <= 30: b["d30"] += amt; t_30 += amt
        elif age <= 60: b["d60"] += amt; t_60 += amt
        elif age <= 90: b["d90"] += amt; t_90 += amt
        else: b["over"] += amt; t_over += amt
    rows = []
    for (code, name), b in buckets.items():
        tot = (b["cur"] + b["d30"] + b["d60"] + b["d90"] + b["over"]).quantize(_TWO_DP)
        rows.append({"party_code": code, "party_name": name, "current": str(b["cur"]), "days_1_30": str(b["d30"]), "days_31_60": str(b["d60"]), "days_61_90": str(b["d90"]), "days_90_plus": str(b["over"]), "total": str(tot)})
    rows.sort(key=lambda x: _dec(x["total"]), reverse=True)
    grand = (t_cur + t_30 + t_60 + t_90 + t_over).quantize(_TWO_DP)
    return _resp(
        report_id, f"{title} (As of {as_of.isoformat()})",
        [
            _col("party_code", "Code"), _col("party_name", "Party"),
            _col("current", "Not Due", "right", "currency"), _col("days_1_30", "1–30 Days", "right", "currency"),
            _col("days_31_60", "31–60 Days", "right", "currency"), _col("days_61_90", "61–90 Days", "right", "currency"),
            _col("days_90_plus", "90+ Days", "right", "currency"), _col("total", "Total Due", "right", "currency"),
        ],
        rows,
        [_kpi("Total Outstanding", grand), _kpi("Current", t_cur), _kpi("Overdue 90+", t_over)],
        {"current": str(t_cur), "days_1_30": str(t_30), "days_31_60": str(t_60), "days_61_90": str(t_90), "days_90_plus": str(t_over), "total": str(grand)},
    )


def _r_ar_aging(cur, p):
    return _aging_report(cur, p, table="sales_invoice", code_col="customer_code", name_col="customer_name", report_id="ar_aging", title="Accounts Receivable Aging")


def _r_customer_statement(cur, p):
    params = dict(p); params["party_type"] = "Customer"
    if _s(p.get("customer_code")): params["party_code"] = _s(p.get("customer_code"))
    res = _r_general_ledger(cur, {**params, "account_code": ""})
    res["report_id"] = "customer_statement"
    res["title"] = "Customer Ledger Statement"
    return res


def _r_sales_order_fulfillment(cur, p):
    cl, pa = ["o.status != 'Cancelled'"], []
    if _s(p.get("customer_code")): cl.append("o.customer_code=%s"); pa.append(_s(p.get("customer_code")))
    if _s(p.get("from_date")): cl.append("o.transaction_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("o.transaction_date <= %s"); pa.append(_s(p.get("to_date")))
    rows = _safe_query(cur, f"""
        SELECT o.doc_no, o.transaction_date, o.customer_name, d.item_code, d.qty AS ordered_qty,
               d.qty_received AS delivered_qty, (d.qty - d.qty_received) AS pending_qty, o.status
        FROM sales_order_details d JOIN sales_order o ON o.id = d.parent_id
        {_where(cl)} ORDER BY o.transaction_date DESC, o.id DESC LIMIT 500
    """, pa)
    pend_tot = sum((max(_ZERO, _dec(r["pending_qty"], _FOUR_DP)) for r in rows), _ZERO)
    return _resp(
        "sales_order_fulfillment", "Sales Order Fulfillment Tracker",
        [
            _col("doc_no", "Order No."), _col("transaction_date", "Date", "left", "date"), _col("customer_name", "Customer"),
            _col("item_code", "Item"), _col("ordered_qty", "Ordered", "right", "number"),
            _col("delivered_qty", "Delivered", "right", "number"), _col("pending_qty", "Pending", "right", "number"),
            _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("Order Lines", len(rows), "number"), _kpi("Total Pending Qty", pend_tot, "number")],
        {"pending_qty": str(pend_tot)},
    )


# ============================================================================
# C. PURCHASE & PAYABLES (5 REPORTS)
# ============================================================================
def _r_purchase_register(cur, p):
    cl, pa = [], []
    if _s(p.get("from_date")): cl.append("posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("posting_date <= %s"); pa.append(_s(p.get("to_date")))
    if _s(p.get("supplier_code")): cl.append("supplier_code=%s"); pa.append(_s(p.get("supplier_code")))
    if _s(p.get("status")) and _s(p.get("status")) != "All": cl.append("status=%s"); pa.append(_s(p.get("status")))
    rows = _safe_query(cur, f"""
        SELECT doc_no, posting_date, supplier_name, net_subtotal, additional_discount_amt, tax_total,
               grand_total, outstanding_amount, status
        FROM purchase_invoice {_where(cl)} ORDER BY posting_date DESC, id DESC LIMIT 500
    """, pa)
    tot_gt = sum((_dec(r["grand_total"]) for r in rows), _ZERO)
    tot_tax = sum((_dec(r["tax_total"]) for r in rows), _ZERO)
    tot_out = sum((_dec(r["outstanding_amount"]) for r in rows), _ZERO)
    return _resp(
        "purchase_register", "Purchase Register",
        [
            _col("doc_no", "Bill No."), _col("posting_date", "Date", "left", "date"), _col("supplier_name", "Supplier"),
            _col("net_subtotal", "Subtotal", "right", "currency"), _col("additional_discount_amt", "Discount", "right", "currency"),
            _col("tax_total", "Tax", "right", "currency"), _col("grand_total", "Grand Total", "right", "currency"),
            _col("outstanding_amount", "Payable", "right", "currency"), _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("Bills", len(rows), "number"), _kpi("Total Purchases", tot_gt), _kpi("Input Tax", tot_tax), _kpi("Payable", tot_out)],
        {"tax_total": str(tot_tax), "grand_total": str(tot_gt), "outstanding_amount": str(tot_out)},
    )


def _r_purchase_by_supplier(cur, p):
    cl, pa = ["status='Submitted'"], []
    if _s(p.get("from_date")): cl.append("posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("posting_date <= %s"); pa.append(_s(p.get("to_date")))
    inv = _safe_query(cur, f"SELECT supplier_code, supplier_name, COUNT(*) cnt, SUM(grand_total) gross, SUM(outstanding_amount) out_amt FROM purchase_invoice {_where(cl)} GROUP BY supplier_code, supplier_name ORDER BY gross DESC", pa)
    ret_rows = _safe_query(cur, f"SELECT supplier_code, SUM(grand_total) ret FROM purchase_return {_where(cl)} GROUP BY supplier_code", pa)
    rmap = {r["supplier_code"]: _dec(r["ret"]) for r in ret_rows}
    rows, tot_net, tot_out = [], _ZERO, _ZERO
    for r in inv:
        gross, ret, out_a = _dec(r["gross"]), rmap.get(r["supplier_code"], _ZERO), _dec(r["out_amt"])
        net = (gross - ret).quantize(_TWO_DP)
        tot_net += net; tot_out += out_a
        rows.append({"supplier_code": r["supplier_code"], "supplier_name": r["supplier_name"], "bill_count": r["cnt"], "gross_purchase": str(gross), "returns": str(ret), "net_purchase": str(net), "payable": str(out_a)})
    return _resp(
        "purchase_by_supplier", "Purchase by Supplier",
        [
            _col("supplier_code", "Code"), _col("supplier_name", "Supplier"), _col("bill_count", "Bills", "right", "number"),
            _col("gross_purchase", "Gross Spend", "right", "currency"), _col("returns", "Returns", "right", "currency"),
            _col("net_purchase", "Net Spend", "right", "currency"), _col("payable", "Payable", "right", "currency"),
        ],
        rows,
        [_kpi("Suppliers", len(rows), "number"), _kpi("Net Purchases", tot_net), _kpi("Payable", tot_out)],
        {"net_purchase": str(tot_net), "payable": str(tot_out)},
    )


def _r_purchase_by_item(cur, p):
    cl, pa = ["i.status='Submitted'"], []
    if _s(p.get("from_date")): cl.append("i.posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("i.posting_date <= %s"); pa.append(_s(p.get("to_date")))
    if _s(p.get("item_group")): cl.append("it.item_group=%s"); pa.append(_s(p.get("item_group")))
    rows = _safe_query(cur, f"""
        SELECT d.item_code, COALESCE(it.item_name, d.item_code) AS item_name, COALESCE(it.item_group, '') AS item_group,
               SUM(d.qty) AS qty_bought, SUM(d.line_net) AS net_spend, SUM(d.line_tax) AS tax_amt, SUM(d.line_amount) AS gross_spend
        FROM purchase_invoice_details d
        JOIN purchase_invoice i ON i.id = d.parent_id
        LEFT JOIN inventory_item it ON it.item_code = d.item_code
        {_where(cl)} GROUP BY d.item_code, it.item_name, it.item_group ORDER BY gross_spend DESC
    """, pa)
    tot_g = sum((_dec(r["gross_spend"]) for r in rows), _ZERO)
    return _resp(
        "purchase_by_item", "Purchase by Item",
        [
            _col("item_code", "Item Code"), _col("item_name", "Item Name"), _col("item_group", "Group"),
            _col("qty_bought", "Qty", "right", "number"), _col("net_spend", "Net Spend", "right", "currency"),
            _col("tax_amt", "Tax", "right", "currency"), _col("gross_spend", "Gross Total", "right", "currency"),
        ],
        rows,
        [_kpi("Items Purchased", len(rows), "number"), _kpi("Total Spend", tot_g)],
        {"gross_spend": str(tot_g)},
    )


def _r_ap_aging(cur, p):
    return _aging_report(cur, p, table="purchase_invoice", code_col="supplier_code", name_col="supplier_name", report_id="ap_aging", title="Accounts Payable Aging")


def _r_po_pending(cur, p):
    cl, pa = ["o.status != 'Cancelled'"], []
    if _s(p.get("supplier_code")): cl.append("o.supplier_code=%s"); pa.append(_s(p.get("supplier_code")))
    if _s(p.get("from_date")): cl.append("o.transaction_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("o.transaction_date <= %s"); pa.append(_s(p.get("to_date")))
    rows = _safe_query(cur, f"""
        SELECT o.doc_no, o.transaction_date, o.supplier_name, d.item_code, d.qty AS ordered_qty,
               d.qty_received AS received_qty, (d.qty - d.qty_received) AS pending_qty, o.status
        FROM purchase_order_details d JOIN purchase_order o ON o.id = d.parent_id
        {_where(cl)} ORDER BY o.transaction_date DESC, o.id DESC LIMIT 500
    """, pa)
    pend_tot = sum((max(_ZERO, _dec(r["pending_qty"], _FOUR_DP)) for r in rows), _ZERO)
    return _resp(
        "po_pending", "PO Pending Receipt Tracker",
        [
            _col("doc_no", "PO No."), _col("transaction_date", "Date", "left", "date"), _col("supplier_name", "Supplier"),
            _col("item_code", "Item"), _col("ordered_qty", "Ordered", "right", "number"),
            _col("received_qty", "Received", "right", "number"), _col("pending_qty", "Pending", "right", "number"),
            _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("PO Lines", len(rows), "number"), _kpi("Total Pending Qty", pend_tot, "number")],
        {"pending_qty": str(pend_tot)},
    )


# ============================================================================
# D. INVENTORY & STOCK (5 REPORTS)
# ============================================================================
def _r_stock_balance(cur, p):
    cl, pa = [], []
    if _s(p.get("warehouse")): cl.append("b.warehouse=%s"); pa.append(_s(p.get("warehouse")))
    if _s(p.get("item_group")): cl.append("it.item_group=%s"); pa.append(_s(p.get("item_group")))
    rows = _safe_query(cur, f"""
        SELECT b.item_code, COALESCE(it.item_name, b.item_code) AS item_name, COALESCE(it.item_group, '') AS item_group,
               b.warehouse, b.actual_qty, b.valuation_rate, b.stock_value
        FROM stock_bin b LEFT JOIN inventory_item it ON it.item_code = b.item_code
        {_where(cl)} ORDER BY b.item_code ASC, b.warehouse ASC
    """, pa)
    tot_qty = sum((_dec(r["actual_qty"], _FOUR_DP) for r in rows), _ZERO)
    tot_val = sum((_dec(r["stock_value"]) for r in rows), _ZERO)
    return _resp(
        "stock_balance", "Stock Balance & Valuation",
        [
            _col("item_code", "Item Code"), _col("item_name", "Item Name"), _col("item_group", "Group"),
            _col("warehouse", "Warehouse"), _col("actual_qty", "Qty On Hand", "right", "number"),
            _col("valuation_rate", "Avg Rate", "right", "currency"), _col("stock_value", "Stock Value", "right", "currency"),
        ],
        rows,
        [_kpi("SKU-Warehouse Rows", len(rows), "number"), _kpi("Total Qty", tot_qty, "number"), _kpi("Total Inventory Value", tot_val)],
        {"actual_qty": str(tot_qty), "stock_value": str(tot_val)},
    )


def _r_stock_ledger(cur, p):
    cl, pa = [], []
    if _s(p.get("item_code")): cl.append("item_code=%s"); pa.append(_s(p.get("item_code")))
    if _s(p.get("warehouse")): cl.append("warehouse=%s"); pa.append(_s(p.get("warehouse")))
    if _s(p.get("from_date")): cl.append("posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("posting_date <= %s"); pa.append(_s(p.get("to_date")))
    rows = _safe_query(cur, f"""
        SELECT posting_date, voucher_type, voucher_no, item_code, warehouse,
               qty_change, qty_after, valuation_rate, value_change
        FROM stock_moves {_where(cl)} ORDER BY id DESC LIMIT 500
    """, pa)
    return _resp(
        "stock_ledger", "Stock Ledger Audit Trail",
        [
            _col("posting_date", "Date", "left", "date"), _col("voucher_type", "Type"), _col("voucher_no", "Voucher"),
            _col("item_code", "Item"), _col("warehouse", "Warehouse"), _col("qty_change", "Qty Change", "right", "number"),
            _col("qty_after", "Qty After", "right", "number"), _col("valuation_rate", "Rate", "right", "currency"),
            _col("value_change", "Value Change", "right", "currency"),
        ],
        rows,
        [_kpi("Movements", len(rows), "number")],
    )


def _r_low_stock(cur, p):
    cl, pa = ["it.disabled=0", "it.maintain_stock=1"], []
    if _s(p.get("item_group")): cl.append("it.item_group=%s"); pa.append(_s(p.get("item_group")))
    raw = _safe_query(cur, f"""
        SELECT it.item_code, it.item_name, it.item_group, it.reorder_level, it.valuation_rate,
               COALESCE(SUM(b.actual_qty), 0) AS on_hand
        FROM inventory_item it LEFT JOIN stock_bin b ON b.item_code = it.item_code
        {_where(cl)} GROUP BY it.item_code, it.item_name, it.item_group, it.reorder_level, it.valuation_rate
        HAVING on_hand <= it.reorder_level ORDER BY (it.reorder_level - on_hand) DESC
    """, pa)
    tot_cost = _ZERO
    for r in raw:
        short = max(_ZERO, _dec(r["reorder_level"], _FOUR_DP) - _dec(r["on_hand"], _FOUR_DP))
        est = (short * _dec(r["valuation_rate"])).quantize(_TWO_DP)
        tot_cost += est
        r["shortfall"] = str(short)
        r["est_reorder_cost"] = str(est)
    return _resp(
        "low_stock", "Low Stock & Reorder Alert",
        [
            _col("item_code", "Item Code"), _col("item_name", "Item Name"), _col("item_group", "Group"),
            _col("on_hand", "On Hand", "right", "number"), _col("reorder_level", "Reorder Level", "right", "number"),
            _col("shortfall", "Shortfall", "right", "number"), _col("est_reorder_cost", "Est. Reorder Cost", "right", "currency"),
        ],
        raw,
        [_kpi("Items Below Reorder", len(raw), "number"), _kpi("Est. Restock Budget", tot_cost)],
        {"est_reorder_cost": str(tot_cost)},
    )


def _r_stock_adj_disposal(cur, p):
    cl, pa = [], []
    if _s(p.get("from_date")): cl.append("posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("posting_date <= %s"); pa.append(_s(p.get("to_date")))
    adj = _safe_query(cur, f"SELECT posting_date, doc_no, 'Adjustment' AS entry_type, adjustment_type AS reason, warehouse, net_qty_diff AS qty, total_value_diff AS value_amt, status FROM inventory_adjustment {_where(cl)}", pa)
    dsp = _safe_query(cur, f"SELECT posting_date, doc_no, 'Disposal' AS entry_type, disposal_reason AS reason, source_warehouse AS warehouse, -total_qty AS qty, -total_value AS value_amt, status FROM inventory_disposal {_where(cl)}", pa)
    rows = sorted(adj + dsp, key=lambda x: x["posting_date"], reverse=True)
    net_val = sum((_dec(r["value_amt"]) for r in rows), _ZERO)
    return _resp(
        "stock_adj_disposal", "Stock Adjustment & Disposal Summary",
        [
            _col("posting_date", "Date", "left", "date"), _col("doc_no", "Doc No."), _col("entry_type", "Type", "left", "badge"),
            _col("reason", "Reason"), _col("warehouse", "Warehouse"), _col("qty", "Qty Impact", "right", "number"),
            _col("value_amt", "Value Impact", "right", "currency"), _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("Entries", len(rows), "number"), _kpi("Net Value Impact", net_val)],
        {"value_amt": str(net_val)},
    )


def _r_stock_movement_summary(cur, p):
    f_date, t_date, wh = _s(p.get("from_date")), _s(p.get("to_date")), _s(p.get("warehouse"))
    cl, pa = [], []
    if wh: cl.append("warehouse=%s"); pa.append(wh)
    if f_date: cl.append("posting_date >= %s"); pa.append(f_date)
    if t_date: cl.append("posting_date <= %s"); pa.append(t_date)
    rows = _safe_query(cur, f"""
        SELECT item_code,
               COALESCE(SUM(CASE WHEN qty_change > 0 THEN qty_change ELSE 0 END), 0) AS qty_in,
               COALESCE(SUM(CASE WHEN qty_change < 0 THEN ABS(qty_change) ELSE 0 END), 0) AS qty_out,
               COALESCE(SUM(qty_change), 0) AS net_qty,
               COALESCE(SUM(value_change), 0) AS net_value
        FROM stock_moves {_where(cl)} GROUP BY item_code ORDER BY item_code ASC
    """, pa)
    tot_in = sum((_dec(r["qty_in"], _FOUR_DP) for r in rows), _ZERO)
    tot_out = sum((_dec(r["qty_out"], _FOUR_DP) for r in rows), _ZERO)
    return _resp(
        "stock_movement_summary", "Stock Movement Summary (In / Out)",
        [
            _col("item_code", "Item Code"), _col("qty_in", "Total In", "right", "number"),
            _col("qty_out", "Total Out", "right", "number"), _col("net_qty", "Net Qty", "right", "number"),
            _col("net_value", "Net Value", "right", "currency"),
        ],
        rows,
        [_kpi("Items Moved", len(rows), "number"), _kpi("Total In Qty", tot_in, "number"), _kpi("Total Out Qty", tot_out, "number")],
        {"qty_in": str(tot_in), "qty_out": str(tot_out)},
    )


# ============================================================================
# E. MANUFACTURING (3 REPORTS)
# ============================================================================
def _r_work_order_progress(cur, p):
    cl, pa = [], []
    if _s(p.get("status")) and _s(p.get("status")) != "All": cl.append("status=%s"); pa.append(_s(p.get("status")))
    rows = _safe_query(cur, f"""
        SELECT doc_no, production_item, item_name, bom_no, qty_to_produce, qty_produced,
               planned_start_date, total_planned_cost, status
        FROM mfg_work_order {_where(cl)} ORDER BY id DESC LIMIT 300
    """, pa)
    for r in rows:
        plan = _dec(r["qty_to_produce"], _FOUR_DP)
        prod = _dec(r["qty_produced"], _FOUR_DP)
        r["completion_pct"] = f"{round((prod / plan) * 100, 1) if plan > 0 else 0}%"
    return _resp(
        "work_order_progress", "Work Order Progress",
        [
            _col("doc_no", "Work Order"), _col("production_item", "Item Code"), _col("item_name", "Item Name"),
            _col("qty_to_produce", "Planned", "right", "number"), _col("qty_produced", "Produced", "right", "number"),
            _col("completion_pct", "Progress", "right"), _col("total_planned_cost", "Planned Cost", "right", "currency"),
            _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("Work Orders", len(rows), "number")],
    )


def _r_material_variance(cur, p):
    cl, pa = ["w.status != 'Cancelled'"], []
    if _s(p.get("from_date")): cl.append("w.planned_start_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("w.planned_start_date <= %s"); pa.append(_s(p.get("to_date")))
    rows = _safe_query(cur, f"""
        SELECT w.doc_no AS work_order_no, d.item_code, d.item_name, d.required_qty, d.qty_issued,
               d.qty_consumed, (d.required_qty - d.qty_consumed) AS variance_qty, d.uom
        FROM mfg_work_order_details d JOIN mfg_work_order w ON w.id = d.parent_id
        {_where(cl)} ORDER BY w.id DESC LIMIT 400
    """, pa)
    return _resp(
        "material_variance", "Material Consumption & Variance",
        [
            _col("work_order_no", "Work Order"), _col("item_code", "Material"), _col("item_name", "Name"),
            _col("required_qty", "Required", "right", "number"), _col("qty_issued", "Issued", "right", "number"),
            _col("qty_consumed", "Consumed", "right", "number"), _col("variance_qty", "Remaining", "right", "number"),
        ],
        rows,
        [_kpi("Component Lines", len(rows), "number")],
    )


def _r_production_costing(cur, p):
    cl, pa = ["status='Submitted'"], []
    if _s(p.get("from_date")): cl.append("posting_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("posting_date <= %s"); pa.append(_s(p.get("to_date")))
    rows = _safe_query(cur, f"""
        SELECT posting_date, doc_no, work_order_no, output_item_code, qty_produced,
               material_cost, additional_cost, total_cost, unit_cost
        FROM mfg_production_entry {_where(cl)} ORDER BY posting_date DESC, id DESC LIMIT 300
    """, pa)
    tot_cost = sum((_dec(r["total_cost"]) for r in rows), _ZERO)
    tot_qty = sum((_dec(r["qty_produced"], _FOUR_DP) for r in rows), _ZERO)
    return _resp(
        "production_costing", "Production Yield & Costing",
        [
            _col("posting_date", "Date", "left", "date"), _col("doc_no", "Entry No."), _col("work_order_no", "Work Order"),
            _col("output_item_code", "Finished Item"), _col("qty_produced", "Qty Produced", "right", "number"),
            _col("material_cost", "Material Cost", "right", "currency"), _col("additional_cost", "Overhead", "right", "currency"),
            _col("total_cost", "Total Cost", "right", "currency"), _col("unit_cost", "Unit Cost", "right", "currency"),
        ],
        rows,
        [_kpi("Batches Produced", len(rows), "number"), _kpi("Total Output Qty", tot_qty, "number"), _kpi("Total Cost", tot_cost)],
        {"qty_produced": str(tot_qty), "total_cost": str(tot_cost)},
    )


# ============================================================================
# F. HRM & PAYROLL (3 REPORTS)
# ============================================================================
def _r_employee_directory(cur, p):
    cl, pa = [], []
    if _s(p.get("department")): cl.append("department=%s"); pa.append(_s(p.get("department")))
    if _s(p.get("status")) and _s(p.get("status")) != "All": cl.append("status=%s"); pa.append(_s(p.get("status")))
    rows = _safe_query(cur, f"""
        SELECT employee_code, full_name, department, designation, date_of_joining,
               employment_type, mobile, email, salary_mode, status
        FROM hrm_employee {_where(cl)} ORDER BY full_name ASC
    """, pa)
    return _resp(
        "employee_directory", "Employee Directory",
        [
            _col("employee_code", "Code"), _col("full_name", "Employee"), _col("department", "Department"),
            _col("designation", "Designation"), _col("date_of_joining", "Joined", "left", "date"),
            _col("employment_type", "Type"), _col("mobile", "Mobile"), _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("Employees", len(rows), "number")],
    )


def _r_monthly_attendance(cur, p):
    month = int(p.get("month") or date.today().month)
    year = int(p.get("year") or date.today().year)
    cl, pa = ["MONTH(a.attendance_date)=%s", "YEAR(a.attendance_date)=%s"], [month, year]
    if _s(p.get("department")): cl.append("e.department=%s"); pa.append(_s(p.get("department")))
    rows = _safe_query(cur, f"""
        SELECT a.employee_code, a.employee_name, COALESCE(e.department,'') AS department,
               SUM(CASE WHEN a.status='Present' THEN 1 ELSE 0 END) AS present_days,
               SUM(CASE WHEN a.status='Absent' THEN 1 ELSE 0 END) AS absent_days,
               SUM(CASE WHEN a.status='Half Day' THEN 1 ELSE 0 END) AS half_days,
               SUM(CASE WHEN a.status='Work From Home' THEN 1 ELSE 0 END) AS wfh_days,
               SUM(CASE WHEN a.status='On Leave' THEN 1 ELSE 0 END) AS leave_days,
               COALESCE(SUM(a.working_hours), 0) AS total_hours
        FROM hrm_attendance a LEFT JOIN hrm_employee e ON e.employee_code = a.employee_code
        {_where(cl)} GROUP BY a.employee_code, a.employee_name, e.department ORDER BY a.employee_name ASC
    """, pa)
    return _resp(
        "monthly_attendance", f"Monthly Attendance Summary ({year}-{month:02d})",
        [
            _col("employee_code", "Code"), _col("employee_name", "Employee"), _col("department", "Department"),
            _col("present_days", "Present", "right", "number"), _col("absent_days", "Absent", "right", "number"),
            _col("half_days", "Half Day", "right", "number"), _col("wfh_days", "WFH", "right", "number"),
            _col("leave_days", "On Leave", "right", "number"), _col("total_hours", "Hours", "right", "number"),
        ],
        rows,
        [_kpi("Employees Tracked", len(rows), "number")],
    )


def _r_payroll_register(cur, p):
    month = int(p.get("month") or date.today().month)
    year = int(p.get("year") or date.today().year)
    cl, pa = ["payroll_month=%s", "payroll_year=%s", "status != 'Cancelled'"], [month, year]
    if _s(p.get("department")): cl.append("department=%s"); pa.append(_s(p.get("department")))
    rows = _safe_query(cur, f"""
        SELECT doc_no, employee_code, employee_name, department, basic_salary,
               gross_earnings, total_deductions, net_pay, payment_mode, payment_date, status
        FROM hrm_salary_slip {_where(cl)} ORDER BY employee_name ASC
    """, pa)
    tot_g = sum((_dec(r["gross_earnings"]) for r in rows), _ZERO)
    tot_d = sum((_dec(r["total_deductions"]) for r in rows), _ZERO)
    tot_n = sum((_dec(r["net_pay"]) for r in rows), _ZERO)
    return _resp(
        "payroll_register", f"Payroll Register ({year}-{month:02d})",
        [
            _col("doc_no", "Slip No."), _col("employee_name", "Employee"), _col("department", "Department"),
            _col("basic_salary", "Basic", "right", "currency"), _col("gross_earnings", "Gross", "right", "currency"),
            _col("total_deductions", "Deductions", "right", "currency"), _col("net_pay", "Net Pay", "right", "currency"),
            _col("payment_date", "Paid Date", "left", "date"), _col("status", "Status", "center", "badge"),
        ],
        rows,
        [_kpi("Gross Earnings", tot_g), _kpi("Total Deductions", tot_d), _kpi("Net Payroll", tot_n)],
        {"gross_earnings": str(tot_g), "total_deductions": str(tot_d), "net_pay": str(tot_n)},
    )


# ============================================================================
# G. CRM & PIPELINE (3 REPORTS)
# ============================================================================
def _r_lead_conversion(cur, p):
    cl, pa = [], []
    if _s(p.get("from_date")): cl.append("DATE(created_at) >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("DATE(created_at) <= %s"); pa.append(_s(p.get("to_date")))
    rows = _safe_query(cur, f"""
        SELECT COALESCE(NULLIF(source,''), 'Unspecified') AS source,
               COUNT(*) AS total_leads,
               SUM(CASE WHEN qualification_status='Qualified' THEN 1 ELSE 0 END) AS qualified,
               SUM(CASE WHEN status='Converted' THEN 1 ELSE 0 END) AS converted,
               SUM(CASE WHEN status='Lost' THEN 1 ELSE 0 END) AS lost
        FROM crm_lead {_where(cl)} GROUP BY COALESCE(NULLIF(source,''), 'Unspecified') ORDER BY total_leads DESC
    """, pa)
    tot = conv = 0
    for r in rows:
        t, c = int(r["total_leads"] or 0), int(r["converted"] or 0)
        tot += t; conv += c
        r["conversion_pct"] = f"{round((c / t) * 100, 1) if t else 0}%"
    overall = f"{round((conv / tot) * 100, 1) if tot else 0}%"
    return _resp(
        "lead_conversion", "Lead Source & Conversion Analysis",
        [
            _col("source", "Lead Source"), _col("total_leads", "Total Leads", "right", "number"),
            _col("qualified", "Qualified", "right", "number"), _col("converted", "Converted", "right", "number"),
            _col("lost", "Lost", "right", "number"), _col("conversion_pct", "Conv. Rate", "right"),
        ],
        rows,
        [_kpi("Total Leads", tot, "number"), _kpi("Converted", conv, "number"), _kpi("Conversion Rate", overall, "text")],
        {"total_leads": tot, "converted": conv},
    )


def _r_pipeline_forecast(cur, p):
    cl, pa = ["o.status IN ('Open', 'Quotation')"], []
    if _s(p.get("owner")): cl.append("o.owner=%s"); pa.append(_s(p.get("owner")))
    rows = _safe_query(cur, f"""
        SELECT s.stage_name, s.default_probability, COUNT(o.id) AS deal_count,
               COALESCE(SUM(o.estimated_amount), 0) AS total_value,
               COALESCE(SUM(o.estimated_amount * o.probability / 100), 0) AS weighted_value
        FROM crm_sales_stage s
        LEFT JOIN crm_opportunity o ON o.sales_stage = s.stage_name AND {' AND '.join(cl)}
        WHERE s.is_lost = 0
        GROUP BY s.stage_name, s.default_probability, s.sort_order ORDER BY s.sort_order ASC
    """, pa)
    tv = sum((_dec(r["total_value"]) for r in rows), _ZERO)
    wv = sum((_dec(r["weighted_value"]) for r in rows), _ZERO)
    return _resp(
        "pipeline_forecast", "Sales Pipeline & Weighted Forecast",
        [
            _col("stage_name", "Sales Stage"), _col("default_probability", "Stage Prob %", "right", "number"),
            _col("deal_count", "Deals", "right", "number"), _col("total_value", "Pipeline Value", "right", "currency"),
            _col("weighted_value", "Weighted Forecast", "right", "currency"),
        ],
        rows,
        [_kpi("Total Pipeline", tv), _kpi("Weighted Forecast", wv)],
        {"total_value": str(tv), "weighted_value": str(wv)},
    )


def _r_quotation_lost_reasons(cur, p):
    cl, pa = [], []
    if _s(p.get("from_date")): cl.append("transaction_date >= %s"); pa.append(_s(p.get("from_date")))
    if _s(p.get("to_date")): cl.append("transaction_date <= %s"); pa.append(_s(p.get("to_date")))
    q_rows = _safe_query(cur, f"""
        SELECT status AS category, COUNT(*) AS count, COALESCE(SUM(grand_total), 0) AS total_value, 'Quotation Status' AS metric_group
        FROM crm_quotation {_where(cl)} GROUP BY status
    """, pa)
    l_rows = _safe_query(cur, """
        SELECT COALESCE(NULLIF(lost_reason,''), 'Unspecified') AS category, COUNT(*) AS count,
               COALESCE(SUM(estimated_amount), 0) AS total_value, 'Lost Deal Reason' AS metric_group
        FROM crm_opportunity WHERE status='Lost' GROUP BY COALESCE(NULLIF(lost_reason,''), 'Unspecified')
    """)
    rows = q_rows + l_rows
    return _resp(
        "quotation_lost_reasons", "Quotation Status & Lost Reasons",
        [
            _col("metric_group", "Group", "left", "badge"), _col("category", "Status / Reason"),
            _col("count", "Count", "right", "number"), _col("total_value", "Value", "right", "currency"),
        ],
        rows,
        [_kpi("Total Rows", len(rows), "number")],
    )


# ============================================================================
# REGISTRY & DRF API VIEWS
# ============================================================================
REPORT_HANDLERS = {
    # Accounts & Banking (8)
    "trial_balance": ("Accounts & Banking", "Trial Balance", _r_trial_balance),
    "profit_and_loss": ("Accounts & Banking", "Profit & Loss", _r_profit_loss),
    "balance_sheet": ("Accounts & Banking", "Balance Sheet", _r_balance_sheet),
    "general_ledger": ("Accounts & Banking", "General Ledger Statement", _r_general_ledger),
    "day_book": ("Accounts & Banking", "Day Book", _r_day_book),
    "cash_bank_book": ("Accounts & Banking", "Cash & Bank Book", _r_cash_bank_book),
    "bank_reconciliation": ("Accounts & Banking", "Bank Reconciliation", _r_bank_reconciliation),
    "gst_tax_summary": ("Accounts & Banking", "GST / Tax Summary", _r_gst_tax_summary),
    # Sales (6)
    "sales_register": ("Sales", "Sales Register", _r_sales_register),
    "sales_by_customer": ("Sales", "Sales by Customer", _r_sales_by_customer),
    "sales_by_item": ("Sales", "Sales by Item", _r_sales_by_item),
    "ar_aging": ("Sales", "AR Aging (Receivables)", _r_ar_aging),
    "customer_statement": ("Sales", "Customer Statement", _r_customer_statement),
    "sales_order_fulfillment": ("Sales", "Order Fulfillment Tracker", _r_sales_order_fulfillment),
    # Purchase (5)
    "purchase_register": ("Purchase", "Purchase Register", _r_purchase_register),
    "purchase_by_supplier": ("Purchase", "Purchase by Supplier", _r_purchase_by_supplier),
    "purchase_by_item": ("Purchase", "Purchase by Item", _r_purchase_by_item),
    "ap_aging": ("Purchase", "AP Aging (Payables)", _r_ap_aging),
    "po_pending": ("Purchase", "PO Pending Receipt", _r_po_pending),
    # Inventory (5)
    "stock_balance": ("Inventory", "Stock Balance & Valuation", _r_stock_balance),
    "stock_ledger": ("Inventory", "Stock Ledger", _r_stock_ledger),
    "low_stock": ("Inventory", "Low Stock / Reorder Alert", _r_low_stock),
    "stock_adj_disposal": ("Inventory", "Adjustment & Disposal", _r_stock_adj_disposal),
    "stock_movement_summary": ("Inventory", "Stock Movement Summary", _r_stock_movement_summary),
    # Manufacturing (3)
    "work_order_progress": ("Manufacturing", "Work Order Progress", _r_work_order_progress),
    "material_variance": ("Manufacturing", "Material Variance", _r_material_variance),
    "production_costing": ("Manufacturing", "Production Yield & Costing", _r_production_costing),
    # HRM (3)
    "employee_directory": ("HRM", "Employee Directory", _r_employee_directory),
    "monthly_attendance": ("HRM", "Monthly Attendance Summary", _r_monthly_attendance),
    "payroll_register": ("HRM", "Payroll Register", _r_payroll_register),
    # CRM (3)
    "lead_conversion": ("CRM", "Lead Source & Conversion", _r_lead_conversion),
    "pipeline_forecast": ("CRM", "Pipeline & Forecast", _r_pipeline_forecast),
    "quotation_lost_reasons": ("CRM", "Quotation & Lost Reasons", _r_quotation_lost_reasons),
}


@api_view(["GET"])
def reports_catalog_view(request):
    items = [
        {"report_id": rid, "category": cat, "title": title}
        for rid, (cat, title, _) in REPORT_HANDLERS.items()
    ]
    return Response({"count": len(items), "results": items})


@api_view(["GET"])
def run_report_view(request, report_id: str):
    entry = REPORT_HANDLERS.get(report_id)
    if not entry:
        return Response({"error": f"Unknown report '{report_id}'."}, status=http_status.HTTP_404_NOT_FOUND)
    _, _, handler = entry
    try:
        with connection.cursor() as cursor:
            data = handler(cursor, request.query_params)
        return Response(data)
    except Exception as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)
