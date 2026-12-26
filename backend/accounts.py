"""
Single-file Accounts & Banking Backend Module (erp_core/backend/accounts.py)

Contains:
- 4 tenant-scoped MySQL InnoDB tables (`_ACCOUNTS_DDL`):
    1. acc_journal_entry         / acc_journal_entry_details
    2. acc_bank_account
    3. acc_bank_transaction      (Bank Deposit = Money In, Bank Credit = Money Out)
  (Plus 4 core GL tables from `gl_engine.py`: acc_account, acc_fiscal_period,
   acc_settings, acc_gl_entries)
- Accounts Setup, Fiscal Periods & Chart of Accounts management
- General Ledger Enquiry (with opening & running balance)
- Idempotent Backfill GL tool for pre-existing Submitted documents
- Journal Entries (Draft / Submitted / Cancel & Revise via `revision_engine`)
- Bank Accounts & Bank Deposits / Bank Credits (auto-synced with Sales Payment,
  Purchase Payment & Salary Slip payouts + Reconciliation toggle)
- Financial Reports: Trial Balance, Profit & Loss, Balance Sheet
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

import gl_engine
import revision_engine
from tenant_db import connection, get_current_tenant_db, tenant_atomic

_TWO_DP = Decimal("0.01")
_ZERO = Decimal("0.00")
_TABLES_READY_DBS = set()
_VALID_STATUSES = {"Draft", "Submitted"}
_VALID_ROOT_TYPES = {"Asset", "Liability", "Equity", "Income", "Expense"}
_VALID_BANK_TXN_TYPES = {"Bank Deposit", "Bank Credit"}

_ACCOUNTS_DDL = [
    """
    CREATE TABLE IF NOT EXISTS acc_journal_entry (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        entry_type VARCHAR(48) NOT NULL DEFAULT 'Journal Entry',
        posting_date DATE NOT NULL,
        reference_no VARCHAR(120) DEFAULT '',
        reference_date DATE NULL,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        total_debit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_credit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_jv_date (posting_date),
        INDEX idx_jv_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS acc_journal_entry_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        account_code VARCHAR(64) NOT NULL,
        account_name VARCHAR(150) DEFAULT '',
        party_type VARCHAR(32) DEFAULT '',
        party_code VARCHAR(64) DEFAULT '',
        party_name VARCHAR(255) DEFAULT '',
        debit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        credit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        cost_center VARCHAR(100) DEFAULT '',
        description VARCHAR(255) DEFAULT '',
        INDEX idx_jvd_parent (parent_id),
        CONSTRAINT fk_jvd_parent FOREIGN KEY (parent_id)
            REFERENCES acc_journal_entry(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS acc_bank_account (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        bank_code VARCHAR(64) NOT NULL UNIQUE,
        bank_account_name VARCHAR(150) NOT NULL,
        gl_account_code VARCHAR(64) NOT NULL UNIQUE,
        account_category VARCHAR(24) NOT NULL DEFAULT 'Bank',
        bank_name VARCHAR(150) DEFAULT '',
        account_number VARCHAR(80) DEFAULT '',
        ifsc_swift VARCHAR(40) DEFAULT '',
        branch VARCHAR(120) DEFAULT '',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        is_default TINYINT(1) NOT NULL DEFAULT 0,
        opening_balance DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        last_reconciled_date DATE NULL,
        disabled TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_ba_cat (account_category)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS acc_bank_transaction (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        txn_type VARCHAR(32) NOT NULL,
        sub_type VARCHAR(48) NOT NULL DEFAULT 'Direct',
        bank_account_code VARCHAR(64) NOT NULL,
        gl_account_code VARCHAR(64) NOT NULL,
        counter_account_code VARCHAR(64) DEFAULT '',
        counter_bank_code VARCHAR(64) DEFAULT '',
        posting_date DATE NOT NULL,
        amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        payment_mode VARCHAR(64) NOT NULL DEFAULT 'Bank Transfer',
        reference_no VARCHAR(120) DEFAULT '',
        reference_date DATE NULL,
        party_type VARCHAR(32) DEFAULT '',
        party_code VARCHAR(64) DEFAULT '',
        party_name VARCHAR(255) DEFAULT '',
        source_voucher_type VARCHAR(64) DEFAULT '',
        source_voucher_no VARCHAR(64) DEFAULT '',
        is_reconciled TINYINT(1) NOT NULL DEFAULT 0,
        reconciled_date DATE NULL,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_bt_bank_date (bank_account_code, posting_date),
        INDEX idx_bt_type (txn_type),
        INDEX idx_bt_source (source_voucher_type, source_voucher_no),
        INDEX idx_bt_reconciled (is_reconciled)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

DEFAULT_BANK_ACCOUNTS = [
    ("CASH-MAIN", "Cash on Hand", "1010", "Cash", "Petty Cash", "", "", "Head Office", 0),
    ("BANK-MAIN", "Primary Bank Account", "1020", "Bank", "Primary Bank", "", "", "Main Branch", 1),
    ("BANK-HDFC", "HDFC Current Account", "1030", "Bank", "HDFC Bank", "", "", "Corporate Branch", 0),
]


def seed_default_bank_accounts(cursor) -> None:
    for code, name, gl_code, cat, bname, acc_no, ifsc, branch, is_def in DEFAULT_BANK_ACCOUNTS:
        cursor.execute(
            """
            INSERT IGNORE INTO acc_bank_account
                (bank_code, bank_account_name, gl_account_code, account_category,
                 bank_name, account_number, ifsc_swift, branch, is_default)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [code, name, gl_code, cat, bname, acc_no, ifsc, branch, is_def],
        )


def ensure_accounts_tables(force: bool = False) -> None:
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    with connection.cursor() as cursor:
        gl_engine.ensure_gl_tables(cursor, force=force)
        for ddl in _ACCOUNTS_DDL:
            cursor.execute(ddl)
        revision_engine.ensure_revision_columns(cursor, "acc_journal_entry")
        revision_engine.ensure_revision_columns(cursor, "acc_bank_transaction")
        seed_default_bank_accounts(cursor)
    _TABLES_READY_DBS.add(db_key)


# ============================================================================
# HELPERS
# ============================================================================
def _str(val, default: str = "", max_len: int | None = None) -> str:
    txt = default if val is None else str(val).strip()
    return txt[:max_len] if max_len else txt


def _dec(val, default: str = "0.00") -> Decimal:
    if val is None or str(val).strip() == "":
        return Decimal(default).quantize(_TWO_DP)
    try:
        return Decimal(str(val)).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric value: {val!r}") from exc


def _date(val, *, default_today: bool = False) -> str | None:
    raw = str(val or "").strip()
    if not raw:
        return date.today().isoformat() if default_today else None
    return raw[:10]


def _bool(val) -> int:
    return 1 if val is True or str(val).lower() in {"1", "true", "yes", "on"} else 0


def _status(val) -> str:
    s = _str(val, "Draft")
    return s if s in _VALID_STATUSES else "Draft"


def _rows_to_dicts(cursor) -> list[dict]:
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


def _next_doc_no(cursor, table_name: str, prefix_code: str) -> str:
    prefix = f"{prefix_code}-{date.today().year}-"
    cursor.execute(
        f"SELECT doc_no FROM {table_name} WHERE doc_no LIKE %s ORDER BY id DESC LIMIT 100",
        [f"{prefix}%"],
    )
    max_seq = 0
    for (existing,) in cursor.fetchall():
        base = revision_engine.get_base_doc_no(existing)
        if base.startswith(prefix):
            tail = base[len(prefix):]
            if tail.isdigit():
                max_seq = max(max_seq, int(tail))
    return f"{prefix}{max_seq + 1:04d}"


def _wrap(fn, ok_status=http_status.HTTP_200_OK):
    try:
        return Response(fn(), status=ok_status)
    except LookupError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_404_NOT_FOUND)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _normal_balance(root_type: str, dr: Decimal, cr: Decimal) -> Decimal:
    """Assets/Expenses are Debit-normal; Liabilities/Equity/Income are Credit-normal."""
    if root_type in ("Asset", "Expense"):
        return (dr - cr).quantize(_TWO_DP)
    return (cr - dr).quantize(_TWO_DP)


# ============================================================================
# JOURNAL ENTRY PRIVATE CRUD + REVISE
# ============================================================================
def _prepare_jv_lines(cursor, raw_lines: list[dict]) -> tuple[list[dict], Decimal, Decimal]:
    if not raw_lines:
        raise ValueError("Add at least 2 account lines for a Journal Entry.")
    cleaned = []
    tot_dr = _ZERO
    tot_cr = _ZERO
    for idx, r in enumerate(raw_lines, start=1):
        acc_code = _str(r.get("account_code") or r.get("accountCode"), "", 64)
        dr = _dec(r.get("debit", 0))
        cr = _dec(r.get("credit", 0))
        if not acc_code and dr == _ZERO and cr == _ZERO:
            continue
        if dr < _ZERO or cr < _ZERO:
            raise ValueError(f"Line {idx}: Debit/Credit cannot be negative.")
        if dr > _ZERO and cr > _ZERO:
            raise ValueError(f"Line {idx}: Enter either Debit or Credit, not both.")
        if dr == _ZERO and cr == _ZERO:
            continue
        code, name, _, _, _ = gl_engine._lookup_account(cursor, acc_code)
        tot_dr += dr
        tot_cr += cr
        cleaned.append({
            "idx": len(cleaned) + 1,
            "account_code": code,
            "account_name": name,
            "party_type": _str(r.get("party_type") or r.get("partyType"), "", 32),
            "party_code": _str(r.get("party_code") or r.get("partyCode"), "", 64),
            "party_name": _str(r.get("party_name") or r.get("partyName"), "", 255),
            "debit": dr,
            "credit": cr,
            "cost_center": _str(r.get("cost_center") or r.get("costCenter"), "", 100),
            "description": _str(r.get("description"), "", 255),
        })
    if len(cleaned) < 2:
        raise ValueError("A Journal Entry requires at least 2 non-zero lines.")
    return cleaned, tot_dr.quantize(_TWO_DP), tot_cr.quantize(_TWO_DP)


def _insert_jv_lines(cursor, parent_id: int, lines: list[dict]) -> None:
    for ln in lines:
        cursor.execute(
            """
            INSERT INTO acc_journal_entry_details (
                parent_id, idx, account_code, account_name,
                party_type, party_code, party_name, debit, credit, cost_center, description
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            [
                parent_id, ln["idx"], ln["account_code"], ln["account_name"],
                ln["party_type"], ln["party_code"], ln["party_name"],
                ln["debit"], ln["credit"], ln["cost_center"], ln["description"],
            ],
        )


def _post_jv_gl(cursor, doc_no: str, p_date: str, lines: list[dict], ref_no: str, remarks: str) -> None:
    gl_engine.post_gl_entries(
        cursor,
        voucher_type="Journal Entry",
        voucher_no=doc_no,
        module="Journal",
        posting_date=p_date,
        entries=[
            {
                "account_code": ln["account_code"],
                "debit": ln["debit"],
                "credit": ln["credit"],
                "party_type": ln["party_type"],
                "party_code": ln["party_code"],
                "party_name": ln["party_name"],
                "cost_center": ln["cost_center"],
                "remarks": ln["description"] or remarks,
            }
            for ln in lines
        ],
        reference_no=ref_no,
        remarks=remarks or f"Journal Entry {doc_no}",
    )


def _create_journal_entry(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_accounts_tables()
    doc_status = _status(payload.get("status"))
    p_date = _date(payload.get("posting_date"), default_today=True)
    entry_type = _str(payload.get("entry_type"), "Journal Entry", 48)
    ref_no = _str(payload.get("reference_no"), "", 120)
    ref_date = _date(payload.get("reference_date"))
    currency = _str(payload.get("currency"), "INR", 16)
    remarks = _str(payload.get("remarks"))

    with tenant_atomic():
        with connection.cursor() as cursor:
            lines, tot_dr, tot_cr = _prepare_jv_lines(cursor, payload.get("lines") or [])
            if doc_status == "Submitted" and tot_dr != tot_cr:
                raise ValueError(
                    f"Journal Entry is out of balance: Debit {tot_dr} != Credit {tot_cr}."
                )
            doc_no = forced_doc_no or _next_doc_no(cursor, "acc_journal_entry", "ACC-JV")
            base_no = revision_engine.get_base_doc_no(doc_no)
            rev_no = revision_engine.get_revision_no(doc_no)
            cursor.execute(
                """
                INSERT INTO acc_journal_entry (
                    doc_no, base_doc_no, revision_no, entry_type, posting_date,
                    reference_no, reference_date, currency, total_debit, total_credit,
                    remarks, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [doc_no, base_no, rev_no, entry_type, p_date, ref_no, ref_date, currency, tot_dr, tot_cr, remarks, doc_status],
            )
            parent_id = cursor.lastrowid
            _insert_jv_lines(cursor, parent_id, lines)
            if doc_status == "Submitted":
                _post_jv_gl(cursor, doc_no, p_date, lines, ref_no, remarks)
    return {
        "doc_no": doc_no,
        "status": doc_status,
        "total_debit": str(tot_dr),
        "total_credit": str(tot_cr),
    }


def _update_journal_entry(doc_no: str, payload: dict) -> dict:
    ensure_accounts_tables()
    doc_status = _status(payload.get("status"))
    p_date = _date(payload.get("posting_date"), default_today=True)
    entry_type = _str(payload.get("entry_type"), "Journal Entry", 48)
    ref_no = _str(payload.get("reference_no"), "", 120)
    ref_date = _date(payload.get("reference_date"))
    currency = _str(payload.get("currency"), "INR", 16)
    remarks = _str(payload.get("remarks"))

    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, status FROM acc_journal_entry WHERE doc_no=%s FOR UPDATE", [doc_no])
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Journal Entry '{doc_no}' not found.")
            if row[1] != "Draft":
                raise ValueError("Only Draft Journal Entries can be updated. Use Revise for Submitted entries.")
            lines, tot_dr, tot_cr = _prepare_jv_lines(cursor, payload.get("lines") or [])
            if doc_status == "Submitted" and tot_dr != tot_cr:
                raise ValueError(
                    f"Journal Entry is out of balance: Debit {tot_dr} != Credit {tot_cr}."
                )
            cursor.execute(
                """
                UPDATE acc_journal_entry
                SET entry_type=%s, posting_date=%s, reference_no=%s, reference_date=%s,
                    currency=%s, total_debit=%s, total_credit=%s, remarks=%s, status=%s
                WHERE id=%s
                """,
                [entry_type, p_date, ref_no, ref_date, currency, tot_dr, tot_cr, remarks, doc_status, row[0]],
            )
            cursor.execute("DELETE FROM acc_journal_entry_details WHERE parent_id=%s", [row[0]])
            _insert_jv_lines(cursor, row[0], lines)
            if doc_status == "Submitted":
                _post_jv_gl(cursor, doc_no, p_date, lines, ref_no, remarks)
    return {
        "doc_no": doc_no,
        "status": doc_status,
        "total_debit": str(tot_dr),
        "total_credit": str(tot_cr),
    }


def _amend_journal_entry(old_doc_no: str, payload: dict) -> dict:
    ensure_accounts_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "Revised entry", 255)
    return revision_engine.revise_submitted_record(
        "acc_journal_entry",
        old_doc_no,
        payload,
        _create_journal_entry,
        reason=reason,
        on_cancel_hook=lambda cur, old: gl_engine.reverse_voucher_gl_entries(cur, "Journal Entry", old["doc_no"], reason),
    )


# ============================================================================
# BANK TRANSACTION PRIVATE CRUD + REVISE
# ============================================================================
def _resolve_bank_gl(cursor, bank_code: str) -> tuple[str, str, str]:
    """Return (bank_code, gl_account_code, bank_account_name)."""
    cursor.execute(
        "SELECT bank_code, gl_account_code, bank_account_name, disabled FROM acc_bank_account WHERE bank_code=%s LIMIT 1",
        [bank_code],
    )
    row = cursor.fetchone()
    if not row:
        raise ValueError(f"Bank Account '{bank_code}' not found.")
    if int(row[3] or 0) == 1:
        raise ValueError(f"Bank Account '{bank_code}' is disabled.")
    return row[0], row[1], row[2]


def _post_bank_txn_gl(cursor, doc_no: str, txn: dict) -> None:
    cfg = gl_engine.get_settings(cursor)
    amt = txn["amount"]
    bank_gl = txn["gl_account_code"]
    sub_type = txn["sub_type"]
    counter_gl = txn["counter_account_code"]

    if sub_type == "Bank Charge" and not counter_gl:
        counter_gl = cfg["default_bank_charge_account"]
    elif not counter_gl and txn["counter_bank_code"]:
        _, counter_gl, _ = _resolve_bank_gl(cursor, txn["counter_bank_code"])

    if not counter_gl:
        raise ValueError("Select a Counter GL Account (or Target Bank Account for Transfers).")
    if counter_gl == bank_gl:
        raise ValueError("Counter account cannot be the same as the Bank account.")

    if txn["txn_type"] == "Bank Deposit":
        entries = [
            {"account_code": bank_gl, "debit": amt},
            {
                "account_code": counter_gl, "credit": amt,
                "party_type": txn["party_type"], "party_code": txn["party_code"], "party_name": txn["party_name"],
            },
        ]
    else:
        entries = [
            {
                "account_code": counter_gl, "debit": amt,
                "party_type": txn["party_type"], "party_code": txn["party_code"], "party_name": txn["party_name"],
            },
            {"account_code": bank_gl, "credit": amt},
        ]

    gl_engine.post_gl_entries(
        cursor,
        voucher_type=txn["txn_type"],
        voucher_no=doc_no,
        module="Banking",
        posting_date=txn["posting_date"],
        entries=entries,
        reference_no=txn["reference_no"],
        remarks=txn["remarks"] or f"{txn['txn_type']} ({sub_type}) {doc_no}",
    )


def _create_bank_transaction(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_accounts_tables()
    txn_type = _str(payload.get("txn_type"), "Bank Deposit", 32)
    if txn_type not in _VALID_BANK_TXN_TYPES:
        raise ValueError("Transaction type must be 'Bank Deposit' or 'Bank Credit'.")
    sub_type = _str(payload.get("sub_type"), "Direct", 48)
    bank_code = _str(payload.get("bank_account_code"), "", 64)
    if not bank_code:
        raise ValueError("Bank / Cash Account is required.")
    amount = _dec(payload.get("amount", 0))
    if amount <= _ZERO:
        raise ValueError("Amount must be greater than 0.")
    doc_status = _status(payload.get("status"))
    p_date = _date(payload.get("posting_date"), default_today=True)
    ref_no = _str(payload.get("reference_no"), "", 120)
    ref_date = _date(payload.get("reference_date"))
    counter_bank_code = _str(payload.get("counter_bank_code"), "", 64)
    counter_acc = _str(payload.get("counter_account_code"), "", 64)
    party_type = _str(payload.get("party_type"), "", 32)
    party_code = _str(payload.get("party_code"), "", 64)
    party_name = _str(payload.get("party_name"), "", 255)
    currency = _str(payload.get("currency"), "INR", 16)
    payment_mode = _str(payload.get("payment_mode"), "Bank Transfer", 64)
    remarks = _str(payload.get("remarks"))

    with tenant_atomic():
        with connection.cursor() as cursor:
            resolved_code, gl_acc, _ = _resolve_bank_gl(cursor, bank_code)
            if counter_bank_code and not counter_acc:
                _, counter_acc, _ = _resolve_bank_gl(cursor, counter_bank_code)
            if sub_type == "Bank Charge" and not counter_acc:
                counter_acc = gl_engine.get_settings(cursor)["default_bank_charge_account"]
            if not counter_acc:
                raise ValueError("Counter Account is required.")
            if counter_acc == gl_acc:
                raise ValueError("Counter Account cannot be the same as the Bank Account.")
            gl_engine._lookup_account(cursor, counter_acc)

            doc_no = forced_doc_no or _next_doc_no(cursor, "acc_bank_transaction", "ACC-BNK")
            base_no = revision_engine.get_base_doc_no(doc_no)
            rev_no = revision_engine.get_revision_no(doc_no)
            cursor.execute(
                """
                INSERT INTO acc_bank_transaction (
                    doc_no, base_doc_no, revision_no, txn_type, sub_type,
                    bank_account_code, gl_account_code, counter_account_code, counter_bank_code,
                    posting_date, amount, currency, payment_mode, reference_no, reference_date,
                    party_type, party_code, party_name, source_voucher_type, source_voucher_no,
                    is_reconciled, reconciled_date, remarks, status
                ) VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, '', '',
                    0, NULL, %s, %s
                )
                """,
                [
                    doc_no, base_no, rev_no, txn_type, sub_type,
                    resolved_code, gl_acc, counter_acc, counter_bank_code,
                    p_date, amount, currency, payment_mode, ref_no, ref_date,
                    party_type, party_code, party_name, remarks, doc_status,
                ],
            )
            if doc_status == "Submitted":
                _post_bank_txn_gl(cursor, doc_no, {
                    "txn_type": txn_type, "sub_type": sub_type, "gl_account_code": gl_acc,
                    "counter_account_code": counter_acc, "counter_bank_code": counter_bank_code,
                    "posting_date": p_date, "amount": amount, "reference_no": ref_no,
                    "party_type": party_type, "party_code": party_code, "party_name": party_name,
                    "remarks": remarks,
                })
    return {"doc_no": doc_no, "txn_type": txn_type, "amount": str(amount), "status": doc_status}


def _update_bank_transaction(doc_no: str, payload: dict) -> dict:
    ensure_accounts_tables()
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, status, source_voucher_no FROM acc_bank_transaction WHERE doc_no=%s FOR UPDATE",
                [doc_no],
            )
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Bank Transaction '{doc_no}' not found.")
            if row[2]:
                raise ValueError("This entry is auto-synced from a payment voucher. Edit/Revise the source voucher instead.")
            if row[1] != "Draft":
                raise ValueError("Only Draft bank transactions can be updated. Use Revise for Submitted entries.")

            txn_type = _str(payload.get("txn_type"), "Bank Deposit", 32)
            sub_type = _str(payload.get("sub_type"), "Direct", 48)
            bank_code = _str(payload.get("bank_account_code"), "", 64)
            amount = _dec(payload.get("amount", 0))
            if amount <= _ZERO:
                raise ValueError("Amount must be greater than 0.")
            doc_status = _status(payload.get("status"))
            p_date = _date(payload.get("posting_date"), default_today=True)
            counter_bank_code = _str(payload.get("counter_bank_code"), "", 64)
            counter_acc = _str(payload.get("counter_account_code"), "", 64)
            resolved_code, gl_acc, _ = _resolve_bank_gl(cursor, bank_code)
            if counter_bank_code and not counter_acc:
                _, counter_acc, _ = _resolve_bank_gl(cursor, counter_bank_code)
            if not counter_acc:
                raise ValueError("Counter Account is required.")
            if counter_acc == gl_acc:
                raise ValueError("Counter Account cannot be the same as the Bank Account.")
            gl_engine._lookup_account(cursor, counter_acc)

            ref_no = _str(payload.get("reference_no"), "", 120)
            ref_date = _date(payload.get("reference_date"))
            party_type = _str(payload.get("party_type"), "", 32)
            party_code = _str(payload.get("party_code"), "", 64)
            party_name = _str(payload.get("party_name"), "", 255)
            currency = _str(payload.get("currency"), "INR", 16)
            payment_mode = _str(payload.get("payment_mode"), "Bank Transfer", 64)
            remarks = _str(payload.get("remarks"))

            cursor.execute(
                """
                UPDATE acc_bank_transaction
                SET txn_type=%s, sub_type=%s, bank_account_code=%s, gl_account_code=%s,
                    counter_account_code=%s, counter_bank_code=%s, posting_date=%s,
                    amount=%s, currency=%s, payment_mode=%s, reference_no=%s, reference_date=%s,
                    party_type=%s, party_code=%s, party_name=%s, remarks=%s, status=%s
                WHERE id=%s
                """,
                [
                    txn_type, sub_type, resolved_code, gl_acc, counter_acc, counter_bank_code,
                    p_date, amount, currency, payment_mode, ref_no, ref_date,
                    party_type, party_code, party_name, remarks, doc_status, row[0],
                ],
            )
            if doc_status == "Submitted":
                _post_bank_txn_gl(cursor, doc_no, {
                    "txn_type": txn_type, "sub_type": sub_type, "gl_account_code": gl_acc,
                    "counter_account_code": counter_acc, "counter_bank_code": counter_bank_code,
                    "posting_date": p_date, "amount": amount, "reference_no": ref_no,
                    "party_type": party_type, "party_code": party_code, "party_name": party_name,
                    "remarks": remarks,
                })
    return {"doc_no": doc_no, "txn_type": txn_type, "amount": str(amount), "status": doc_status}


def _amend_bank_transaction(old_doc_no: str, payload: dict) -> dict:
    ensure_accounts_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "Revised bank entry", 255)

    def _guard(cursor, old_row):
        if old_row.get("source_voucher_no"):
            raise ValueError("Cannot revise an auto-synced bank entry. Revise the linked payment voucher instead.")

    return revision_engine.revise_submitted_record(
        "acc_bank_transaction",
        old_doc_no,
        payload,
        _create_bank_transaction,
        reason=reason,
        pre_cancel_hook=_guard,
        on_cancel_hook=lambda cur, old: gl_engine.reverse_voucher_gl_entries(cur, old["txn_type"], old["doc_no"], reason),
    )


# ============================================================================
# IDEMPOTENT BACKFILL ENGINE (Pre-existing Submitted records -> GL & Bank)
# ============================================================================
def _voucher_has_gl(cursor, voucher_type: str, voucher_no: str) -> bool:
    cursor.execute(
        "SELECT 1 FROM acc_gl_entries WHERE voucher_type=%s AND voucher_no=%s LIMIT 1",
        [voucher_type, voucher_no],
    )
    return bool(cursor.fetchone())


def _table_exists(cursor, table_name: str) -> bool:
    cursor.execute(
        "SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME=%s LIMIT 1",
        [table_name],
    )
    return bool(cursor.fetchone())


def _run_backfill_gl(*, dry_run: bool = True) -> dict:
    ensure_accounts_tables()
    summary = {
        "dry_run": dry_run,
        "sales_deliveries": 0,
        "sales_invoices": 0,
        "sales_payments": 0,
        "sales_returns": 0,
        "purchase_receipts": 0,
        "purchase_invoices": 0,
        "purchase_payments": 0,
        "purchase_returns": 0,
        "inventory_adjustments": 0,
        "inventory_disposals": 0,
        "mfg_material_issues": 0,
        "mfg_production_entries": 0,
        "salary_slips": 0,
        "salary_payments": 0,
        "errors": [],
    }
    with tenant_atomic():
        with connection.cursor() as cursor:
            # Sales Deliveries
            if _table_exists(cursor, "sales_delivery"):
                cursor.execute("SELECT doc_no, posting_date, customer_code, customer_name, remarks FROM sales_delivery WHERE status='Submitted'")
                for doc_no, p_date, c_code, c_name, rem in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Sales Delivery", doc_no):
                        continue
                    if dry_run:
                        summary["sales_deliveries"] += 1
                    else:
                        res = gl_engine.post_sales_delivery_gl(cursor, doc_no=doc_no, posting_date=p_date, customer_code=c_code, customer_name=c_name, remarks=rem or "")
                        if res.get("posted"):
                            summary["sales_deliveries"] += 1

            # Sales Invoices
            if _table_exists(cursor, "sales_invoice"):
                cursor.execute(
                    """
                    SELECT id, doc_no, posting_date, customer_code, customer_name, debit_to_account,
                           net_subtotal, tax_total, apply_discount_on, additional_discount_pct,
                           additional_discount_amt, rounding_adjustment, grand_total, update_stock, po_no, remarks
                    FROM sales_invoice WHERE status='Submitted'
                    """
                )
                for row in cursor.fetchall():
                    inv_id, doc_no = row[0], row[1]
                    if _voucher_has_gl(cursor, "Sales Invoice", doc_no):
                        continue
                    if dry_run:
                        summary["sales_invoices"] += 1
                        continue
                    cursor.execute("SELECT income_account, line_net FROM sales_invoice_details WHERE parent_id=%s", [inv_id])
                    lines = [{"income_account": a, "line_net": n} for a, n in cursor.fetchall()]
                    gl_engine.post_sales_invoice_gl(
                        cursor, doc_no=doc_no, posting_date=row[2], customer_code=row[3], customer_name=row[4],
                        debit_to_account=row[5], lines=lines, net_subtotal=row[6], tax_total=row[7],
                        apply_discount_on=row[8], additional_discount_pct=row[9], additional_discount_amt=row[10],
                        rounding_adjustment=row[11], grand_total=row[12], update_stock=bool(row[13]),
                        reference_no=row[14] or "", remarks=row[15] or "",
                    )
                    summary["sales_invoices"] += 1

            # Sales Payments
            if _table_exists(cursor, "sales_payment"):
                cursor.execute(
                    """
                    SELECT doc_no, posting_date, customer_code, customer_name, paid_from_account, paid_to_account,
                           amount_received, write_off_amount, currency, mode_of_payment, reference_no, reference_date, remarks
                    FROM sales_payment WHERE status='Submitted'
                    """
                )
                for row in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Sales Payment", row[0]):
                        continue
                    if dry_run:
                        summary["sales_payments"] += 1
                        continue
                    gl_engine.post_sales_payment_gl(
                        cursor, doc_no=row[0], posting_date=row[1], customer_code=row[2], customer_name=row[3],
                        paid_from_account=row[4], paid_to_account=row[5], amount_received=row[6], write_off_amount=row[7],
                        currency=row[8], mode_of_payment=row[9], reference_no=row[10] or "", reference_date=row[11], remarks=row[12] or "",
                    )
                    summary["sales_payments"] += 1

            # Sales Returns
            if _table_exists(cursor, "sales_return"):
                cursor.execute(
                    """
                    SELECT doc_no, posting_date, customer_code, customer_name, net_subtotal, tax_total,
                           grand_total, restock_inventory, return_against_no, remarks
                    FROM sales_return WHERE status='Submitted'
                    """
                )
                for row in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Sales Return", row[0]):
                        continue
                    if dry_run:
                        summary["sales_returns"] += 1
                        continue
                    gl_engine.post_sales_return_gl(
                        cursor, doc_no=row[0], posting_date=row[1], customer_code=row[2], customer_name=row[3],
                        net_subtotal=row[4], tax_total=row[5], grand_total=row[6], restock_inventory=bool(row[7]),
                        reference_no=row[8] or "", remarks=row[9] or "",
                    )
                    summary["sales_returns"] += 1

            # Purchase Receipts
            if _table_exists(cursor, "purchase_receipt"):
                cursor.execute("SELECT doc_no, posting_date, supplier_code, supplier_name, remarks FROM purchase_receipt WHERE status='Submitted'")
                for doc_no, p_date, s_code, s_name, rem in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Purchase Receipt", doc_no):
                        continue
                    if dry_run:
                        summary["purchase_receipts"] += 1
                    else:
                        res = gl_engine.post_purchase_receipt_gl(cursor, doc_no=doc_no, posting_date=p_date, supplier_code=s_code, supplier_name=s_name, remarks=rem or "")
                        if res.get("posted"):
                            summary["purchase_receipts"] += 1

            # Purchase Invoices
            if _table_exists(cursor, "purchase_invoice"):
                cursor.execute(
                    """
                    SELECT id, doc_no, posting_date, supplier_code, supplier_name, credit_to_account,
                           net_subtotal, tax_total, apply_discount_on, additional_discount_pct,
                           additional_discount_amt, rounding_adjustment, grand_total, reference_receipt_no,
                           update_stock, bill_no, remarks
                    FROM purchase_invoice WHERE status='Submitted'
                    """
                )
                for row in cursor.fetchall():
                    inv_id, doc_no = row[0], row[1]
                    if _voucher_has_gl(cursor, "Purchase Invoice", doc_no):
                        continue
                    if dry_run:
                        summary["purchase_invoices"] += 1
                        continue
                    cursor.execute("SELECT expense_account, line_net FROM purchase_invoice_details WHERE parent_id=%s", [inv_id])
                    lines = [{"expense_account": a, "line_net": n} for a, n in cursor.fetchall()]
                    gl_engine.post_purchase_invoice_gl(
                        cursor, doc_no=doc_no, posting_date=row[2], supplier_code=row[3], supplier_name=row[4],
                        credit_to_account=row[5], lines=lines, net_subtotal=row[6], tax_total=row[7],
                        apply_discount_on=row[8], additional_discount_pct=row[9], additional_discount_amt=row[10],
                        rounding_adjustment=row[11], grand_total=row[12], reference_receipt_no=row[13] or "",
                        update_stock=bool(row[14]), reference_no=row[15] or "", remarks=row[16] or "",
                    )
                    summary["purchase_invoices"] += 1

            # Purchase Payments
            if _table_exists(cursor, "purchase_payment"):
                cursor.execute(
                    """
                    SELECT doc_no, posting_date, supplier_code, supplier_name, paid_from_account, paid_to_account,
                           amount_paid, write_off_amount, currency, mode_of_payment, reference_no, reference_date, remarks
                    FROM purchase_payment WHERE status='Submitted'
                    """
                )
                for row in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Purchase Payment", row[0]):
                        continue
                    if dry_run:
                        summary["purchase_payments"] += 1
                        continue
                    gl_engine.post_purchase_payment_gl(
                        cursor, doc_no=row[0], posting_date=row[1], supplier_code=row[2], supplier_name=row[3],
                        paid_from_account=row[4], paid_to_account=row[5], amount_paid=row[6], write_off_amount=row[7],
                        currency=row[8], mode_of_payment=row[9], reference_no=row[10] or "", reference_date=row[11], remarks=row[12] or "",
                    )
                    summary["purchase_payments"] += 1

            # Purchase Returns
            if _table_exists(cursor, "purchase_return"):
                cursor.execute(
                    """
                    SELECT doc_no, posting_date, supplier_code, supplier_name, net_subtotal, tax_total,
                           grand_total, return_stock, return_against_no, remarks
                    FROM purchase_return WHERE status='Submitted'
                    """
                )
                for row in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Purchase Return", row[0]):
                        continue
                    if dry_run:
                        summary["purchase_returns"] += 1
                        continue
                    gl_engine.post_purchase_return_gl(
                        cursor, doc_no=row[0], posting_date=row[1], supplier_code=row[2], supplier_name=row[3],
                        net_subtotal=row[4], tax_total=row[5], grand_total=row[6], return_stock=bool(row[7]),
                        reference_no=row[8] or "", remarks=row[9] or "",
                    )
                    summary["purchase_returns"] += 1

            # Inventory Adjustments & Disposals
            if _table_exists(cursor, "inventory_adjustment"):
                cursor.execute("SELECT doc_no, posting_date, adjustment_account, remarks FROM inventory_adjustment WHERE status='Submitted'")
                for doc_no, p_date, acc, rem in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Inventory Adjustment", doc_no):
                        continue
                    if dry_run:
                        summary["inventory_adjustments"] += 1
                    else:
                        res = gl_engine.post_inventory_adjustment_gl(cursor, doc_no=doc_no, posting_date=p_date, adjustment_account=acc or "", remarks=rem or "")
                        if res.get("posted"):
                            summary["inventory_adjustments"] += 1

            if _table_exists(cursor, "inventory_disposal"):
                cursor.execute("SELECT doc_no, posting_date, write_off_account, remarks FROM inventory_disposal WHERE status='Submitted'")
                for doc_no, p_date, acc, rem in cursor.fetchall():
                    if _voucher_has_gl(cursor, "Inventory Disposal", doc_no):
                        continue
                    if dry_run:
                        summary["inventory_disposals"] += 1
                    else:
                        res = gl_engine.post_inventory_disposal_gl(cursor, doc_no=doc_no, posting_date=p_date, write_off_account=acc or "", remarks=rem or "")
                        if res.get("posted"):
                            summary["inventory_disposals"] += 1

            # Manufacturing
            if _table_exists(cursor, "mfg_material_issue"):
                cursor.execute("SELECT doc_no, posting_date, remarks FROM mfg_material_issue WHERE status='Submitted'")
                for doc_no, p_date, rem in cursor.fetchall():
                    if _voucher_has_gl(cursor, "WO Material Issue", doc_no):
                        continue
                    if dry_run:
                        summary["mfg_material_issues"] += 1
                    else:
                        res = gl_engine.post_mfg_material_issue_gl(cursor, doc_no=doc_no, posting_date=p_date, remarks=rem or "")
                        if res.get("posted"):
                            summary["mfg_material_issues"] += 1

            if _table_exists(cursor, "mfg_production_entry"):
                cursor.execute(
                    "SELECT doc_no, posting_date, auto_consume, material_cost, additional_cost, total_cost, remarks FROM mfg_production_entry WHERE status='Submitted'"
                )
                for doc_no, p_date, auto_c, mat, addl, tot, rem in cursor.fetchall():
                    if _voucher_has_gl(cursor, "WO Manufacture", doc_no):
                        continue
                    if dry_run:
                        summary["mfg_production_entries"] += 1
                    else:
                        res = gl_engine.post_mfg_production_entry_gl(
                            cursor, doc_no=doc_no, posting_date=p_date, auto_consume=bool(auto_c),
                            material_cost=mat, additional_cost=addl, total_cost=tot, remarks=rem or "",
                        )
                        if res.get("posted"):
                            summary["mfg_production_entries"] += 1

            # HRM Salary Slips & Paid payouts
            if _table_exists(cursor, "hrm_salary_slip"):
                cursor.execute(
                    """
                    SELECT doc_no, created_at, employee_code, employee_name, gross_earnings,
                           total_deductions, net_pay, status, payment_date, payment_mode, currency, remarks
                    FROM hrm_salary_slip WHERE status IN ('Submitted', 'Paid')
                    """
                )
                for row in cursor.fetchall():
                    doc_no, created_at = row[0], row[1]
                    p_date = created_at.date().isoformat() if hasattr(created_at, "date") else date.today().isoformat()
                    if not _voucher_has_gl(cursor, "Salary Slip", doc_no):
                        if dry_run:
                            summary["salary_slips"] += 1
                        else:
                            res = gl_engine.post_salary_slip_gl(
                                cursor, doc_no=doc_no, posting_date=p_date, employee_code=row[2], employee_name=row[3],
                                gross_earnings=row[4], total_deductions=row[5], net_pay=row[6], remarks=row[11] or "",
                            )
                            if res.get("posted"):
                                summary["salary_slips"] += 1
                    if row[7] == "Paid" and not _voucher_has_gl(cursor, "Salary Payment", doc_no):
                        if dry_run:
                            summary["salary_payments"] += 1
                        else:
                            res = gl_engine.post_salary_paid_gl(
                                cursor, doc_no=doc_no, payment_date=row[8] or p_date, employee_code=row[2], employee_name=row[3],
                                net_pay=row[6], payment_mode=row[9] or "Bank Transfer", currency=row[10] or "INR", remarks=row[11] or "",
                            )
                            if res.get("posted"):
                                summary["salary_payments"] += 1

    total = sum(v for k, v in summary.items() if isinstance(v, int))
    summary["total_documents"] = total
    return summary


# ============================================================================
# DRF API VIEWS
# ============================================================================
@api_view(["GET", "PUT"])
def settings_view(request):
    if request.method == "PUT":
        def _put():
            ensure_accounts_tables()
            data = request.data or {}
            acc_fields = [k for k in gl_engine.SETTINGS_DEFAULTS if k.startswith("default_") and k.endswith("_account")]
            updates = {}
            with tenant_atomic():
                with connection.cursor() as cursor:
                    for key in acc_fields:
                        if key in data:
                            code, _, _, _, _ = gl_engine._lookup_account(cursor, data[key])
                            updates[key] = code
                    for flag in ("enable_perpetual_inventory", "auto_post_payroll_gl", "auto_sync_bank_transactions"):
                        if flag in data:
                            updates[flag] = _bool(data[flag])
                    if "default_currency" in data:
                        updates["default_currency"] = _str(data["default_currency"], "INR", 16)
                    if "fiscal_year_start_month" in data:
                        m = int(data["fiscal_year_start_month"] or 4)
                        if m < 1 or m > 12:
                            raise ValueError("Fiscal year start month must be between 1 and 12.")
                        updates["fiscal_year_start_month"] = m
                    if updates:
                        set_sql = ", ".join(f"{k}=%s" for k in updates.keys())
                        cursor.execute(f"UPDATE acc_settings SET {set_sql} WHERE id=1", list(updates.values()))
                    return gl_engine.get_settings(cursor)
        return _wrap(_put)

    def _get():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            return gl_engine.get_settings(cursor)
    return _wrap(_get)


@api_view(["GET", "POST"])
def fiscal_periods_view(request):
    if request.method == "POST":
        def _post():
            ensure_accounts_tables()
            d = request.data or {}
            name = _str(d.get("period_name"), "", 64)
            s_date = _date(d.get("start_date"))
            e_date = _date(d.get("end_date"))
            if not name or not s_date or not e_date:
                raise ValueError("Period Name, Start Date, and End Date are required.")
            if e_date < s_date:
                raise ValueError("End Date cannot be earlier than Start Date.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "INSERT INTO acc_fiscal_period (period_name, start_date, end_date, status, remarks) VALUES (%s, %s, %s, 'Open', %s)",
                        [name, s_date, e_date, _str(d.get("remarks"), "", 255)],
                    )
                    return {"id": cursor.lastrowid, "period_name": name, "status": "Open"}
        return _wrap(_post, http_status.HTTP_201_CREATED)

    def _list():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM acc_fiscal_period ORDER BY start_date DESC")
            return {"results": _rows_to_dicts(cursor)}
    return _wrap(_list)


@api_view(["POST"])
def fiscal_period_toggle_view(request, period_id: int):
    def _toggle():
        ensure_accounts_tables()
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT status FROM acc_fiscal_period WHERE id=%s FOR UPDATE", [period_id])
                row = cursor.fetchone()
                if not row:
                    raise LookupError("Fiscal period not found.")
                new_status = "Closed" if row[0] == "Open" else "Open"
                closed_at_sql = "CURRENT_TIMESTAMP" if new_status == "Closed" else "NULL"
                cursor.execute(f"UPDATE acc_fiscal_period SET status=%s, closed_at={closed_at_sql} WHERE id=%s", [new_status, period_id])
                return {"id": period_id, "status": new_status}
    return _wrap(_toggle)


@api_view(["GET", "POST"])
def coa_view(request):
    if request.method == "POST":
        def _post():
            ensure_accounts_tables()
            d = request.data or {}
            code = _str(d.get("account_code"), "", 64)
            name = _str(d.get("account_name"), "", 150)
            root_type = _str(d.get("root_type"), "Asset", 24)
            if not code or not name:
                raise ValueError("Account Code and Account Name are required.")
            if root_type not in _VALID_ROOT_TYPES:
                raise ValueError(f"Invalid root type: {root_type!r}")
            parent = _str(d.get("parent_code"), "", 64)
            acc_type = _str(d.get("account_type"), "", 48)
            is_group = _bool(d.get("is_group"))
            currency = _str(d.get("currency"), "INR", 16)
            desc = _str(d.get("description"), "", 255)
            with tenant_atomic():
                with connection.cursor() as cursor:
                    if parent:
                        cursor.execute("SELECT is_group FROM acc_account WHERE account_code=%s LIMIT 1", [parent])
                        prow = cursor.fetchone()
                        if not prow:
                            raise ValueError(f"Parent account '{parent}' not found.")
                        if int(prow[0] or 0) != 1:
                            raise ValueError(f"Parent account '{parent}' must be a Group account.")
                    cursor.execute(
                        """
                        INSERT INTO acc_account
                            (account_code, account_name, parent_code, root_type, account_type, is_group, currency, description)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        [code, name, parent, root_type, acc_type, is_group, currency, desc],
                    )
            return {"account_code": code, "account_name": name}
        return _wrap(_post, http_status.HTTP_201_CREATED)

    def _list():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM acc_account ORDER BY account_code ASC")
            accounts = _rows_to_dicts(cursor)
            cursor.execute(
                "SELECT account_code, COALESCE(SUM(debit),0), COALESCE(SUM(credit),0) FROM acc_gl_entries GROUP BY account_code"
            )
            bal_map = {code: (_dec(dr), _dec(cr)) for code, dr, cr in cursor.fetchall()}
            for a in accounts:
                dr, cr = bal_map.get(a["account_code"], (_ZERO, _ZERO))
                a["total_debit"] = str(dr)
                a["total_credit"] = str(cr)
                a["balance"] = str(_normal_balance(a["root_type"], dr, cr))
            return {"results": accounts}
    return _wrap(_list)


@api_view(["GET", "PUT"])
def coa_detail_view(request, account_code: str):
    if request.method == "PUT":
        def _put():
            ensure_accounts_tables()
            d = request.data or {}
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SELECT id, is_group FROM acc_account WHERE account_code=%s FOR UPDATE", [account_code])
                    row = cursor.fetchone()
                    if not row:
                        raise LookupError(f"Account '{account_code}' not found.")
                    new_group = _bool(d.get("is_group", row[1]))
                    if new_group == 1 and int(row[1]) == 0:
                        cursor.execute("SELECT 1 FROM acc_gl_entries WHERE account_code=%s LIMIT 1", [account_code])
                        if cursor.fetchone():
                            raise ValueError("Cannot convert an account with GL entries into a Group account.")
                    cursor.execute(
                        """
                        UPDATE acc_account
                        SET account_name=%s, parent_code=%s, account_type=%s, is_group=%s,
                            disabled=%s, description=%s
                        WHERE account_code=%s
                        """,
                        [
                            _str(d.get("account_name"), "", 150),
                            _str(d.get("parent_code"), "", 64),
                            _str(d.get("account_type"), "", 48),
                            new_group,
                            _bool(d.get("disabled")),
                            _str(d.get("description"), "", 255),
                            account_code,
                        ],
                    )
            return {"account_code": account_code, "updated": True}
        return _wrap(_put)

    def _get():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM acc_account WHERE account_code=%s LIMIT 1", [account_code])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Account '{account_code}' not found.")
            return rows[0]
    return _wrap(_get)


@api_view(["GET"])
def gl_entries_view(request):
    def _list():
        ensure_accounts_tables()
        p = request.query_params
        clauses, params = [], []
        if p.get("module") and p.get("module") != "All":
            clauses.append("module = %s"); params.append(p["module"])
        if p.get("voucher_type"):
            clauses.append("voucher_type = %s"); params.append(p["voucher_type"])
        if p.get("voucher_no"):
            clauses.append("voucher_no LIKE %s"); params.append(f"%{p['voucher_no']}%")
        if p.get("account_code"):
            clauses.append("account_code = %s"); params.append(p["account_code"])
        if p.get("party_type"):
            clauses.append("party_type = %s"); params.append(p["party_type"])
        if p.get("party_code"):
            clauses.append("party_code = %s"); params.append(p["party_code"])
        if str(p.get("include_reversals", "1")) == "0":
            clauses.append("is_reversal = 0")

        opening_bal = _ZERO
        from_date = p.get("from_date")
        to_date = p.get("to_date")
        with connection.cursor() as cursor:
            if from_date and p.get("account_code"):
                cursor.execute(
                    "SELECT COALESCE(SUM(debit),0), COALESCE(SUM(credit),0) FROM acc_gl_entries WHERE account_code=%s AND posting_date < %s",
                    [p["account_code"], from_date],
                )
                odr, ocr = cursor.fetchone()
                opening_bal = (_dec(odr) - _dec(ocr)).quantize(_TWO_DP)

            if from_date:
                clauses.append("posting_date >= %s"); params.append(from_date)
            if to_date:
                clauses.append("posting_date <= %s"); params.append(to_date)

            where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
            import pagination
            limit, offset = pagination.parse_pagination(p, allow_all=True)
            cursor.execute(f"SELECT COUNT(*), COALESCE(SUM(debit),0), COALESCE(SUM(credit),0) FROM acc_gl_entries {where_sql}", params)
            cnt_row = cursor.fetchone() or (0, 0, 0)
            total_rows = int(cnt_row[0] or 0)
            tot_dr = _dec(cnt_row[1])
            tot_cr = _dec(cnt_row[2])

            order_dir = "ASC" if p.get("account_code") else "DESC"
            cursor.execute(
                f"""
                SELECT id, posting_date, account_code, account_name, debit, credit,
                       voucher_type, voucher_no, module, against_account,
                       party_type, party_code, party_name, reference_no,
                       is_reversal, remarks, created_at
                FROM acc_gl_entries
                {where_sql}
                ORDER BY posting_date {order_dir}, id {order_dir}
                LIMIT %s OFFSET %s
                """,
                params + [limit, offset],
            )
            rows = _rows_to_dicts(cursor)
            running = opening_bal
            for r in rows:
                dr = _dec(r["debit"])
                cr = _dec(r["credit"])
                running = (running + dr - cr).quantize(_TWO_DP)
                r["running_balance"] = str(running)
            env = pagination.paginated_envelope(rows, total_rows, limit, offset)
            env.update({
                "opening_balance": str(opening_bal),
                "total_debit": str(tot_dr.quantize(_TWO_DP)),
                "total_credit": str(tot_cr.quantize(_TWO_DP)),
                "closing_balance": str((opening_bal + tot_dr - tot_cr).quantize(_TWO_DP)),
                "balanced": tot_dr == tot_cr or bool(p.get("account_code") or p.get("party_code")),
            })
            return env
    return _wrap(_list)


@api_view(["POST"])
def backfill_gl_view(request):
    dry_run = _bool((request.data or {}).get("dry_run", True))
    return _wrap(lambda: _run_backfill_gl(dry_run=dry_run))


@api_view(["GET", "POST"])
def journal_entries_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_journal_entry(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_accounts_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        st = pagination.clean_status(p)
        if st:
            clauses.append("status = %s"); args.append(st)
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(doc_no LIKE %s OR reference_no LIKE %s OR entry_type LIKE %s)")
            args.extend([like, like, like])
        where_sql = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM acc_journal_entry {where_sql}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(f"SELECT * FROM acc_journal_entry {where_sql} ORDER BY id DESC LIMIT %s OFFSET %s", args + [limit, offset])
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)


@api_view(["GET", "PUT"])
def journal_entry_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_journal_entry(doc_no, request.data or {}))
    def _get():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM acc_journal_entry WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Journal Entry '{doc_no}' not found.")
            doc = rows[0]
            cursor.execute("SELECT * FROM acc_journal_entry_details WHERE parent_id=%s ORDER BY idx ASC", [doc["id"]])
            doc["lines"] = _rows_to_dicts(cursor)
        doc["revision_chain"] = revision_engine.fetch_revision_chain("acc_journal_entry", doc_no)
        return doc
    return _wrap(_get)


@api_view(["POST"])
def journal_entry_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_journal_entry(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def bank_accounts_view(request):
    if request.method == "POST":
        def _post():
            ensure_accounts_tables()
            d = request.data or {}
            bank_code = _str(d.get("bank_code"), "", 64).upper()
            name = _str(d.get("bank_account_name"), "", 150)
            gl_code = _str(d.get("gl_account_code"), "", 64)
            cat = _str(d.get("account_category"), "Bank", 24)
            if not bank_code or not name or not gl_code:
                raise ValueError("Bank Code, Name, and Linked GL Account are required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    gl_engine._lookup_account(cursor, gl_code)
                    is_def = _bool(d.get("is_default"))
                    if is_def:
                        cursor.execute("UPDATE acc_bank_account SET is_default=0")
                    cursor.execute(
                        """
                        INSERT INTO acc_bank_account (
                            bank_code, bank_account_name, gl_account_code, account_category,
                            bank_name, account_number, ifsc_swift, branch, currency,
                            is_default, opening_balance
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        [
                            bank_code, name, gl_code, cat,
                            _str(d.get("bank_name"), "", 150),
                            _str(d.get("account_number"), "", 80),
                            _str(d.get("ifsc_swift"), "", 40),
                            _str(d.get("branch"), "", 120),
                            _str(d.get("currency"), "INR", 16),
                            is_def,
                            _dec(d.get("opening_balance", 0)),
                        ],
                    )
            return {"bank_code": bank_code, "gl_account_code": gl_code}
        return _wrap(_post, http_status.HTTP_201_CREATED)

    def _list():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM acc_bank_account ORDER BY is_default DESC, bank_code ASC")
            accounts = _rows_to_dicts(cursor)
            # Live GL balance per bank GL account
            cursor.execute("SELECT account_code, COALESCE(SUM(debit - credit), 0) FROM acc_gl_entries GROUP BY account_code")
            gl_bal_map = {code: _dec(val) for code, val in cursor.fetchall()}
            # Reconciled / unreconciled stats
            cursor.execute(
                """
                SELECT bank_account_code,
                       COALESCE(SUM(CASE WHEN is_reconciled=1 AND status='Submitted' THEN (CASE WHEN txn_type='Bank Deposit' THEN amount ELSE -amount END) ELSE 0 END), 0),
                       SUM(CASE WHEN is_reconciled=0 AND status='Submitted' THEN 1 ELSE 0 END)
                FROM acc_bank_transaction
                GROUP BY bank_account_code
                """
            )
            rec_map = {code: (_dec(rbal), int(ucnt or 0)) for code, rbal, ucnt in cursor.fetchall()}
            for a in accounts:
                op = _dec(a.get("opening_balance", 0))
                gl_bal = gl_bal_map.get(a["gl_account_code"], _ZERO)
                rbal, ucnt = rec_map.get(a["bank_code"], (_ZERO, 0))
                a["book_balance"] = str((op + gl_bal).quantize(_TWO_DP))
                a["reconciled_balance"] = str((op + rbal).quantize(_TWO_DP))
                a["unreconciled_count"] = ucnt
            return {"results": accounts}
    return _wrap(_list)


@api_view(["GET", "PUT"])
def bank_account_detail_view(request, bank_code: str):
    if request.method == "PUT":
        def _put():
            ensure_accounts_tables()
            d = request.data or {}
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SELECT id FROM acc_bank_account WHERE bank_code=%s FOR UPDATE", [bank_code])
                    if not cursor.fetchone():
                        raise LookupError(f"Bank Account '{bank_code}' not found.")
                    is_def = _bool(d.get("is_default"))
                    if is_def:
                        cursor.execute("UPDATE acc_bank_account SET is_default=0")
                    cursor.execute(
                        """
                        UPDATE acc_bank_account
                        SET bank_account_name=%s, bank_name=%s, account_number=%s,
                            ifsc_swift=%s, branch=%s, currency=%s, is_default=%s,
                            opening_balance=%s, disabled=%s
                        WHERE bank_code=%s
                        """,
                        [
                            _str(d.get("bank_account_name"), "", 150),
                            _str(d.get("bank_name"), "", 150),
                            _str(d.get("account_number"), "", 80),
                            _str(d.get("ifsc_swift"), "", 40),
                            _str(d.get("branch"), "", 120),
                            _str(d.get("currency"), "INR", 16),
                            is_def,
                            _dec(d.get("opening_balance", 0)),
                            _bool(d.get("disabled")),
                            bank_code,
                        ],
                    )
            return {"bank_code": bank_code, "updated": True}
        return _wrap(_put)

    def _get():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM acc_bank_account WHERE bank_code=%s LIMIT 1", [bank_code])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Bank Account '{bank_code}' not found.")
            return rows[0]
    return _wrap(_get)


@api_view(["GET", "POST"])
def bank_transactions_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_bank_transaction(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        ensure_accounts_tables()
        p = request.query_params
        clauses, params = [], []
        if p.get("bank_account_code"):
            clauses.append("bank_account_code = %s"); params.append(p["bank_account_code"])
        if p.get("txn_type"):
            clauses.append("txn_type = %s"); params.append(p["txn_type"])
        if p.get("is_reconciled") in ("0", "1"):
            clauses.append("is_reconciled = %s"); params.append(int(p["is_reconciled"]))
        if p.get("from_date"):
            clauses.append("posting_date >= %s"); params.append(p["from_date"])
        if p.get("to_date"):
            clauses.append("posting_date <= %s"); params.append(p["to_date"])
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        import pagination
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM acc_bank_transaction {where_sql}", params)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(
                f"SELECT * FROM acc_bank_transaction {where_sql} ORDER BY posting_date DESC, id DESC LIMIT %s OFFSET %s",
                params + [limit, offset],
            )
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)


@api_view(["GET", "PUT"])
def bank_transaction_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_bank_transaction(doc_no, request.data or {}))
    def _get():
        ensure_accounts_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM acc_bank_transaction WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Bank Transaction '{doc_no}' not found.")
            doc = rows[0]
        doc["revision_chain"] = revision_engine.fetch_revision_chain("acc_bank_transaction", doc_no)
        return doc
    return _wrap(_get)


@api_view(["POST"])
def bank_transaction_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_bank_transaction(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["POST"])
def bank_transaction_reconcile_view(request, doc_no: str):
    def _rec():
        ensure_accounts_tables()
        d = request.data or {}
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT id, is_reconciled, bank_account_code, status FROM acc_bank_transaction WHERE doc_no=%s FOR UPDATE", [doc_no])
                row = cursor.fetchone()
                if not row:
                    raise LookupError(f"Bank Transaction '{doc_no}' not found.")
                if row[3] != "Submitted":
                    raise ValueError("Only Submitted bank transactions can be reconciled.")
                new_flag = 0 if int(row[1] or 0) == 1 else 1
                rec_date = _date(d.get("reconciled_date"), default_today=True) if new_flag else None
                cursor.execute(
                    "UPDATE acc_bank_transaction SET is_reconciled=%s, reconciled_date=%s WHERE id=%s",
                    [new_flag, rec_date, row[0]],
                )
                if new_flag and rec_date:
                    cursor.execute(
                        "UPDATE acc_bank_account SET last_reconciled_date=%s WHERE bank_code=%s",
                        [rec_date, row[2]],
                    )
        return {"doc_no": doc_no, "is_reconciled": bool(new_flag), "reconciled_date": rec_date}
    return _wrap(_rec)


# ============================================================================
# FINANCIAL REPORTS (Trial Balance, Profit & Loss, Balance Sheet)
# ============================================================================
@api_view(["GET"])
def trial_balance_view(request):
    def _tb():
        ensure_accounts_tables()
        from_date = request.query_params.get("from_date") or ""
        to_date = request.query_params.get("to_date") or ""
        clauses, params = [], []
        if from_date:
            clauses.append("posting_date >= %s"); params.append(from_date)
        if to_date:
            clauses.append("posting_date <= %s"); params.append(to_date)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

        with connection.cursor() as cursor:
            cursor.execute("SELECT account_code, account_name, root_type, is_group FROM acc_account ORDER BY account_code ASC")
            accs = cursor.fetchall()
            cursor.execute(
                f"SELECT account_code, COALESCE(SUM(debit),0), COALESCE(SUM(credit),0) FROM acc_gl_entries {where_sql} GROUP BY account_code",
                params,
            )
            totals = {code: (_dec(dr), _dec(cr)) for code, dr, cr in cursor.fetchall()}

            opening_map = {}
            if from_date:
                cursor.execute(
                    "SELECT account_code, COALESCE(SUM(debit),0), COALESCE(SUM(credit),0) FROM acc_gl_entries WHERE posting_date < %s GROUP BY account_code",
                    [from_date],
                )
                opening_map = {code: (_dec(dr), _dec(cr)) for code, dr, cr in cursor.fetchall()}

        rows = []
        sum_dr = _ZERO
        sum_cr = _ZERO
        sum_close_dr = _ZERO
        sum_close_cr = _ZERO
        for code, name, root_type, is_group in accs:
            if int(is_group or 0) == 1:
                continue
            odr, ocr = opening_map.get(code, (_ZERO, _ZERO))
            dr, cr = totals.get(code, (_ZERO, _ZERO))
            if odr == _ZERO and ocr == _ZERO and dr == _ZERO and cr == _ZERO:
                continue
            net_close = ((odr - ocr) + (dr - cr)).quantize(_TWO_DP)
            c_dr = net_close if net_close > _ZERO else _ZERO
            c_cr = abs(net_close) if net_close < _ZERO else _ZERO
            sum_dr += dr
            sum_cr += cr
            sum_close_dr += c_dr
            sum_close_cr += c_cr
            rows.append({
                "account_code": code,
                "account_name": name,
                "root_type": root_type,
                "opening_net": str((odr - ocr).quantize(_TWO_DP)),
                "period_debit": str(dr),
                "period_credit": str(cr),
                "closing_debit": str(c_dr),
                "closing_credit": str(c_cr),
            })
        return {
            "from_date": from_date,
            "to_date": to_date,
            "total_debit": str(sum_dr.quantize(_TWO_DP)),
            "total_credit": str(sum_cr.quantize(_TWO_DP)),
            "total_closing_debit": str(sum_close_dr.quantize(_TWO_DP)),
            "total_closing_credit": str(sum_close_cr.quantize(_TWO_DP)),
            "balanced": sum_close_dr == sum_close_cr,
            "rows": rows,
        }
    return _wrap(_tb)


@api_view(["GET"])
def profit_and_loss_view(request):
    def _pl():
        ensure_accounts_tables()
        from_date = request.query_params.get("from_date") or ""
        to_date = request.query_params.get("to_date") or ""
        clauses, params = [], []
        if from_date:
            clauses.append("g.posting_date >= %s"); params.append(from_date)
        if to_date:
            clauses.append("g.posting_date <= %s"); params.append(to_date)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT a.account_code, a.account_name, a.root_type, a.account_type,
                       COALESCE(SUM(g.debit),0), COALESCE(SUM(g.credit),0)
                FROM acc_account a
                JOIN acc_gl_entries g ON g.account_code = a.account_code
                {where_sql}
                GROUP BY a.account_code, a.account_name, a.root_type, a.account_type
                ORDER BY a.account_code ASC
                """,
                params,
            )
            fetched = cursor.fetchall()

        income_rows, expense_rows = [], []
        total_income = _ZERO
        total_expense = _ZERO
        for code, name, root_type, acc_type, dr, cr in fetched:
            if root_type == "Income":
                amt = (_dec(cr) - _dec(dr)).quantize(_TWO_DP)
                if amt == _ZERO:
                    continue
                total_income += amt
                income_rows.append({"account_code": code, "account_name": name, "account_type": acc_type, "amount": str(amt)})
            elif root_type == "Expense":
                amt = (_dec(dr) - _dec(cr)).quantize(_TWO_DP)
                if amt == _ZERO:
                    continue
                total_expense += amt
                expense_rows.append({"account_code": code, "account_name": name, "account_type": acc_type, "amount": str(amt)})

        net_profit = (total_income - total_expense).quantize(_TWO_DP)
        return {
            "from_date": from_date,
            "to_date": to_date,
            "income": income_rows,
            "expenses": expense_rows,
            "total_income": str(total_income.quantize(_TWO_DP)),
            "total_expense": str(total_expense.quantize(_TWO_DP)),
            "net_profit": str(net_profit),
        }
    return _wrap(_pl)


@api_view(["GET"])
def balance_sheet_view(request):
    def _bs():
        ensure_accounts_tables()
        as_of_date = request.query_params.get("as_of_date") or date.today().isoformat()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT a.account_code, a.account_name, a.root_type, a.account_type,
                       COALESCE(SUM(g.debit),0), COALESCE(SUM(g.credit),0)
                FROM acc_account a
                JOIN acc_gl_entries g ON g.account_code = a.account_code
                WHERE g.posting_date <= %s
                GROUP BY a.account_code, a.account_name, a.root_type, a.account_type
                ORDER BY a.account_code ASC
                """,
                [as_of_date],
            )
            fetched = cursor.fetchall()

        assets, liabilities, equity = [], [], []
        tot_assets = _ZERO
        tot_liab = _ZERO
        tot_equity = _ZERO
        pl_income = _ZERO
        pl_expense = _ZERO
        for code, name, root_type, acc_type, dr, cr in fetched:
            dr_d, cr_d = _dec(dr), _dec(cr)
            if root_type == "Asset":
                amt = (dr_d - cr_d).quantize(_TWO_DP)
                if amt == _ZERO:
                    continue
                tot_assets += amt
                assets.append({"account_code": code, "account_name": name, "account_type": acc_type, "amount": str(amt)})
            elif root_type == "Liability":
                amt = (cr_d - dr_d).quantize(_TWO_DP)
                if amt == _ZERO:
                    continue
                tot_liab += amt
                liabilities.append({"account_code": code, "account_name": name, "account_type": acc_type, "amount": str(amt)})
            elif root_type == "Equity":
                amt = (cr_d - dr_d).quantize(_TWO_DP)
                if amt == _ZERO:
                    continue
                tot_equity += amt
                equity.append({"account_code": code, "account_name": name, "account_type": acc_type, "amount": str(amt)})
            elif root_type == "Income":
                pl_income += (cr_d - dr_d)
            elif root_type == "Expense":
                pl_expense += (dr_d - cr_d)

        current_pl = (pl_income - pl_expense).quantize(_TWO_DP)
        total_liab_and_equity = (tot_liab + tot_equity + current_pl).quantize(_TWO_DP)
        return {
            "as_of_date": as_of_date,
            "assets": assets,
            "liabilities": liabilities,
            "equity": equity,
            "current_period_profit": str(current_pl),
            "total_assets": str(tot_assets.quantize(_TWO_DP)),
            "total_liabilities": str(tot_liab.quantize(_TWO_DP)),
            "total_equity": str((tot_equity + current_pl).quantize(_TWO_DP)),
            "total_liabilities_and_equity": str(total_liab_and_equity),
            "balanced": tot_assets.quantize(_TWO_DP) == total_liab_and_equity,
        }
    return _wrap(_bs)
