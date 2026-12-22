"""
Unified Append-Only Double-Entry General Ledger Engine (erp_core/backend/gl_engine.py)

Shared across Sales, Purchase, Inventory, Manufacturing, HRM, Banking, and
manual Journal Entries.

Core Invariants:
- `acc_gl_entries` is strictly append-only (never UPDATE or DELETE historical rows).
- Every posted batch satisfies sum(debit) == sum(credit) to exact Decimal("0.01").
- Only active, leaf accounts (`is_group = 0`, `disabled = 0`) accept postings.
- Posting into a Closed fiscal period is blocked.
- Cancellations/revisions append exact offsetting reversing rows (`is_reversal = 1`)
  and auto-cancel any linked Bank Transaction rows atomically.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from tenant_db import connection, get_current_tenant_db

_TWO_DP = Decimal("0.01")
_ZERO = Decimal("0.00")
_TABLES_READY_DBS = set()

_GL_DDL = [
    """
    CREATE TABLE IF NOT EXISTS acc_account (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        account_code VARCHAR(64) NOT NULL UNIQUE,
        account_name VARCHAR(150) NOT NULL,
        parent_code VARCHAR(64) DEFAULT '',
        root_type VARCHAR(24) NOT NULL,
        account_type VARCHAR(48) NOT NULL DEFAULT '',
        is_group TINYINT(1) NOT NULL DEFAULT 0,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        disabled TINYINT(1) NOT NULL DEFAULT 0,
        description VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_acc_parent (parent_code),
        INDEX idx_acc_root (root_type),
        INDEX idx_acc_type (account_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS acc_fiscal_period (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        period_name VARCHAR(64) NOT NULL UNIQUE,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        status VARCHAR(24) NOT NULL DEFAULT 'Open',
        closed_at TIMESTAMP NULL,
        remarks VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_fp_dates (start_date, end_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS acc_settings (
        id INT PRIMARY KEY,
        default_receivable_account VARCHAR(64) NOT NULL DEFAULT '1200',
        default_payable_account VARCHAR(64) NOT NULL DEFAULT '2010',
        default_bank_account VARCHAR(64) NOT NULL DEFAULT '1020',
        default_cash_account VARCHAR(64) NOT NULL DEFAULT '1010',
        default_sales_account VARCHAR(64) NOT NULL DEFAULT '4010',
        default_sales_return_account VARCHAR(64) NOT NULL DEFAULT '4090',
        default_sales_discount_account VARCHAR(64) NOT NULL DEFAULT '4510',
        default_output_tax_account VARCHAR(64) NOT NULL DEFAULT '2150',
        default_input_tax_account VARCHAR(64) NOT NULL DEFAULT '1410',
        default_inventory_account VARCHAR(64) NOT NULL DEFAULT '1310',
        default_srnb_account VARCHAR(64) NOT NULL DEFAULT '2190',
        default_wip_account VARCHAR(64) NOT NULL DEFAULT '1320',
        default_cogs_account VARCHAR(64) NOT NULL DEFAULT '5010',
        default_purchase_return_account VARCHAR(64) NOT NULL DEFAULT '5010',
        default_purchase_discount_account VARCHAR(64) NOT NULL DEFAULT '5060',
        default_price_variance_account VARCHAR(64) NOT NULL DEFAULT '5040',
        default_stock_adjustment_account VARCHAR(64) NOT NULL DEFAULT '5040',
        default_stock_write_off_account VARCHAR(64) NOT NULL DEFAULT '5050',
        default_mfg_overhead_account VARCHAR(64) NOT NULL DEFAULT '5290',
        default_round_off_account VARCHAR(64) NOT NULL DEFAULT '5695',
        default_write_off_account VARCHAR(64) NOT NULL DEFAULT '5620',
        default_bank_charge_account VARCHAR(64) NOT NULL DEFAULT '5690',
        default_opening_balance_account VARCHAR(64) NOT NULL DEFAULT '3090',
        default_salary_expense_account VARCHAR(64) NOT NULL DEFAULT '5410',
        default_salary_payable_account VARCHAR(64) NOT NULL DEFAULT '2210',
        default_payroll_deduction_account VARCHAR(64) NOT NULL DEFAULT '2220',
        enable_perpetual_inventory TINYINT(1) NOT NULL DEFAULT 1,
        auto_post_payroll_gl TINYINT(1) NOT NULL DEFAULT 1,
        auto_sync_bank_transactions TINYINT(1) NOT NULL DEFAULT 1,
        default_currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        fiscal_year_start_month INT NOT NULL DEFAULT 4,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS acc_gl_entries (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        posting_date DATE NOT NULL,
        account_code VARCHAR(64) NOT NULL,
        account_name VARCHAR(150) NOT NULL DEFAULT '',
        debit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        credit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        voucher_type VARCHAR(64) NOT NULL,
        voucher_no VARCHAR(64) NOT NULL,
        module VARCHAR(32) NOT NULL DEFAULT 'Journal',
        against_account VARCHAR(255) DEFAULT '',
        party_type VARCHAR(32) DEFAULT '',
        party_code VARCHAR(64) DEFAULT '',
        party_name VARCHAR(255) DEFAULT '',
        cost_center VARCHAR(100) DEFAULT '',
        reference_no VARCHAR(120) DEFAULT '',
        is_reversal TINYINT(1) NOT NULL DEFAULT 0,
        remarks VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_gl_acc_date (account_code, posting_date),
        INDEX idx_gl_voucher (voucher_type, voucher_no),
        INDEX idx_gl_party (party_type, party_code),
        INDEX idx_gl_module_date (module, posting_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

# Default Chart of Accounts (preserves every existing account code in Sales/Purchase/Inventory)
# Tuple: (account_code, account_name, parent_code, root_type, account_type, is_group, description)
DEFAULT_COA = [
    # Assets
    ("1000", "Assets", "", "Asset", "", 1, "All assets"),
    ("1100", "Current Assets", "1000", "Asset", "", 1, "Short-term liquid & operating assets"),
    ("1001", "Cash & Bank", "1100", "Asset", "", 1, "Cash and bank balances"),
    ("1010", "Cash on Hand", "1001", "Asset", "Cash", 0, "Primary petty cash account"),
    ("1020", "Primary Bank Account", "1001", "Asset", "Bank", 0, "Default operating bank account"),
    ("1030", "HDFC Current Account", "1001", "Asset", "Bank", 0, "Secondary current bank account"),
    ("1200", "Accounts Receivable", "1100", "Asset", "Receivable", 0, "Domestic customer receivables"),
    ("1210", "Export Receivables", "1100", "Asset", "Receivable", 0, "Export customer receivables"),
    ("1300", "Inventory Assets", "1100", "Asset", "", 1, "Inventory and work in progress"),
    ("1310", "Stock In Hand", "1300", "Asset", "Stock", 0, "Raw material & finished goods stock"),
    ("1320", "Work In Progress (WIP)", "1300", "Asset", "Stock", 0, "Issued production materials in WIP"),
    ("1410", "Input Tax Receivable (GST/VAT)", "1100", "Asset", "Tax", 0, "Recoverable tax on purchases"),
    ("1500", "Fixed Assets", "1000", "Asset", "", 1, "Long-term tangible assets"),
    ("1510", "Office Equipment & Machinery", "1500", "Asset", "Fixed Asset", 0, "Machinery, furniture & equipment"),

    # Liabilities
    ("2000", "Liabilities", "", "Liability", "", 1, "All liabilities"),
    ("2100", "Current Liabilities", "2000", "Liability", "", 1, "Short-term obligations"),
    ("2010", "Accounts Payable", "2100", "Liability", "Payable", 0, "Domestic supplier payables"),
    ("2020", "Import Payables", "2100", "Liability", "Payable", 0, "Import supplier payables"),
    ("2150", "Output Tax Payable (GST/VAT)", "2100", "Liability", "Tax", 0, "Tax collected on sales"),
    ("2190", "Stock Received Not Billed", "2100", "Liability", "Clearing", 0, "GRN clearing account for unbilled receipts"),
    ("2210", "Salaries Payable", "2100", "Liability", "Liability", 0, "Net employee salaries accrued & unpaid"),
    ("2220", "Payroll Deductions Payable", "2100", "Liability", "Liability", 0, "PF/ESI/TDS/statutory deductions payable"),
    ("2500", "Long-Term Liabilities", "2000", "Liability", "", 1, "Long-term borrowings"),
    ("2510", "Bank Loans", "2500", "Liability", "Liability", 0, "Term loans & credit facilities"),

    # Equity
    ("3000", "Equity", "", "Equity", "", 1, "Owner equity & reserves"),
    ("3010", "Owner's Capital / Share Capital", "3000", "Equity", "Equity", 0, "Paid-in capital"),
    ("3020", "Retained Earnings", "3000", "Equity", "Equity", 0, "Accumulated net earnings"),
    ("3090", "Temporary Opening Balance", "3000", "Equity", "Equity", 0, "Opening stock & migration offset"),

    # Income
    ("4000", "Income", "", "Income", "", 1, "All revenue & gains"),
    ("4010", "Sales Revenue (Domestic)", "4000", "Income", "Income Account", 0, "Product sales revenue"),
    ("4020", "Service & Support Income", "4000", "Income", "Income Account", 0, "Service revenue"),
    ("4030", "Export Sales Revenue", "4000", "Income", "Income Account", 0, "Export sales revenue"),
    ("4090", "Sales Returns & Allowances", "4000", "Income", "Income Account", 0, "Contra-revenue for credit notes"),
    ("4410", "Interest & Other Income", "4000", "Income", "Income Account", 0, "Bank interest & misc income"),
    ("4510", "Sales Discounts Given", "4000", "Income", "Income Account", 0, "Contra-revenue invoice discounts"),

    # Expenses
    ("5000", "Expenses", "", "Expense", "", 1, "All operating & direct costs"),
    ("5010", "Cost of Goods Sold / Purchases", "5000", "Expense", "Cost of Goods Sold", 0, "Direct cost of goods sold"),
    ("5020", "Raw Material Consumption", "5000", "Expense", "Direct Expense", 0, "Direct production materials"),
    ("5030", "Freight & Inward Charges", "5000", "Expense", "Direct Expense", 0, "Inbound shipping & handling"),
    ("5040", "Stock Adjustment / Price Variance", "5000", "Expense", "Expense Account", 0, "Stock reconciliation & PO/Bill variance"),
    ("5045", "Inventory Variance", "5000", "Expense", "Expense Account", 0, "Cycle count variance"),
    ("5050", "Stock Write-Off / Disposal", "5000", "Expense", "Expense Account", 0, "Damaged/expired stock disposal"),
    ("5055", "Scrap & Spoilage Loss", "5000", "Expense", "Expense Account", 0, "Scrap loss"),
    ("5060", "Purchase Discounts Received", "5000", "Expense", "Expense Account", 0, "Contra-expense supplier discounts"),
    ("5290", "Manufacturing Applied Overhead", "5000", "Expense", "Expense Account", 0, "Offset for production additional costs"),
    ("5410", "Salaries & Wages Expense", "5000", "Expense", "Expense Account", 0, "Gross employee payroll cost"),
    ("5610", "Office & Administrative Expense", "5000", "Expense", "Expense Account", 0, "General overhead"),
    ("5620", "Write-Off & Bad Debt Expense", "5000", "Expense", "Expense Account", 0, "Payment write-offs & bad debts"),
    ("5690", "Bank Charges & Fees", "5000", "Expense", "Expense Account", 0, "Bank transaction & service charges"),
    ("5695", "Round Off", "5000", "Expense", "Round Off", 0, "Document rounding adjustments"),
    ("5760", "Rent & Utilities", "5000", "Expense", "Expense Account", 0, "Facility rent, electricity & water"),
]

SETTINGS_DEFAULTS = {
    "default_receivable_account": "1200",
    "default_payable_account": "2010",
    "default_bank_account": "1020",
    "default_cash_account": "1010",
    "default_sales_account": "4010",
    "default_sales_return_account": "4090",
    "default_sales_discount_account": "4510",
    "default_output_tax_account": "2150",
    "default_input_tax_account": "1410",
    "default_inventory_account": "1310",
    "default_srnb_account": "2190",
    "default_wip_account": "1320",
    "default_cogs_account": "5010",
    "default_purchase_return_account": "5010",
    "default_purchase_discount_account": "5060",
    "default_price_variance_account": "5040",
    "default_stock_adjustment_account": "5040",
    "default_stock_write_off_account": "5050",
    "default_mfg_overhead_account": "5290",
    "default_round_off_account": "5695",
    "default_write_off_account": "5620",
    "default_bank_charge_account": "5690",
    "default_opening_balance_account": "3090",
    "default_salary_expense_account": "5410",
    "default_salary_payable_account": "2210",
    "default_payroll_deduction_account": "2220",
    "enable_perpetual_inventory": 1,
    "auto_post_payroll_gl": 1,
    "auto_sync_bank_transactions": 1,
    "default_currency": "INR",
    "fiscal_year_start_month": 4,
}


# ============================================================================
# HELPERS & SEEDING
# ============================================================================
def _dec(value, quant: Decimal = _TWO_DP) -> Decimal:
    if value is None or str(value).strip() == "":
        return _ZERO.quantize(quant)
    try:
        return Decimal(str(value)).quantize(quant, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric amount: {value!r}") from exc


def _norm_date(value) -> str:
    if value is None or str(value).strip() == "":
        return date.today().isoformat()
    return str(value).strip()[:10]


def _seed_defaults(cursor) -> None:
    for code, name, parent, root_type, acc_type, is_group, desc in DEFAULT_COA:
        cursor.execute(
            """
            INSERT IGNORE INTO acc_account
                (account_code, account_name, parent_code, root_type, account_type, is_group, description)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            [code, name, parent, root_type, acc_type, is_group, desc],
        )

    cursor.execute("SELECT id FROM acc_settings WHERE id = 1 LIMIT 1")
    if not cursor.fetchone():
        cols = ["id"] + list(SETTINGS_DEFAULTS.keys())
        vals = [1] + list(SETTINGS_DEFAULTS.values())
        placeholders = ", ".join(["%s"] * len(cols))
        cursor.execute(
            f"INSERT INTO acc_settings ({', '.join(cols)}) VALUES ({placeholders})",
            vals,
        )

    # Seed current Indian-style FY (Apr-Mar) idempotently if no fiscal periods exist
    cursor.execute("SELECT COUNT(*) FROM acc_fiscal_period")
    if int(cursor.fetchone()[0] or 0) == 0:
        today = date.today()
        start_year = today.year if today.month >= 4 else today.year - 1
        end_year = start_year + 1
        period_name = f"FY {start_year}-{str(end_year)[-2:]}"
        cursor.execute(
            """
            INSERT IGNORE INTO acc_fiscal_period (period_name, start_date, end_date, status, remarks)
            VALUES (%s, %s, %s, 'Open', 'Default accounting period')
            """,
            [period_name, f"{start_year}-04-01", f"{end_year}-03-31"],
        )


def ensure_gl_tables(cursor=None, force: bool = False) -> None:
    """Create and seed core GL engine tables idempotently for the active tenant DB."""
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    if cursor is not None:
        for ddl in _GL_DDL:
            cursor.execute(ddl)
        _seed_defaults(cursor)
    else:
        with connection.cursor() as cur:
            for ddl in _GL_DDL:
                cur.execute(ddl)
            _seed_defaults(cur)
    _TABLES_READY_DBS.add(db_key)


def get_settings(cursor) -> dict:
    """Return active tenant's Accounts Setup row merged with safe defaults."""
    ensure_gl_tables(cursor)
    cols = list(SETTINGS_DEFAULTS.keys())
    cursor.execute(f"SELECT {', '.join(cols)} FROM acc_settings WHERE id = 1 LIMIT 1")
    row = cursor.fetchone()
    if not row:
        return dict(SETTINGS_DEFAULTS)
    return {k: (v if v is not None else SETTINGS_DEFAULTS[k]) for k, v in zip(cols, row)}


def _check_fiscal_period_open(cursor, posting_date_str: str) -> None:
    cursor.execute(
        """
        SELECT period_name, status
        FROM acc_fiscal_period
        WHERE %s BETWEEN start_date AND end_date
        ORDER BY id DESC
        LIMIT 1
        """,
        [posting_date_str],
    )
    row = cursor.fetchone()
    if row and str(row[1]) == "Closed":
        raise ValueError(
            f"Posting date {posting_date_str} falls in closed fiscal period '{row[0]}'."
        )


def _lookup_account(cursor, account_code: str) -> tuple[str, str, str, int, int]:
    """Return (account_code, account_name, root_type, is_group, disabled)."""
    code = str(account_code or "").strip()
    if not code:
        raise ValueError("Account code cannot be empty for General Ledger posting.")
    cursor.execute(
        """
        SELECT account_code, account_name, root_type, is_group, disabled
        FROM acc_account
        WHERE account_code = %s
        LIMIT 1
        """,
        [code],
    )
    row = cursor.fetchone()
    if not row:
        raise ValueError(f"GL account '{code}' does not exist in Chart of Accounts.")
    if int(row[3] or 0) == 1:
        raise ValueError(f"Cannot post directly to group account '{row[0]} - {row[1]}'.")
    if int(row[4] or 0) == 1:
        raise ValueError(f"GL account '{row[0]} - {row[1]}' is disabled.")
    return row[0], row[1], row[2], int(row[3] or 0), int(row[4] or 0)


# ============================================================================
# CORE APPEND-ONLY POSTING & REVERSAL
# ============================================================================
def post_gl_entries(
    cursor,
    *,
    voucher_type: str,
    voucher_no: str,
    module: str,
    posting_date,
    entries: list[dict],
    reference_no: str = "",
    remarks: str = "",
    is_reversal: bool = False,
) -> dict:
    """
    Validate and append balanced double-entry GL lines inside the caller's transaction.

    Each item in `entries` is a dict:
        {
            "account_code": "1200",
            "debit": Decimal("100.00"),
            "credit": Decimal("0.00"),
            "party_type": "Customer",   # optional
            "party_code": "CUST-001",   # optional
            "party_name": "Acme Corp",  # optional
            "cost_center": "",          # optional
            "remarks": "",              # optional
        }
    """
    ensure_gl_tables(cursor)
    p_date = _norm_date(posting_date)
    if not is_reversal:
        _check_fiscal_period_open(cursor, p_date)

    cleaned: list[dict] = []
    total_dr = _ZERO
    total_cr = _ZERO

    for raw in entries or []:
        dr = _dec(raw.get("debit", 0))
        cr = _dec(raw.get("credit", 0))
        if dr < _ZERO or cr < _ZERO:
            raise ValueError("GL Debit and Credit amounts cannot be negative.")
        if dr > _ZERO and cr > _ZERO:
            raise ValueError("A single GL line cannot have both Debit and Credit greater than zero.")
        if dr == _ZERO and cr == _ZERO:
            continue

        acc_code, acc_name, _, _, _ = _lookup_account(cursor, raw.get("account_code"))
        total_dr += dr
        total_cr += cr
        cleaned.append({
            "account_code": acc_code,
            "account_name": acc_name,
            "debit": dr,
            "credit": cr,
            "party_type": str(raw.get("party_type") or "").strip()[:32],
            "party_code": str(raw.get("party_code") or "").strip()[:64],
            "party_name": str(raw.get("party_name") or "").strip()[:255],
            "cost_center": str(raw.get("cost_center") or "").strip()[:100],
            "remarks": str(raw.get("remarks") or remarks or "").strip()[:255],
        })

    if not cleaned:
        return {"posted": False, "count": 0, "total_debit": "0.00", "total_credit": "0.00"}

    if len(cleaned) < 2:
        raise ValueError(
            f"GL posting for {voucher_type} {voucher_no} requires at least 2 balanced lines."
        )

    diff = (total_dr - total_cr).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    if diff != _ZERO:
        raise ValueError(
            f"Unbalanced General Ledger posting for {voucher_type} {voucher_no}: "
            f"Debit {total_dr} != Credit {total_cr} (difference {diff})."
        )

    dr_accounts = list(dict.fromkeys(e["account_code"] for e in cleaned if e["debit"] > _ZERO))
    cr_accounts = list(dict.fromkeys(e["account_code"] for e in cleaned if e["credit"] > _ZERO))

    for e in cleaned:
        against_list = cr_accounts if e["debit"] > _ZERO else dr_accounts
        against = ", ".join(against_list)[:255]
        cursor.execute(
            """
            INSERT INTO acc_gl_entries (
                posting_date, account_code, account_name, debit, credit,
                voucher_type, voucher_no, module, against_account,
                party_type, party_code, party_name, cost_center,
                reference_no, is_reversal, remarks
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [
                p_date,
                e["account_code"],
                e["account_name"],
                e["debit"],
                e["credit"],
                str(voucher_type)[:64],
                str(voucher_no)[:64],
                str(module)[:32],
                against,
                e["party_type"],
                e["party_code"],
                e["party_name"],
                e["cost_center"],
                str(reference_no or "")[:120],
                1 if is_reversal else 0,
                e["remarks"],
            ],
        )

    return {
        "posted": True,
        "count": len(cleaned),
        "total_debit": str(total_dr.quantize(_TWO_DP)),
        "total_credit": str(total_cr.quantize(_TWO_DP)),
    }


def reverse_voucher_gl_entries(cursor, voucher_type: str, voucher_no: str, reason: str = "") -> int:
    """
    Append offsetting reversing rows for any net non-zero GL balance left on a voucher.
    Safe to call idempotently (calling twice results in 0 additional rows).
    """
    ensure_gl_tables(cursor)
    cursor.execute(
        """
        SELECT account_code, module, party_type, party_code, party_name, cost_center,
               reference_no, SUM(debit) AS net_dr, SUM(credit) AS net_cr
        FROM acc_gl_entries
        WHERE voucher_type = %s AND voucher_no = %s
        GROUP BY account_code, module, party_type, party_code, party_name, cost_center, reference_no
        """,
        [voucher_type, voucher_no],
    )
    rows = cursor.fetchall()
    if not rows:
        return 0

    note = f"Reversal of {voucher_no}" + (f": {reason}" if reason else "")
    rev_entries: list[dict] = []
    module_name = "Journal"
    ref_no = ""

    for acc_code, mod, p_type, p_code, p_name, cc, ref, sum_dr, sum_cr in rows:
        module_name = mod or module_name
        ref_no = ref or ref_no
        net = (_dec(sum_dr) - _dec(sum_cr)).quantize(_TWO_DP)
        if net == _ZERO:
            continue
        rev_entries.append({
            "account_code": acc_code,
            "debit": abs(net) if net < _ZERO else _ZERO,
            "credit": net if net > _ZERO else _ZERO,
            "party_type": p_type or "",
            "party_code": p_code or "",
            "party_name": p_name or "",
            "cost_center": cc or "",
            "remarks": note,
        })

    if not rev_entries:
        return 0

    res = post_gl_entries(
        cursor,
        voucher_type=voucher_type,
        voucher_no=voucher_no,
        module=module_name,
        posting_date=date.today().isoformat(),
        entries=rev_entries,
        reference_no=ref_no,
        remarks=note,
        is_reversal=True,
    )
    return int(res.get("count", 0))


# ============================================================================
# LINKED BANK TRANSACTION SYNC (No circular imports with accounts.py)
# ============================================================================
def _bank_table_exists(cursor) -> bool:
    cursor.execute(
        """
        SELECT 1 FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acc_bank_account'
        LIMIT 1
        """
    )
    return bool(cursor.fetchone())


def _find_bank_account_by_gl(cursor, gl_account_code: str) -> str | None:
    if not gl_account_code or not _bank_table_exists(cursor):
        return None
    cursor.execute(
        "SELECT bank_code FROM acc_bank_account WHERE gl_account_code = %s LIMIT 1",
        [str(gl_account_code).strip()],
    )
    row = cursor.fetchone()
    return str(row[0]) if row else None


def _next_bank_doc_no(cursor) -> str:
    prefix = f"ACC-BNK-{date.today().year}-"
    cursor.execute(
        "SELECT doc_no FROM acc_bank_transaction WHERE doc_no LIKE %s ORDER BY id DESC LIMIT 50",
        [f"{prefix}%"],
    )
    max_seq = 0
    for (existing,) in cursor.fetchall():
        tail = str(existing).split("/")[-1].replace(prefix, "")
        # Strip revision suffix if present
        base = str(existing).split("/")[0]
        suffix = base.replace(prefix, "")
        if suffix.isdigit():
            max_seq = max(max_seq, int(suffix))
    return f"{prefix}{max_seq + 1:04d}"


def sync_bank_transaction(
    cursor,
    *,
    txn_type: str,
    sub_type: str,
    gl_account_code: str,
    counter_account_code: str,
    posting_date,
    amount,
    currency: str = "INR",
    payment_mode: str = "Bank Transfer",
    reference_no: str = "",
    reference_date=None,
    party_type: str = "",
    party_code: str = "",
    party_name: str = "",
    source_voucher_type: str = "",
    source_voucher_no: str = "",
    remarks: str = "",
) -> dict:
    """
    Auto-record a linked Bank Deposit or Bank Credit row when a Sales Payment,
    Purchase Payment, or Salary Slip payout hits a Bank/Cash GL account.
    Does NOT post duplicate GL rows (the source voucher already posted GL).
    """
    cfg = get_settings(cursor)
    if not int(cfg.get("auto_sync_bank_transactions", 1)):
        return {"synced": False}
    bank_code = _find_bank_account_by_gl(cursor, gl_account_code)
    if not bank_code:
        return {"synced": False}
    amt = _dec(amount)
    if amt <= _ZERO:
        return {"synced": False}

    # Avoid duplicate sync if called twice for same source voucher
    if source_voucher_type and source_voucher_no:
        cursor.execute(
            """
            SELECT doc_no FROM acc_bank_transaction
            WHERE source_voucher_type = %s AND source_voucher_no = %s AND status != 'Cancelled'
            LIMIT 1
            """,
            [source_voucher_type, source_voucher_no],
        )
        existing = cursor.fetchone()
        if existing:
            return {"synced": True, "doc_no": existing[0], "bank_account_code": bank_code}

    doc_no = _next_bank_doc_no(cursor)
    p_date = _norm_date(posting_date)
    r_date = _norm_date(reference_date) if reference_date else None
    cursor.execute(
        """
        INSERT INTO acc_bank_transaction (
            doc_no, base_doc_no, revision_no, txn_type, sub_type,
            bank_account_code, gl_account_code, counter_account_code, counter_bank_code,
            posting_date, amount, currency, payment_mode, reference_no, reference_date,
            party_type, party_code, party_name,
            source_voucher_type, source_voucher_no,
            is_reconciled, reconciled_date, remarks, status
        ) VALUES (
            %s, %s, 0, %s, %s,
            %s, %s, %s, '',
            %s, %s, %s, %s, %s, %s,
            %s, %s, %s,
            %s, %s,
            0, NULL, %s, 'Submitted'
        )
        """,
        [
            doc_no, doc_no, txn_type, sub_type,
            bank_code, str(gl_account_code)[:64], str(counter_account_code or "")[:64],
            p_date, amt, str(currency or "INR")[:16], str(payment_mode or "Bank Transfer")[:64],
            str(reference_no or "")[:120], r_date,
            str(party_type or "")[:32], str(party_code or "")[:64], str(party_name or "")[:255],
            str(source_voucher_type or "")[:64], str(source_voucher_no or "")[:64],
            str(remarks or f"{sub_type}: {source_voucher_no}")[:255],
        ],
    )
    return {"synced": True, "doc_no": doc_no, "bank_account_code": bank_code}


def cancel_synced_bank_transactions(cursor, source_voucher_type: str, source_voucher_no: str, reason: str = "") -> int:
    """Cancel linked acc_bank_transaction rows when their source payment is cancelled/revised."""
    if not _bank_table_exists(cursor):
        return 0
    cursor.execute(
        """
        UPDATE acc_bank_transaction
        SET status = 'Cancelled',
            is_cancelled = 1,
            cancelled_at = CURRENT_TIMESTAMP,
            cancel_reason = %s
        WHERE source_voucher_type = %s AND source_voucher_no = %s AND status != 'Cancelled'
        """,
        [str(reason or "Source voucher cancelled")[:255], source_voucher_type, source_voucher_no],
    )
    return cursor.rowcount


# ============================================================================
# STOCK VALUE READER (Always matches stock_moves to exact decimal)
# ============================================================================
def get_voucher_stock_value(cursor, voucher_type: str, voucher_no: str, *, mode: str = "abs_total") -> Decimal:
    """
    Read exact stock value moved by a voucher from `stock_moves` (non-reversal rows).
    mode:
      - 'abs_total': sum(abs(value_change))
      - 'outgoing':  sum(abs(value_change)) where qty_change < 0
      - 'incoming':  sum(value_change) where qty_change > 0
      - 'net':       sum(value_change) (signed)
    """
    if mode == "outgoing":
        sql = "SELECT COALESCE(SUM(ABS(value_change)), 0) FROM stock_moves WHERE voucher_type=%s AND voucher_no=%s AND is_reversal=0 AND qty_change < 0"
    elif mode == "incoming":
        sql = "SELECT COALESCE(SUM(value_change), 0) FROM stock_moves WHERE voucher_type=%s AND voucher_no=%s AND is_reversal=0 AND qty_change > 0"
    elif mode == "net":
        sql = "SELECT COALESCE(SUM(value_change), 0) FROM stock_moves WHERE voucher_type=%s AND voucher_no=%s AND is_reversal=0"
    else:
        sql = "SELECT COALESCE(SUM(ABS(value_change)), 0) FROM stock_moves WHERE voucher_type=%s AND voucher_no=%s AND is_reversal=0"
    cursor.execute(sql, [voucher_type, voucher_no])
    row = cursor.fetchone()
    return _dec(row[0] if row else 0)


# ============================================================================
# HIGH-LEVEL MODULE POSTING RECIPES
# ============================================================================
def _effective_discount(net_subtotal: Decimal, tax_total: Decimal, apply_on: str, disc_pct: Decimal, disc_amt: Decimal) -> Decimal:
    pre_round = net_subtotal + tax_total
    disc_base = net_subtotal if apply_on == "Net Total" else pre_round
    if disc_amt > _ZERO:
        eff = disc_amt
    elif disc_pct > _ZERO:
        eff = (disc_base * disc_pct / Decimal("100")).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    else:
        eff = _ZERO
    return min(pre_round, max(_ZERO, eff)).quantize(_TWO_DP, rounding=ROUND_HALF_UP)


def post_sales_delivery_gl(cursor, *, doc_no: str, posting_date, customer_code: str, customer_name: str, remarks: str = "") -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("enable_perpetual_inventory", 1)):
        return {"posted": False}
    stock_val = get_voucher_stock_value(cursor, "Sales Delivery", doc_no, mode="outgoing")
    if stock_val <= _ZERO:
        return {"posted": False}
    return post_gl_entries(
        cursor,
        voucher_type="Sales Delivery",
        voucher_no=doc_no,
        module="Sales",
        posting_date=posting_date,
        entries=[
            {"account_code": cfg["default_cogs_account"], "debit": stock_val, "party_type": "Customer", "party_code": customer_code, "party_name": customer_name},
            {"account_code": cfg["default_inventory_account"], "credit": stock_val, "party_type": "Customer", "party_code": customer_code, "party_name": customer_name},
        ],
        remarks=remarks or f"COGS for Sales Delivery {doc_no}",
    )


def post_sales_invoice_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    customer_code: str,
    customer_name: str,
    debit_to_account: str,
    lines: list[dict],
    net_subtotal: Decimal,
    tax_total: Decimal,
    apply_discount_on: str,
    additional_discount_pct: Decimal,
    additional_discount_amt: Decimal,
    rounding_adjustment: Decimal,
    grand_total: Decimal,
    update_stock: bool = False,
    reference_no: str = "",
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    ar_acc = debit_to_account or cfg["default_receivable_account"]
    eff_disc = _effective_discount(
        _dec(net_subtotal), _dec(tax_total), apply_discount_on,
        _dec(additional_discount_pct), _dec(additional_discount_amt),
    )
    round_adj = _dec(rounding_adjustment)
    gt = _dec(grand_total)
    tax = _dec(tax_total)

    entries: list[dict] = [
        {"account_code": ar_acc, "debit": gt, "party_type": "Customer", "party_code": customer_code, "party_name": customer_name}
    ]
    if eff_disc > _ZERO:
        entries.append({"account_code": cfg["default_sales_discount_account"], "debit": eff_disc})

    income_buckets: dict[str, Decimal] = {}
    for line in lines:
        amt = _dec(line.get("line_net", 0))
        if amt <= _ZERO:
            continue
        acc = str(line.get("income_account") or cfg["default_sales_account"]).strip()
        income_buckets[acc] = income_buckets.get(acc, _ZERO) + amt
    for acc, amt in income_buckets.items():
        entries.append({"account_code": acc, "credit": amt.quantize(_TWO_DP)})

    if tax > _ZERO:
        entries.append({"account_code": cfg["default_output_tax_account"], "credit": tax})

    if round_adj > _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "credit": round_adj})
    elif round_adj < _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "debit": abs(round_adj)})

    if update_stock and int(cfg.get("enable_perpetual_inventory", 1)):
        stock_val = get_voucher_stock_value(cursor, "Sales Invoice", doc_no, mode="outgoing")
        if stock_val > _ZERO:
            entries.append({"account_code": cfg["default_cogs_account"], "debit": stock_val})
            entries.append({"account_code": cfg["default_inventory_account"], "credit": stock_val})

    return post_gl_entries(
        cursor,
        voucher_type="Sales Invoice",
        voucher_no=doc_no,
        module="Sales",
        posting_date=posting_date,
        entries=entries,
        reference_no=reference_no,
        remarks=remarks or f"Sales Invoice {doc_no}",
    )


def post_sales_payment_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    customer_code: str,
    customer_name: str,
    paid_from_account: str,
    paid_to_account: str,
    amount_received: Decimal,
    write_off_amount: Decimal = _ZERO,
    currency: str = "INR",
    mode_of_payment: str = "Bank Transfer",
    reference_no: str = "",
    reference_date=None,
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    ar_acc = paid_from_account or cfg["default_receivable_account"]
    bank_acc = paid_to_account or cfg["default_bank_account"]
    amt = _dec(amount_received)
    wo = _dec(write_off_amount)
    ar_credit = (amt - wo).quantize(_TWO_DP)

    entries: list[dict] = [
        {"account_code": bank_acc, "debit": amt},
        {"account_code": ar_acc, "credit": ar_credit, "party_type": "Customer", "party_code": customer_code, "party_name": customer_name},
    ]
    if wo > _ZERO:
        entries.append({"account_code": cfg["default_write_off_account"], "credit": wo})

    res = post_gl_entries(
        cursor,
        voucher_type="Sales Payment",
        voucher_no=doc_no,
        module="Sales",
        posting_date=posting_date,
        entries=entries,
        reference_no=reference_no,
        remarks=remarks or f"Customer Payment {doc_no}",
    )
    sync_bank_transaction(
        cursor,
        txn_type="Bank Deposit",
        sub_type="Customer Payment",
        gl_account_code=bank_acc,
        counter_account_code=ar_acc,
        posting_date=posting_date,
        amount=amt,
        currency=currency,
        payment_mode=mode_of_payment,
        reference_no=reference_no,
        reference_date=reference_date,
        party_type="Customer",
        party_code=customer_code,
        party_name=customer_name,
        source_voucher_type="Sales Payment",
        source_voucher_no=doc_no,
        remarks=remarks or f"Customer receipt {doc_no}",
    )
    return res


def post_sales_return_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    customer_code: str,
    customer_name: str,
    net_subtotal: Decimal,
    tax_total: Decimal,
    grand_total: Decimal,
    restock_inventory: bool = False,
    reference_no: str = "",
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    net = _dec(net_subtotal)
    tax = _dec(tax_total)
    gt = _dec(grand_total)
    round_adj = (gt - (net + tax)).quantize(_TWO_DP)

    entries: list[dict] = [
        {"account_code": cfg["default_sales_return_account"], "debit": net},
        {"account_code": cfg["default_receivable_account"], "credit": gt, "party_type": "Customer", "party_code": customer_code, "party_name": customer_name},
    ]
    if tax > _ZERO:
        entries.append({"account_code": cfg["default_output_tax_account"], "debit": tax})
    if round_adj > _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "debit": round_adj})
    elif round_adj < _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "credit": abs(round_adj)})

    if restock_inventory and int(cfg.get("enable_perpetual_inventory", 1)):
        stock_val = get_voucher_stock_value(cursor, "Sales Return", doc_no, mode="incoming")
        if stock_val > _ZERO:
            entries.append({"account_code": cfg["default_inventory_account"], "debit": stock_val})
            entries.append({"account_code": cfg["default_cogs_account"], "credit": stock_val})

    return post_gl_entries(
        cursor,
        voucher_type="Sales Return",
        voucher_no=doc_no,
        module="Sales",
        posting_date=posting_date,
        entries=entries,
        reference_no=reference_no,
        remarks=remarks or f"Sales Return / Credit Note {doc_no}",
    )


def post_purchase_receipt_gl(cursor, *, doc_no: str, posting_date, supplier_code: str, supplier_name: str, remarks: str = "") -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("enable_perpetual_inventory", 1)):
        return {"posted": False}
    stock_val = get_voucher_stock_value(cursor, "Purchase Receipt", doc_no, mode="incoming")
    if stock_val <= _ZERO:
        return {"posted": False}
    return post_gl_entries(
        cursor,
        voucher_type="Purchase Receipt",
        voucher_no=doc_no,
        module="Purchase",
        posting_date=posting_date,
        entries=[
            {"account_code": cfg["default_inventory_account"], "debit": stock_val, "party_type": "Supplier", "party_code": supplier_code, "party_name": supplier_name},
            {"account_code": cfg["default_srnb_account"], "credit": stock_val, "party_type": "Supplier", "party_code": supplier_code, "party_name": supplier_name},
        ],
        remarks=remarks or f"Goods Receipt {doc_no}",
    )


def post_purchase_invoice_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    supplier_code: str,
    supplier_name: str,
    credit_to_account: str,
    lines: list[dict],
    net_subtotal: Decimal,
    tax_total: Decimal,
    apply_discount_on: str,
    additional_discount_pct: Decimal,
    additional_discount_amt: Decimal,
    rounding_adjustment: Decimal,
    grand_total: Decimal,
    reference_receipt_no: str = "",
    update_stock: bool = False,
    reference_no: str = "",
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    ap_acc = credit_to_account or cfg["default_payable_account"]
    net = _dec(net_subtotal)
    tax = _dec(tax_total)
    gt = _dec(grand_total)
    round_adj = _dec(rounding_adjustment)
    eff_disc = _effective_discount(
        net, tax, apply_discount_on, _dec(additional_discount_pct), _dec(additional_discount_amt)
    )
    perpetual = int(cfg.get("enable_perpetual_inventory", 1)) == 1

    entries: list[dict] = [
        {"account_code": ap_acc, "credit": gt, "party_type": "Supplier", "party_code": supplier_code, "party_name": supplier_name}
    ]
    if eff_disc > _ZERO:
        entries.append({"account_code": cfg["default_purchase_discount_account"], "credit": eff_disc})

    if reference_receipt_no and perpetual:
        # Clear SRNB at exact billed receipt portion (send any price difference to Price Variance)
        receipt_cost = get_voucher_stock_value(cursor, "Purchase Receipt", reference_receipt_no, mode="incoming")
        if receipt_cost > _ZERO:
            entries.append({"account_code": cfg["default_srnb_account"], "debit": net})
        else:
            entries.append({"account_code": cfg["default_cogs_account"], "debit": net})
    elif update_stock and perpetual:
        entries.append({"account_code": cfg["default_inventory_account"], "debit": net})
    else:
        exp_buckets: dict[str, Decimal] = {}
        for line in lines:
            amt = _dec(line.get("line_net", 0))
            if amt <= _ZERO:
                continue
            acc = str(line.get("expense_account") or cfg["default_cogs_account"]).strip()
            exp_buckets[acc] = exp_buckets.get(acc, _ZERO) + amt
        for acc, amt in exp_buckets.items():
            entries.append({"account_code": acc, "debit": amt.quantize(_TWO_DP)})

    if tax > _ZERO:
        entries.append({"account_code": cfg["default_input_tax_account"], "debit": tax})
    if round_adj > _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "debit": round_adj})
    elif round_adj < _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "credit": abs(round_adj)})

    return post_gl_entries(
        cursor,
        voucher_type="Purchase Invoice",
        voucher_no=doc_no,
        module="Purchase",
        posting_date=posting_date,
        entries=entries,
        reference_no=reference_no,
        remarks=remarks or f"Purchase Invoice {doc_no}",
    )


def post_purchase_payment_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    supplier_code: str,
    supplier_name: str,
    paid_from_account: str,
    paid_to_account: str,
    amount_paid: Decimal,
    write_off_amount: Decimal = _ZERO,
    currency: str = "INR",
    mode_of_payment: str = "Bank Transfer",
    reference_no: str = "",
    reference_date=None,
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    bank_acc = paid_from_account or cfg["default_bank_account"]
    ap_acc = paid_to_account or cfg["default_payable_account"]
    amt = _dec(amount_paid)
    wo = _dec(write_off_amount)
    ap_debit = (amt - wo).quantize(_TWO_DP)

    entries: list[dict] = [
        {"account_code": ap_acc, "debit": ap_debit, "party_type": "Supplier", "party_code": supplier_code, "party_name": supplier_name},
        {"account_code": bank_acc, "credit": amt},
    ]
    if wo > _ZERO:
        entries.append({"account_code": cfg["default_write_off_account"], "debit": wo})

    res = post_gl_entries(
        cursor,
        voucher_type="Purchase Payment",
        voucher_no=doc_no,
        module="Purchase",
        posting_date=posting_date,
        entries=entries,
        reference_no=reference_no,
        remarks=remarks or f"Supplier Payment {doc_no}",
    )
    sync_bank_transaction(
        cursor,
        txn_type="Bank Credit",
        sub_type="Supplier Payment",
        gl_account_code=bank_acc,
        counter_account_code=ap_acc,
        posting_date=posting_date,
        amount=amt,
        currency=currency,
        payment_mode=mode_of_payment,
        reference_no=reference_no,
        reference_date=reference_date,
        party_type="Supplier",
        party_code=supplier_code,
        party_name=supplier_name,
        source_voucher_type="Purchase Payment",
        source_voucher_no=doc_no,
        remarks=remarks or f"Supplier payment {doc_no}",
    )
    return res


def post_purchase_return_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    supplier_code: str,
    supplier_name: str,
    net_subtotal: Decimal,
    tax_total: Decimal,
    grand_total: Decimal,
    return_stock: bool = False,
    reference_no: str = "",
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    net = _dec(net_subtotal)
    tax = _dec(tax_total)
    gt = _dec(grand_total)
    round_adj = (gt - (net + tax)).quantize(_TWO_DP)
    credit_acc = (
        cfg["default_inventory_account"]
        if (return_stock and int(cfg.get("enable_perpetual_inventory", 1)))
        else cfg["default_purchase_return_account"]
    )

    entries: list[dict] = [
        {"account_code": cfg["default_payable_account"], "debit": gt, "party_type": "Supplier", "party_code": supplier_code, "party_name": supplier_name},
        {"account_code": credit_acc, "credit": net},
    ]
    if tax > _ZERO:
        entries.append({"account_code": cfg["default_input_tax_account"], "credit": tax})
    if round_adj > _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "credit": round_adj})
    elif round_adj < _ZERO:
        entries.append({"account_code": cfg["default_round_off_account"], "debit": abs(round_adj)})

    return post_gl_entries(
        cursor,
        voucher_type="Purchase Return",
        voucher_no=doc_no,
        module="Purchase",
        posting_date=posting_date,
        entries=entries,
        reference_no=reference_no,
        remarks=remarks or f"Purchase Return / Debit Note {doc_no}",
    )


def post_opening_stock_gl(cursor, *, item_code: str, posting_date, value: Decimal, remarks: str = "") -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("enable_perpetual_inventory", 1)):
        return {"posted": False}
    val = _dec(value)
    if val <= _ZERO:
        return {"posted": False}
    return post_gl_entries(
        cursor,
        voucher_type="Opening Stock",
        voucher_no=item_code,
        module="Inventory",
        posting_date=posting_date,
        entries=[
            {"account_code": cfg["default_inventory_account"], "debit": val},
            {"account_code": cfg["default_opening_balance_account"], "credit": val},
        ],
        remarks=remarks or f"Opening stock for {item_code}",
    )


def post_inventory_adjustment_gl(cursor, *, doc_no: str, posting_date, adjustment_account: str = "", remarks: str = "") -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("enable_perpetual_inventory", 1)):
        return {"posted": False}
    net_val = get_voucher_stock_value(cursor, "Inventory Adjustment", doc_no, mode="net")
    if net_val == _ZERO:
        return {"posted": False}
    adj_acc = adjustment_account or cfg["default_stock_adjustment_account"]
    abs_val = abs(net_val)
    if net_val > _ZERO:
        entries = [
            {"account_code": cfg["default_inventory_account"], "debit": abs_val},
            {"account_code": adj_acc, "credit": abs_val},
        ]
    else:
        entries = [
            {"account_code": adj_acc, "debit": abs_val},
            {"account_code": cfg["default_inventory_account"], "credit": abs_val},
        ]
    return post_gl_entries(
        cursor,
        voucher_type="Inventory Adjustment",
        voucher_no=doc_no,
        module="Inventory",
        posting_date=posting_date,
        entries=entries,
        remarks=remarks or f"Stock Adjustment {doc_no}",
    )


def post_inventory_disposal_gl(cursor, *, doc_no: str, posting_date, write_off_account: str = "", remarks: str = "") -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("enable_perpetual_inventory", 1)):
        return {"posted": False}
    val = get_voucher_stock_value(cursor, "Inventory Disposal", doc_no, mode="outgoing")
    if val <= _ZERO:
        return {"posted": False}
    wo_acc = write_off_account or cfg["default_stock_write_off_account"]
    return post_gl_entries(
        cursor,
        voucher_type="Inventory Disposal",
        voucher_no=doc_no,
        module="Inventory",
        posting_date=posting_date,
        entries=[
            {"account_code": wo_acc, "debit": val},
            {"account_code": cfg["default_inventory_account"], "credit": val},
        ],
        remarks=remarks or f"Stock Disposal {doc_no}",
    )


def post_mfg_material_issue_gl(cursor, *, doc_no: str, posting_date, remarks: str = "") -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("enable_perpetual_inventory", 1)):
        return {"posted": False}
    val = get_voucher_stock_value(cursor, "WO Material Issue", doc_no, mode="outgoing")
    if val <= _ZERO:
        return {"posted": False}
    return post_gl_entries(
        cursor,
        voucher_type="WO Material Issue",
        voucher_no=doc_no,
        module="Manufacturing",
        posting_date=posting_date,
        entries=[
            {"account_code": cfg["default_wip_account"], "debit": val},
            {"account_code": cfg["default_inventory_account"], "credit": val},
        ],
        remarks=remarks or f"Material Issue {doc_no}",
    )


def post_mfg_production_entry_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    auto_consume: bool,
    material_cost: Decimal,
    additional_cost: Decimal,
    total_cost: Decimal,
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("enable_perpetual_inventory", 1)):
        return {"posted": False}
    mat = _dec(material_cost)
    addl = _dec(additional_cost)
    tot = _dec(total_cost)
    if tot <= _ZERO or (mat + addl) <= _ZERO:
        return {"posted": False}
    # Guarantee exact balance against stored total_cost
    tot = (mat + addl).quantize(_TWO_DP)
    credit_src = cfg["default_inventory_account"] if auto_consume else cfg["default_wip_account"]

    entries: list[dict] = [{"account_code": cfg["default_inventory_account"], "debit": tot}]
    if mat > _ZERO:
        entries.append({"account_code": credit_src, "credit": mat})
    if addl > _ZERO:
        entries.append({"account_code": cfg["default_mfg_overhead_account"], "credit": addl})

    return post_gl_entries(
        cursor,
        voucher_type="WO Manufacture",
        voucher_no=doc_no,
        module="Manufacturing",
        posting_date=posting_date,
        entries=entries,
        remarks=remarks or f"Production Entry {doc_no}",
    )


def post_salary_slip_gl(
    cursor,
    *,
    doc_no: str,
    posting_date,
    employee_code: str,
    employee_name: str,
    gross_earnings: Decimal,
    total_deductions: Decimal,
    net_pay: Decimal,
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("auto_post_payroll_gl", 1)):
        return {"posted": False}
    gross = _dec(gross_earnings)
    ded = _dec(total_deductions)
    net = _dec(net_pay)
    if gross <= _ZERO:
        return {"posted": False}
    # Ensure exact match with gross = net + deductions
    if (net + ded) != gross:
        net = (gross - ded).quantize(_TWO_DP)
    entries: list[dict] = [
        {"account_code": cfg["default_salary_expense_account"], "debit": gross, "party_type": "Employee", "party_code": employee_code, "party_name": employee_name},
        {"account_code": cfg["default_salary_payable_account"], "credit": net, "party_type": "Employee", "party_code": employee_code, "party_name": employee_name},
    ]
    if ded > _ZERO:
        entries.append({"account_code": cfg["default_payroll_deduction_account"], "credit": ded})
    return post_gl_entries(
        cursor,
        voucher_type="Salary Slip",
        voucher_no=doc_no,
        module="HRM",
        posting_date=posting_date,
        entries=entries,
        remarks=remarks or f"Salary accrual {doc_no}",
    )


def post_salary_paid_gl(
    cursor,
    *,
    doc_no: str,
    payment_date,
    employee_code: str,
    employee_name: str,
    net_pay: Decimal,
    payment_mode: str = "Bank Transfer",
    bank_account_code: str = "",
    currency: str = "INR",
    remarks: str = "",
) -> dict:
    cfg = get_settings(cursor)
    if not int(cfg.get("auto_post_payroll_gl", 1)):
        return {"posted": False}
    amt = _dec(net_pay)
    if amt <= _ZERO:
        return {"posted": False}
    if bank_account_code:
        cash_bank_acc = bank_account_code
    elif str(payment_mode or "").lower() == "cash":
        cash_bank_acc = cfg["default_cash_account"]
    else:
        cash_bank_acc = cfg["default_bank_account"]

    res = post_gl_entries(
        cursor,
        voucher_type="Salary Payment",
        voucher_no=doc_no,
        module="HRM",
        posting_date=payment_date,
        entries=[
            {"account_code": cfg["default_salary_payable_account"], "debit": amt, "party_type": "Employee", "party_code": employee_code, "party_name": employee_name},
            {"account_code": cash_bank_acc, "credit": amt},
        ],
        remarks=remarks or f"Salary payout {doc_no}",
    )
    sync_bank_transaction(
        cursor,
        txn_type="Bank Credit",
        sub_type="Payroll Payment",
        gl_account_code=cash_bank_acc,
        counter_account_code=cfg["default_salary_payable_account"],
        posting_date=payment_date,
        amount=amt,
        currency=currency,
        payment_mode=payment_mode,
        party_type="Employee",
        party_code=employee_code,
        party_name=employee_name,
        source_voucher_type="Salary Slip",
        source_voucher_no=doc_no,
        remarks=remarks or f"Salary paid {doc_no}",
    )
    return res
