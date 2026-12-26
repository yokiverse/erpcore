"""
Single-file Purchase Backend Module (erp_core/backend/purchase.py)

Contains:
- Idempotent MySQL InnoDB DDL (`ensure_purchase_tables`) for 10 tables:
    1. purchase_order          / purchase_order_details     (qty_received)
    2. purchase_receipt        / purchase_receipt_details   (purchase_order_detail_id, qty_invoiced)
    3. purchase_invoice        / purchase_invoice_details   (purchase_receipt_detail_id, qty_returned)
    4. purchase_payment        / purchase_payment_details   (Pay / bill allocations)
    5. purchase_return         / purchase_return_details    (Debit Note, purchase_invoice_detail_id)
- Exact Decimal math & sequential document numbering
- 5 private create functions (`_create_purchase_*`) with `forced_doc_no` support
- 5 private draft-only update functions (`_update_purchase_*`)
- 5 private cancel-and-revise functions (`_amend_purchase_*`) via `revision_engine`
- Full atomic quantity tracking & reversals:
    * Order -> Receipt: over-receipt allowed (tracks `qty_received`)
    * Receipt -> Invoice: hard cap `qty_invoiced <= received_qty`
    * Invoice -> Return: hard cap `qty_returned <= qty`
- Thin DRF API views (GET list, GET detail, POST create, PUT draft update, POST amend)
"""

from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from tenant_db import connection, get_current_tenant_db, tenant_atomic
from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response
import revision_engine
import stock_moves
import gl_engine


# ============================================================================
# 1. SCHEMA DDL — 10 MySQL InnoDB TABLES (5 MASTER + 5 DETAILS)
# ============================================================================
_PURCHASE_TABLE_DDL = [
    """
    CREATE TABLE IF NOT EXISTS purchase_order (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        supplier_code VARCHAR(64) NOT NULL,
        supplier_name VARCHAR(255) NOT NULL,
        order_type VARCHAR(64) NOT NULL DEFAULT 'Purchase',
        transaction_date DATE NOT NULL,
        expected_delivery_date DATE NULL,
        supplier_ref_no VARCHAR(100) DEFAULT '',
        supplier_ref_date DATE NULL,
        warehouse VARCHAR(100) DEFAULT '',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        price_list VARCHAR(100) DEFAULT 'Standard Buying',
        contact_person VARCHAR(150) DEFAULT '',
        payment_terms VARCHAR(100) DEFAULT 'Net 30',
        billing_address TEXT,
        shipping_address TEXT,
        terms TEXT,
        remarks TEXT,
        apply_discount_on VARCHAR(32) NOT NULL DEFAULT 'Grand Total',
        additional_discount_pct DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        additional_discount_amt DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        net_subtotal DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        rounding_adjustment DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        grand_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_po_supplier (supplier_code),
        INDEX idx_po_date (transaction_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_order_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        schedule_date DATE NULL,
        qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_received DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        discount_pct DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        warehouse VARCHAR(100) DEFAULT '',
        line_net DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_tax DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_pod_parent (parent_id),
        CONSTRAINT fk_pod_parent FOREIGN KEY (parent_id)
            REFERENCES purchase_order(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_receipt (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        supplier_code VARCHAR(64) NOT NULL,
        supplier_name VARCHAR(255) NOT NULL,
        against_order_no VARCHAR(64) DEFAULT '',
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        target_warehouse VARCHAR(100) DEFAULT '',
        supplier_ref_no VARCHAR(100) DEFAULT '',
        carrier VARCHAR(150) DEFAULT '',
        tracking_no VARCHAR(150) DEFAULT '',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        contact_person VARCHAR(150) DEFAULT '',
        shipping_address TEXT,
        billing_address TEXT,
        remarks TEXT,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        net_subtotal DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        grand_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_pr_supplier (supplier_code),
        INDEX idx_pr_date (posting_date),
        INDEX idx_pr_order (against_order_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_receipt_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        purchase_order_detail_id BIGINT NULL,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        pending_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        received_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_invoiced DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        warehouse VARCHAR(100) DEFAULT '',
        line_net DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_tax DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_prd_parent (parent_id),
        CONSTRAINT fk_prd_parent FOREIGN KEY (parent_id)
            REFERENCES purchase_receipt(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_invoice (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        supplier_code VARCHAR(64) NOT NULL,
        supplier_name VARCHAR(255) NOT NULL,
        reference_order_no VARCHAR(64) DEFAULT '',
        reference_receipt_no VARCHAR(64) DEFAULT '',
        posting_date DATE NOT NULL,
        payment_terms VARCHAR(100) DEFAULT 'Net 30',
        due_date DATE NULL,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        credit_to_account VARCHAR(64) DEFAULT '2010',
        bill_no VARCHAR(100) DEFAULT '',
        bill_date DATE NULL,
        update_stock TINYINT(1) NOT NULL DEFAULT 0,
        tax_inclusive TINYINT(1) NOT NULL DEFAULT 0,
        target_warehouse VARCHAR(100) DEFAULT '',
        billing_address TEXT,
        shipping_address TEXT,
        terms TEXT,
        remarks TEXT,
        apply_discount_on VARCHAR(32) NOT NULL DEFAULT 'Grand Total',
        additional_discount_pct DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        additional_discount_amt DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        net_subtotal DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        rounding_adjustment DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        grand_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        outstanding_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_pi_supplier (supplier_code),
        INDEX idx_pi_date (posting_date),
        INDEX idx_pi_outstanding (outstanding_amount)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_invoice_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        purchase_receipt_detail_id BIGINT NULL,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_returned DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        discount_pct DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        expense_account VARCHAR(64) DEFAULT '5010',
        warehouse VARCHAR(100) DEFAULT '',
        line_net DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_tax DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_pid_parent (parent_id),
        CONSTRAINT fk_pid_parent FOREIGN KEY (parent_id)
            REFERENCES purchase_invoice(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_payment (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        supplier_code VARCHAR(64) NOT NULL,
        supplier_name VARCHAR(255) NOT NULL,
        payment_type VARCHAR(32) NOT NULL DEFAULT 'Pay',
        posting_date DATE NOT NULL,
        mode_of_payment VARCHAR(64) NOT NULL DEFAULT 'Bank Transfer',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        paid_from_account VARCHAR(64) DEFAULT '1020',
        paid_to_account VARCHAR(64) DEFAULT '2010',
        amount_paid DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        reference_no VARCHAR(120) DEFAULT '',
        reference_date DATE NULL,
        write_off_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_allocated DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        unallocated_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_pp_supplier (supplier_code),
        INDEX idx_pp_date (posting_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_payment_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        reference_type VARCHAR(64) NOT NULL DEFAULT 'Purchase Invoice',
        reference_doc_no VARCHAR(64) NOT NULL,
        due_date DATE NULL,
        total_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        outstanding_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        allocated_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_ppd_parent (parent_id),
        INDEX idx_ppd_ref (reference_doc_no),
        CONSTRAINT fk_ppd_parent FOREIGN KEY (parent_id)
            REFERENCES purchase_payment(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_return (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        supplier_code VARCHAR(64) NOT NULL,
        supplier_name VARCHAR(255) NOT NULL,
        return_against_no VARCHAR(64) NOT NULL,
        posting_date DATE NOT NULL,
        return_reason VARCHAR(120) DEFAULT 'Damaged Goods',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        return_stock TINYINT(1) NOT NULL DEFAULT 1,
        return_warehouse VARCHAR(100) DEFAULT '',
        remarks TEXT,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        net_subtotal DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        grand_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_prt_supplier (supplier_code),
        INDEX idx_prt_date (posting_date),
        INDEX idx_prt_against (return_against_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS purchase_return_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        purchase_invoice_detail_id BIGINT NULL,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        original_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        returnable_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        return_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        line_net DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_tax DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_prtd_parent (parent_id),
        CONSTRAINT fk_prtd_parent FOREIGN KEY (parent_id)
            REFERENCES purchase_return(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

_ALLOWED_TABLES = {
    "purchase_order": ("purchase_order_details", "PUR-ORD"),
    "purchase_receipt": ("purchase_receipt_details", "MAT-PREC"),
    "purchase_invoice": ("purchase_invoice_details", "ACC-PINV"),
    "purchase_payment": ("purchase_payment_details", "ACC-PPAY"),
    "purchase_return": ("purchase_return_details", "ACC-PRET"),
}

_VALID_STATUSES = {"Draft", "Submitted"}
_TWO_DP = Decimal("0.01")
_FOUR_DP = Decimal("0.0001")
_ONE = Decimal("1")
_HUNDRED = Decimal("100")
_TABLES_INITIALIZED_DBS = set()


# ============================================================================
# 2. PRIVATE HELPERS
# ============================================================================
def _ensure_column(cursor, table_name: str, col_name: str, col_def: str) -> None:
    cursor.execute(
        """
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s
        LIMIT 1
        """,
        [table_name, col_name],
    )
    if not cursor.fetchone():
        cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")


def ensure_purchase_tables(force: bool = False) -> None:
    """Create all 10 Purchase MySQL InnoDB tables and ensure revision/progress columns idempotently."""
    db_key = get_current_tenant_db()
    if db_key in _TABLES_INITIALIZED_DBS and not force:
        return
    with connection.cursor() as cursor:
        for ddl in _PURCHASE_TABLE_DDL:
            cursor.execute(ddl)
        for master_table in _ALLOWED_TABLES.keys():
            revision_engine.ensure_revision_columns(cursor, master_table)
        _ensure_column(cursor, "purchase_order_details", "qty_received", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
        _ensure_column(cursor, "purchase_receipt_details", "purchase_order_detail_id", "BIGINT NULL")
        _ensure_column(cursor, "purchase_receipt_details", "qty_invoiced", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
        _ensure_column(cursor, "purchase_invoice", "reference_receipt_no", "VARCHAR(64) DEFAULT ''")
        _ensure_column(cursor, "purchase_invoice_details", "purchase_receipt_detail_id", "BIGINT NULL")
        _ensure_column(cursor, "purchase_invoice_details", "qty_returned", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
        _ensure_column(cursor, "purchase_return_details", "purchase_invoice_detail_id", "BIGINT NULL")
    _TABLES_INITIALIZED_DBS.add(db_key)


def _to_decimal(value, default: str = "0.00", quant: Decimal = _TWO_DP) -> Decimal:
    if value is None or value == "":
        return Decimal(default).quantize(quant, rounding=ROUND_HALF_UP)
    try:
        return Decimal(str(value)).quantize(quant, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric value: {value!r}") from exc


def _to_nullable_int(value):
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (ValueError, TypeError):
        return None


def _clean_date(value, default_today: bool = False):
    if value is None or str(value).strip() == "":
        return date.today().isoformat() if default_today else None
    return str(value).strip()[:10]


def _clean_str(value, default: str = "", max_len: int | None = None) -> str:
    text = default if value is None else str(value).strip()
    return text[:max_len] if max_len else text


def _clean_status(value) -> str:
    s = _clean_str(value, "Draft")
    return s if s in _VALID_STATUSES else "Draft"


def _clean_bool(value) -> int:
    return 1 if str(value).lower() in {"1", "true", "yes", "on"} or value is True else 0


def _next_doc_no(cursor, table_name: str) -> str:
    _, prefix = _ALLOWED_TABLES[table_name]
    year = date.today().year
    like_pattern = f"{prefix}-{year}-%"
    cursor.execute(
        f"SELECT doc_no FROM {table_name} WHERE doc_no LIKE %s AND revision_no = 0 ORDER BY id DESC LIMIT 1 FOR UPDATE",
        [like_pattern],
    )
    row = cursor.fetchone()
    if not row:
        seq = 1
    else:
        try:
            seq = int(str(row[0]).split("-")[-1]) + 1
        except (ValueError, IndexError):
            seq = 1
    return f"{prefix}-{year}-{seq:04d}"


def _calculate_line(qty: Decimal, rate: Decimal, disc_pct: Decimal, tax_rate: Decimal, tax_inclusive: bool = False):
    if qty < 0:
        raise ValueError("Quantity cannot be negative.")
    if rate < 0:
        raise ValueError("Rate cannot be negative.")
    gross = (qty * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    line_disc = (gross * disc_pct / _HUNDRED).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    after_disc = gross - line_disc

    if tax_inclusive and tax_rate > 0:
        divisor = _ONE + (tax_rate / _HUNDRED)
        line_net = (after_disc / divisor).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        line_tax = (after_disc - line_net).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        line_amount = after_disc.quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    else:
        line_net = after_disc.quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        line_tax = (line_net * tax_rate / _HUNDRED).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        line_amount = (line_net + line_tax).quantize(_TWO_DP, rounding=ROUND_HALF_UP)

    return line_net, line_tax, line_amount


def _calculate_doc_totals(
    net_subtotal: Decimal,
    tax_total: Decimal,
    apply_discount_on: str = "Grand Total",
    addl_disc_pct: Decimal = Decimal("0.00"),
    addl_disc_amt: Decimal = Decimal("0.00"),
    do_round: bool = True,
):
    pre_round = net_subtotal + tax_total
    disc_base = net_subtotal if apply_discount_on == "Net Total" else pre_round
    if addl_disc_amt > 0:
        effective_disc = addl_disc_amt
    elif addl_disc_pct > 0:
        effective_disc = (disc_base * addl_disc_pct / _HUNDRED).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    else:
        effective_disc = Decimal("0.00")

    raw_total = max(Decimal("0.00"), pre_round - effective_disc)
    if do_round:
        grand_total = raw_total.quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(_TWO_DP)
        rounding_adj = (grand_total - raw_total).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    else:
        grand_total = raw_total.quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        rounding_adj = Decimal("0.00")
    return grand_total, rounding_adj


def _rows_to_dicts(cursor) -> list[dict]:
    cols = [col[0] for col in cursor.description]
    result = []
    for row in cursor.fetchall():
        item = {}
        for k, v in zip(cols, row):
            if isinstance(v, Decimal):
                item[k] = str(v)
            elif hasattr(v, "isoformat"):
                item[k] = v.isoformat()
            else:
                item[k] = v
        result.append(item)
    return result


def _validate_supplier(payload: dict) -> tuple[str, str]:
    supplier_code = _clean_str(payload.get("supplier_code") or payload.get("supplier"))
    supplier_name = _clean_str(payload.get("supplier_name") or supplier_code)
    if not supplier_code:
        raise ValueError("Supplier Name is required.")
    return supplier_code, supplier_name


def _lock_draft_parent(cursor, table_name: str, doc_no: str) -> int:
    cursor.execute(f"SELECT id, status FROM {table_name} WHERE doc_no = %s FOR UPDATE", [doc_no])
    row = cursor.fetchone()
    if not row:
        raise LookupError(f"Document '{doc_no}' not found.")
    parent_id, current_status = row[0], row[1]
    if current_status != "Draft":
        raise ValueError(
            f"'{doc_no}' is {current_status} and cannot be edited. Only Draft documents can be modified."
        )
    return parent_id


# ============================================================================
# 3. ATOMIC QUANTITY PIPELINE HELPERS
# ============================================================================
def _apply_receipt_to_purchase_order(cursor, against_order_no: str, lines: list[dict], sign: int = 1) -> None:
    """Over-receipt allowed (e.g., order 10, receive 20 -> qty_received = 20)."""
    if not against_order_no or not lines:
        return
    cursor.execute("SELECT id FROM purchase_order WHERE doc_no = %s LIMIT 1", [against_order_no])
    order_row = cursor.fetchone()
    order_id = order_row[0] if order_row else None

    for line in lines:
        delta = _to_decimal(line.get("received_qty"), "0", _FOUR_DP) * Decimal(sign)
        if delta == 0:
            continue
        detail_id = _to_nullable_int(line.get("purchase_order_detail_id"))
        if detail_id:
            cursor.execute(
                "UPDATE purchase_order_details SET qty_received = GREATEST(0, qty_received + %s) WHERE id = %s",
                [delta, detail_id],
            )
            if cursor.rowcount:
                continue
        if order_id and line.get("item_code"):
            cursor.execute(
                "SELECT id FROM purchase_order_details WHERE parent_id = %s AND item_code = %s ORDER BY idx ASC LIMIT 1 FOR UPDATE",
                [order_id, line["item_code"]],
            )
            match = cursor.fetchone()
            if match:
                cursor.execute(
                    "UPDATE purchase_order_details SET qty_received = GREATEST(0, qty_received + %s) WHERE id = %s",
                    [delta, match[0]],
                )


def _reverse_receipt_from_purchase_order(cursor, old_row: dict) -> None:
    against_order_no = _clean_str(old_row.get("against_order_no"))
    if not against_order_no:
        return
    cursor.execute(
        "SELECT purchase_order_detail_id, item_code, received_qty FROM purchase_receipt_details WHERE parent_id = %s",
        [old_row["id"]],
    )
    lines = [
        {"purchase_order_detail_id": r[0], "item_code": r[1], "received_qty": r[2]}
        for r in cursor.fetchall()
    ]
    _apply_receipt_to_purchase_order(cursor, against_order_no, lines, sign=-1)


def _apply_invoice_to_purchase_receipt(cursor, reference_receipt_no: str, lines: list[dict], sign: int = 1) -> None:
    """Hard cap: qty_invoiced + qty <= received_qty."""
    if not reference_receipt_no or not lines:
        return
    cursor.execute("SELECT id FROM purchase_receipt WHERE doc_no = %s LIMIT 1", [reference_receipt_no])
    pr_row = cursor.fetchone()
    pr_id = pr_row[0] if pr_row else None

    for line in lines:
        qty = _to_decimal(line.get("qty"), "0", _FOUR_DP)
        if qty == 0:
            continue
        detail_id = _to_nullable_int(line.get("purchase_receipt_detail_id"))
        target = None
        if detail_id:
            cursor.execute(
                "SELECT id, item_code, received_qty, qty_invoiced FROM purchase_receipt_details WHERE id = %s FOR UPDATE",
                [detail_id],
            )
            target = cursor.fetchone()
        if not target and pr_id and line.get("item_code"):
            cursor.execute(
                """
                SELECT id, item_code, received_qty, qty_invoiced
                FROM purchase_receipt_details
                WHERE parent_id = %s AND item_code = %s
                ORDER BY idx ASC LIMIT 1 FOR UPDATE
                """,
                [pr_id, line["item_code"]],
            )
            target = cursor.fetchone()
        if not target:
            continue

        t_id, t_item, t_received, t_invoiced = target
        received = Decimal(str(t_received or 0)).quantize(_FOUR_DP)
        invoiced = Decimal(str(t_invoiced or 0)).quantize(_FOUR_DP)
        if sign > 0 and (invoiced + qty) > received:
            remaining = max(Decimal("0.0000"), received - invoiced)
            raise ValueError(
                f"Cannot invoice {qty} of '{t_item}' against receipt '{reference_receipt_no}'. "
                f"Remaining to invoice: {remaining} (Received: {received}, Already Invoiced: {invoiced})."
            )
        new_invoiced = max(Decimal("0.0000"), (invoiced + (qty * Decimal(sign))).quantize(_FOUR_DP))
        cursor.execute("UPDATE purchase_receipt_details SET qty_invoiced = %s WHERE id = %s", [new_invoiced, t_id])


def _reverse_invoice_from_purchase_receipt(cursor, old_row: dict) -> None:
    ref_pr = _clean_str(old_row.get("reference_receipt_no"))
    if not ref_pr:
        return
    cursor.execute(
        "SELECT purchase_receipt_detail_id, item_code, qty FROM purchase_invoice_details WHERE parent_id = %s",
        [old_row["id"]],
    )
    lines = [
        {"purchase_receipt_detail_id": r[0], "item_code": r[1], "qty": r[2]}
        for r in cursor.fetchall()
    ]
    _apply_invoice_to_purchase_receipt(cursor, ref_pr, lines, sign=-1)


def _apply_return_to_purchase_invoice(cursor, return_against_no: str, lines: list[dict], sign: int = 1) -> None:
    """Hard cap: qty_returned + abs(return_qty) <= qty."""
    if not return_against_no or not lines:
        return
    cursor.execute("SELECT id FROM purchase_invoice WHERE doc_no = %s LIMIT 1", [return_against_no])
    inv_row = cursor.fetchone()
    inv_id = inv_row[0] if inv_row else None

    for line in lines:
        qty = abs(_to_decimal(line.get("return_qty"), "0", _FOUR_DP))
        if qty == 0:
            continue
        detail_id = _to_nullable_int(line.get("purchase_invoice_detail_id"))
        target = None
        if detail_id:
            cursor.execute(
                "SELECT id, item_code, qty, qty_returned FROM purchase_invoice_details WHERE id = %s FOR UPDATE",
                [detail_id],
            )
            target = cursor.fetchone()
        if not target and inv_id and line.get("item_code"):
            cursor.execute(
                """
                SELECT id, item_code, qty, qty_returned
                FROM purchase_invoice_details
                WHERE parent_id = %s AND item_code = %s
                ORDER BY idx ASC LIMIT 1 FOR UPDATE
                """,
                [inv_id, line["item_code"]],
            )
            target = cursor.fetchone()
        if not target:
            continue

        t_id, t_item, t_invoiced, t_returned = target
        invoiced = Decimal(str(t_invoiced or 0)).quantize(_FOUR_DP)
        returned = Decimal(str(t_returned or 0)).quantize(_FOUR_DP)
        if sign > 0 and (returned + qty) > invoiced:
            remaining = max(Decimal("0.0000"), invoiced - returned)
            raise ValueError(
                f"Cannot return {qty} of '{t_item}' against bill '{return_against_no}'. "
                f"Remaining returnable: {remaining} (Invoiced: {invoiced}, Already Returned: {returned})."
            )
        new_returned = max(Decimal("0.0000"), (returned + (qty * Decimal(sign))).quantize(_FOUR_DP))
        cursor.execute("UPDATE purchase_invoice_details SET qty_returned = %s WHERE id = %s", [new_returned, t_id])


def _reverse_return_from_purchase_invoice(cursor, old_row: dict) -> None:
    ref_inv = _clean_str(old_row.get("return_against_no"))
    if not ref_inv:
        return
    cursor.execute(
        "SELECT purchase_invoice_detail_id, item_code, return_qty FROM purchase_return_details WHERE parent_id = %s",
        [old_row["id"]],
    )
    lines = [
        {"purchase_invoice_detail_id": r[0], "item_code": r[1], "return_qty": r[2]}
        for r in cursor.fetchall()
    ]
    _apply_return_to_purchase_invoice(cursor, ref_inv, lines, sign=-1)


def _check_purchase_invoice_can_cancel(cursor, old_row: dict) -> None:
    cursor.execute(
        """
        SELECT DISTINCT p.doc_no
        FROM purchase_payment p
        INNER JOIN purchase_payment_details d ON d.parent_id = p.id
        WHERE d.reference_doc_no = %s
          AND p.status = 'Submitted'
          AND p.is_cancelled = 0
        """,
        [old_row["doc_no"]],
    )
    linked = [r[0] for r in cursor.fetchall()]
    if linked:
        joined = ", ".join(linked)
        raise ValueError(
            f"Cannot revise bill '{old_row['doc_no']}' while active payment(s) are allocated: {joined}. "
            "Revise or cancel those payment(s) first."
        )


def _restore_bill_balances_on_payment_cancel(cursor, old_row: dict) -> None:
    cursor.execute(
        "SELECT reference_doc_no, allocated_amount FROM purchase_payment_details WHERE parent_id = %s",
        [old_row["id"]],
    )
    for ref_doc_no, alloc_amt in cursor.fetchall():
        alloc = Decimal(str(alloc_amt or 0)).quantize(_TWO_DP)
        if alloc <= 0:
            continue
        cursor.execute(
            "SELECT id, grand_total, outstanding_amount FROM purchase_invoice WHERE doc_no = %s FOR UPDATE",
            [ref_doc_no],
        )
        inv = cursor.fetchone()
        if inv:
            grand_total = Decimal(str(inv[1])).quantize(_TWO_DP)
            current_out = Decimal(str(inv[2])).quantize(_TWO_DP)
            restored = min(grand_total, (current_out + alloc).quantize(_TWO_DP))
            cursor.execute("UPDATE purchase_invoice SET outstanding_amount = %s WHERE id = %s", [restored, inv[0]])


# ============================================================================
# 4. FIVE PRIVATE CREATE FUNCTIONS
# ============================================================================
def _create_purchase_order(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    valid_items = [it for it in (payload.get("items") or []) if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to create a Purchase Order.")

    apply_disc_on = _clean_str(payload.get("apply_discount_on"), "Grand Total")
    addl_disc_pct = _to_decimal(payload.get("additional_discount_pct"))
    addl_disc_amt = _to_decimal(payload.get("additional_discount_amt"))
    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(valid_items, start=1):
        qty = _to_decimal(it.get("qty"), "0", _FOUR_DP)
        if qty <= 0:
            raise ValueError(f"Row {idx}: Quantity must be greater than 0.")
        rate = _to_decimal(it.get("rate"))
        disc_pct = _to_decimal(it.get("discount_pct"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(qty, rate, disc_pct, tax_rate)
        total_qty += qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx, _clean_str(it.get("item_code"), "", 100), _clean_str(it.get("description")),
            _clean_date(it.get("schedule_date") or it.get("delivery_date")), qty,
            _clean_str(it.get("uom"), "Nos", 32), rate, disc_pct, tax_rate,
            _clean_str(it.get("warehouse"), _clean_str(payload.get("warehouse")), 100),
            line_net, line_tax, line_amount,
        ))

    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "purchase_order")
            cursor.execute(
                """
                INSERT INTO purchase_order (
                    doc_no, supplier_code, supplier_name, order_type,
                    transaction_date, expected_delivery_date, supplier_ref_no, supplier_ref_date,
                    warehouse, currency, price_list, contact_person, payment_terms,
                    billing_address, shipping_address, terms, remarks,
                    apply_discount_on, additional_discount_pct, additional_discount_amt,
                    total_qty, net_subtotal, tax_total, rounding_adjustment, grand_total, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, supplier_code, supplier_name, _clean_str(payload.get("order_type"), "Purchase", 64),
                    _clean_date(payload.get("transaction_date"), default_today=True),
                    _clean_date(payload.get("expected_delivery_date")),
                    _clean_str(payload.get("supplier_ref_no"), "", 100), _clean_date(payload.get("supplier_ref_date")),
                    _clean_str(payload.get("warehouse"), "", 100), currency,
                    _clean_str(payload.get("price_list"), "Standard Buying", 100),
                    _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100),
                    _clean_str(payload.get("billing_address")), _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")), _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj, grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO purchase_order_details (
                    parent_id, idx, item_code, description, schedule_date,
                    qty, uom, rate, discount_pct, tax_rate, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )

    return {
        "id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name,
        "date": _clean_date(payload.get("transaction_date"), default_today=True),
        "total_qty": str(total_qty), "grand_total": str(grand_total),
        "currency": currency, "status": doc_status, "details_count": len(prepared_lines),
    }


def _create_purchase_receipt(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    valid_items = [it for it in (payload.get("items") or []) if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one received item.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    against_order = _clean_str(payload.get("against_order_no"), "", 64)
    target_wh = _clean_str(payload.get("target_warehouse"), "", 100)

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(valid_items, start=1):
        received_qty = _to_decimal(it.get("received_qty", it.get("qty")), "0", _FOUR_DP)
        if received_qty <= 0:
            raise ValueError(f"Row {idx}: Received Qty must be greater than 0.")
        pending_qty = _to_decimal(it.get("pending_qty"), "0", _FOUR_DP)
        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(received_qty, rate, Decimal("0.00"), tax_rate)
        total_qty += received_qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx, _to_nullable_int(it.get("purchase_order_detail_id")),
            _clean_str(it.get("item_code"), "", 100), _clean_str(it.get("description")),
            pending_qty, received_qty, _clean_str(it.get("uom"), "Nos", 32),
            rate, tax_rate, _clean_str(it.get("warehouse"), target_wh, 100),
            line_net, line_tax, line_amount,
        ))

    grand_total, _ = _calculate_doc_totals(net_subtotal, tax_total, do_round=True)

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "purchase_receipt")
            cursor.execute(
                """
                INSERT INTO purchase_receipt (
                    doc_no, supplier_code, supplier_name, against_order_no,
                    posting_date, posting_time, target_warehouse, supplier_ref_no,
                    carrier, tracking_no, currency, contact_person,
                    shipping_address, billing_address, remarks,
                    total_qty, net_subtotal, tax_total, grand_total, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, supplier_code, supplier_name, against_order,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("posting_time"), "", 16), target_wh,
                    _clean_str(payload.get("supplier_ref_no"), "", 100),
                    _clean_str(payload.get("carrier"), "", 150), _clean_str(payload.get("tracking_no"), "", 150),
                    currency, _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("shipping_address")), _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("remarks")), total_qty, net_subtotal, tax_total, grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO purchase_receipt_details (
                    parent_id, idx, purchase_order_detail_id, item_code, description,
                    pending_qty, received_qty, uom, rate, tax_rate, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if against_order:
                    _apply_receipt_to_purchase_order(
                        cursor, against_order,
                        [{"purchase_order_detail_id": l[1], "item_code": l[2], "received_qty": l[5]} for l in prepared_lines],
                        sign=1,
                    )
                post_date = _clean_date(payload.get("posting_date"), default_today=True)
                post_time = _clean_str(payload.get("posting_time"), "", 16)
                for l in prepared_lines:
                    stock_moves.post_stock_move(
                        cursor,
                        voucher_type="Purchase Receipt",
                        voucher_no=doc_no,
                        posting_date=post_date,
                        posting_time=post_time,
                        item_code=l[2],
                        warehouse=l[9] or target_wh or "WH-MAIN",
                        qty_change=l[5],
                        rate=l[7],
                        remarks=f"Purchase Receipt from {supplier_name}",
                    )
                gl_engine.post_purchase_receipt_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=post_date,
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name,
        "against_order_no": against_order, "date": _clean_date(payload.get("posting_date"), default_today=True),
        "total_qty": str(total_qty), "grand_total": str(grand_total),
        "currency": currency, "status": doc_status, "details_count": len(prepared_lines),
    }


def _create_purchase_invoice(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    valid_items = [it for it in (payload.get("items") or []) if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to create a Purchase Invoice.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    update_stock = _clean_bool(payload.get("update_stock"))
    tax_inclusive = bool(_clean_bool(payload.get("tax_inclusive")))
    target_wh = _clean_str(payload.get("target_warehouse"), "", 100)
    reference_receipt_no = _clean_str(payload.get("reference_receipt_no"), "", 64)
    apply_disc_on = _clean_str(payload.get("apply_discount_on"), "Grand Total")
    addl_disc_pct = _to_decimal(payload.get("additional_discount_pct"))
    addl_disc_amt = _to_decimal(payload.get("additional_discount_amt"))

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(valid_items, start=1):
        qty = _to_decimal(it.get("qty"), "0", _FOUR_DP)
        if qty <= 0:
            raise ValueError(f"Row {idx}: Quantity must be greater than 0.")
        rate = _to_decimal(it.get("rate"))
        disc_pct = _to_decimal(it.get("discount_pct"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(qty, rate, disc_pct, tax_rate, tax_inclusive=tax_inclusive)
        total_qty += qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx, _to_nullable_int(it.get("purchase_receipt_detail_id")),
            _clean_str(it.get("item_code"), "", 100), _clean_str(it.get("description")),
            qty, _clean_str(it.get("uom"), "Nos", 32), rate, disc_pct, tax_rate,
            _clean_str(it.get("expense_account"), "5010", 64),
            _clean_str(it.get("warehouse"), target_wh, 100),
            line_net, line_tax, line_amount,
        ))

    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "purchase_invoice")
            cursor.execute(
                """
                INSERT INTO purchase_invoice (
                    doc_no, supplier_code, supplier_name, reference_order_no,
                    reference_receipt_no, posting_date, payment_terms, due_date,
                    currency, credit_to_account, bill_no, bill_date, update_stock,
                    tax_inclusive, target_warehouse, billing_address, shipping_address,
                    terms, remarks, apply_discount_on, additional_discount_pct,
                    additional_discount_amt, total_qty, net_subtotal, tax_total,
                    rounding_adjustment, grand_total, outstanding_amount, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, supplier_code, supplier_name,
                    _clean_str(payload.get("reference_order_no"), "", 64), reference_receipt_no,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100), _clean_date(payload.get("due_date")),
                    currency, _clean_str(payload.get("credit_to_account"), "2010", 64),
                    _clean_str(payload.get("bill_no"), "", 100), _clean_date(payload.get("bill_date")),
                    update_stock, 1 if tax_inclusive else 0, target_wh,
                    _clean_str(payload.get("billing_address")), _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")), _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj, grand_total, grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO purchase_invoice_details (
                    parent_id, idx, purchase_receipt_detail_id, item_code, description,
                    qty, uom, rate, discount_pct, tax_rate, expense_account, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if reference_receipt_no:
                    _apply_invoice_to_purchase_receipt(
                        cursor, reference_receipt_no,
                        [{"purchase_receipt_detail_id": l[1], "item_code": l[2], "qty": l[4]} for l in prepared_lines],
                        sign=1,
                    )
                if update_stock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    for l in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Purchase Invoice",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=l[2],
                            warehouse=l[10] or target_wh or "WH-MAIN",
                            qty_change=l[4],
                            rate=l[6],
                            remarks=f"Purchase Invoice (stock update) from {supplier_name}",
                        )
                gl_engine.post_purchase_invoice_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    credit_to_account=_clean_str(payload.get("credit_to_account"), "2010", 64),
                    lines=[{"expense_account": ln[9], "line_net": ln[11]} for ln in prepared_lines],
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    apply_discount_on=apply_disc_on,
                    additional_discount_pct=addl_disc_pct,
                    additional_discount_amt=addl_disc_amt,
                    rounding_adjustment=rounding_adj,
                    grand_total=grand_total,
                    reference_receipt_no=reference_receipt_no,
                    update_stock=bool(update_stock),
                    reference_no=_clean_str(payload.get("bill_no"), "", 100),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name,
        "date": _clean_date(payload.get("posting_date"), default_today=True),
        "total_qty": str(total_qty), "grand_total": str(grand_total),
        "outstanding_amount": str(grand_total), "currency": currency,
        "status": doc_status, "details_count": len(prepared_lines),
    }


def _create_purchase_payment(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    amount_paid = _to_decimal(payload.get("amount_paid"))
    if amount_paid <= 0:
        raise ValueError("Amount Paid must be greater than 0.")
    write_off_amount = _to_decimal(payload.get("write_off_amount"))
    if write_off_amount < 0:
        raise ValueError("Write-off amount cannot be negative.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    allocations = payload.get("allocations") or []
    prepared_lines = []
    total_allocated = Decimal("0.00")

    with tenant_atomic():
        with connection.cursor() as cursor:
            for idx, row in enumerate(allocations, start=1):
                ref_doc_no = _clean_str(row.get("reference_doc_no") or row.get("invoiceNo"), "", 64)
                alloc_amt = _to_decimal(row.get("allocated_amount", row.get("allocatedAmount")))
                if not ref_doc_no or alloc_amt <= 0:
                    continue
                total_amt = _to_decimal(row.get("total_amount", row.get("totalAmount")))
                outstanding_amt = _to_decimal(row.get("outstanding_amount", row.get("outstandingAmount")))
                due_date = _clean_date(row.get("due_date", row.get("dueDate")))

                cursor.execute(
                    "SELECT id, grand_total, outstanding_amount, due_date FROM purchase_invoice WHERE doc_no = %s FOR UPDATE",
                    [ref_doc_no],
                )
                live_inv = cursor.fetchone()
                if live_inv:
                    total_amt = Decimal(str(live_inv[1])).quantize(_TWO_DP)
                    outstanding_amt = Decimal(str(live_inv[2])).quantize(_TWO_DP)
                    due_date = live_inv[3].isoformat() if live_inv[3] else due_date
                    if alloc_amt > outstanding_amt:
                        raise ValueError(
                            f"Allocated amount ({alloc_amt}) exceeds live outstanding ({outstanding_amt}) for {ref_doc_no}."
                        )
                    if doc_status == "Submitted":
                        new_out = (outstanding_amt - alloc_amt).quantize(_TWO_DP)
                        cursor.execute("UPDATE purchase_invoice SET outstanding_amount = %s WHERE id = %s", [new_out, live_inv[0]])
                elif alloc_amt > outstanding_amt and outstanding_amt > 0:
                    raise ValueError(f"Allocated amount ({alloc_amt}) exceeds outstanding ({outstanding_amt}) for {ref_doc_no}.")

                total_allocated += alloc_amt
                prepared_lines.append((
                    idx, _clean_str(row.get("reference_type"), "Purchase Invoice", 64),
                    ref_doc_no, due_date, total_amt, outstanding_amt, alloc_amt,
                ))

            unallocated = (amount_paid - total_allocated - write_off_amount).quantize(_TWO_DP)
            if unallocated < 0:
                raise ValueError("Total allocated + write-off cannot exceed Amount Paid.")

            doc_no = forced_doc_no or _next_doc_no(cursor, "purchase_payment")
            cursor.execute(
                """
                INSERT INTO purchase_payment (
                    doc_no, supplier_code, supplier_name, payment_type,
                    posting_date, mode_of_payment, currency, paid_from_account,
                    paid_to_account, amount_paid, reference_no, reference_date,
                    write_off_amount, total_allocated, unallocated_amount, remarks, status
                ) VALUES (
                    %s, %s, %s, 'Pay', %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, supplier_code, supplier_name,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64), currency,
                    _clean_str(payload.get("paid_from_account"), "1020", 64),
                    _clean_str(payload.get("paid_to_account"), "2010", 64),
                    amount_paid, _clean_str(payload.get("reference_no"), "", 120),
                    _clean_date(payload.get("reference_date")),
                    write_off_amount, total_allocated, unallocated,
                    _clean_str(payload.get("remarks")), doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            if prepared_lines:
                cursor.executemany(
                    """
                    INSERT INTO purchase_payment_details (
                        parent_id, idx, reference_type, reference_doc_no,
                        due_date, total_amount, outstanding_amount, allocated_amount
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *line) for line in prepared_lines],
                )
            if doc_status == "Submitted":
                gl_engine.post_purchase_payment_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    paid_from_account=_clean_str(payload.get("paid_from_account"), "1020", 64),
                    paid_to_account=_clean_str(payload.get("paid_to_account"), "2010", 64),
                    amount_paid=amount_paid,
                    write_off_amount=write_off_amount,
                    currency=currency,
                    mode_of_payment=_clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64),
                    reference_no=_clean_str(payload.get("reference_no"), "", 120),
                    reference_date=_clean_date(payload.get("reference_date")),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name,
        "amount_paid": str(amount_paid), "total_allocated": str(total_allocated),
        "unallocated_amount": str(unallocated), "currency": currency,
        "status": doc_status, "details_count": len(prepared_lines),
    }


def _create_purchase_return(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    return_against = _clean_str(payload.get("return_against_no"), "", 64)
    if not return_against:
        raise ValueError("Return Against (original Purchase Invoice No) is required.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    return_stock = _clean_bool(payload.get("return_stock", True))

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(payload.get("items") or [], start=1):
        item_code = _clean_str(it.get("item_code"), "", 100)
        return_qty = _to_decimal(it.get("return_qty", it.get("qty")), "0", _FOUR_DP)
        if not item_code or return_qty <= 0:
            continue
        original_qty = _to_decimal(it.get("original_qty"), "0", _FOUR_DP)
        returnable_qty = _to_decimal(it.get("returnable_qty", original_qty), "0", _FOUR_DP)
        if returnable_qty > 0 and return_qty > returnable_qty:
            raise ValueError(f"Return Qty ({return_qty}) for {item_code} exceeds returnable qty ({returnable_qty}).")
        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        pos_net, pos_tax, pos_amount = _calculate_line(return_qty, rate, Decimal("0.00"), tax_rate)
        neg_qty, neg_net, neg_tax, neg_amount = -return_qty, -pos_net, -pos_tax, -pos_amount
        total_qty += neg_qty
        net_subtotal += neg_net
        tax_total += neg_tax
        prepared_lines.append((
            idx, _to_nullable_int(it.get("purchase_invoice_detail_id")),
            item_code, _clean_str(it.get("description")),
            original_qty, returnable_qty, neg_qty,
            _clean_str(it.get("uom"), "Nos", 32), rate, tax_rate,
            neg_net, neg_tax, neg_amount,
        ))

    if not prepared_lines:
        raise ValueError("Enter a Return Qty greater than 0 for at least one item.")
    grand_total = (net_subtotal + tax_total).quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(_TWO_DP)

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "purchase_return")
            cursor.execute(
                """
                INSERT INTO purchase_return (
                    doc_no, supplier_code, supplier_name, return_against_no,
                    posting_date, return_reason, currency, return_stock,
                    return_warehouse, remarks, total_qty, net_subtotal,
                    tax_total, grand_total, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, supplier_code, supplier_name, return_against,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("return_reason"), "Damaged Goods", 120),
                    currency, return_stock, _clean_str(payload.get("return_warehouse"), "", 100),
                    _clean_str(payload.get("remarks")), total_qty, net_subtotal, tax_total, grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO purchase_return_details (
                    parent_id, idx, purchase_invoice_detail_id, item_code, description,
                    original_qty, returnable_qty, return_qty, uom, rate, tax_rate,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if return_against:
                    _apply_return_to_purchase_invoice(
                        cursor, return_against,
                        [{"purchase_invoice_detail_id": l[1], "item_code": l[2], "return_qty": l[6]} for l in prepared_lines],
                        sign=1,
                    )
                if return_stock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    ret_wh = _clean_str(payload.get("return_warehouse"), "", 100) or "WH-RETURN"
                    for l in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Purchase Return",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=l[2],
                            warehouse=ret_wh,
                            qty_change=-abs(l[6]),
                            rate=l[8],
                            remarks=f"Purchase Return to {supplier_name}",
                        )
                gl_engine.post_purchase_return_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    grand_total=grand_total,
                    return_stock=bool(return_stock),
                    reference_no=return_against,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name,
        "return_against_no": return_against, "total_qty": str(total_qty),
        "grand_total": str(grand_total), "currency": currency,
        "status": doc_status, "details_count": len(prepared_lines),
    }


# ============================================================================
# 5. FIVE PRIVATE DRAFT-ONLY UPDATE FUNCTIONS
# ============================================================================
def _update_purchase_order(doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    valid_items = [it for it in (payload.get("items") or []) if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to update a Purchase Order.")

    apply_disc_on = _clean_str(payload.get("apply_discount_on"), "Grand Total")
    addl_disc_pct = _to_decimal(payload.get("additional_discount_pct"))
    addl_disc_amt = _to_decimal(payload.get("additional_discount_amt"))
    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(valid_items, start=1):
        qty = _to_decimal(it.get("qty"), "0", _FOUR_DP)
        if qty <= 0:
            raise ValueError(f"Row {idx}: Quantity must be greater than 0.")
        rate = _to_decimal(it.get("rate"))
        disc_pct = _to_decimal(it.get("discount_pct"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(qty, rate, disc_pct, tax_rate)
        total_qty += qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx, _clean_str(it.get("item_code"), "", 100), _clean_str(it.get("description")),
            _clean_date(it.get("schedule_date") or it.get("delivery_date")), qty,
            _clean_str(it.get("uom"), "Nos", 32), rate, disc_pct, tax_rate,
            _clean_str(it.get("warehouse"), _clean_str(payload.get("warehouse")), 100),
            line_net, line_tax, line_amount,
        ))
    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "purchase_order", doc_no)
            cursor.execute(
                """
                UPDATE purchase_order SET
                    supplier_code=%s, supplier_name=%s, order_type=%s, transaction_date=%s,
                    expected_delivery_date=%s, supplier_ref_no=%s, supplier_ref_date=%s,
                    warehouse=%s, currency=%s, price_list=%s, contact_person=%s, payment_terms=%s,
                    billing_address=%s, shipping_address=%s, terms=%s, remarks=%s,
                    apply_discount_on=%s, additional_discount_pct=%s, additional_discount_amt=%s,
                    total_qty=%s, net_subtotal=%s, tax_total=%s, rounding_adjustment=%s,
                    grand_total=%s, status=%s
                WHERE id=%s
                """,
                [
                    supplier_code, supplier_name, _clean_str(payload.get("order_type"), "Purchase", 64),
                    _clean_date(payload.get("transaction_date"), default_today=True),
                    _clean_date(payload.get("expected_delivery_date")),
                    _clean_str(payload.get("supplier_ref_no"), "", 100), _clean_date(payload.get("supplier_ref_date")),
                    _clean_str(payload.get("warehouse"), "", 100), currency,
                    _clean_str(payload.get("price_list"), "Standard Buying", 100),
                    _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100),
                    _clean_str(payload.get("billing_address")), _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")), _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj, grand_total, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM purchase_order_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO purchase_order_details (
                    parent_id, idx, item_code, description, schedule_date,
                    qty, uom, rate, discount_pct, tax_rate, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )

    return {"id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name, "grand_total": str(grand_total), "status": doc_status}


def _update_purchase_receipt(doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    valid_items = [it for it in (payload.get("items") or []) if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one received item.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    against_order = _clean_str(payload.get("against_order_no"), "", 64)
    target_wh = _clean_str(payload.get("target_warehouse"), "", 100)

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(valid_items, start=1):
        received_qty = _to_decimal(it.get("received_qty", it.get("qty")), "0", _FOUR_DP)
        if received_qty <= 0:
            raise ValueError(f"Row {idx}: Received Qty must be greater than 0.")
        pending_qty = _to_decimal(it.get("pending_qty"), "0", _FOUR_DP)
        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(received_qty, rate, Decimal("0.00"), tax_rate)
        total_qty += received_qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx, _to_nullable_int(it.get("purchase_order_detail_id")),
            _clean_str(it.get("item_code"), "", 100), _clean_str(it.get("description")),
            pending_qty, received_qty, _clean_str(it.get("uom"), "Nos", 32),
            rate, tax_rate, _clean_str(it.get("warehouse"), target_wh, 100),
            line_net, line_tax, line_amount,
        ))
    grand_total, _ = _calculate_doc_totals(net_subtotal, tax_total, do_round=True)

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "purchase_receipt", doc_no)
            cursor.execute(
                """
                UPDATE purchase_receipt SET
                    supplier_code=%s, supplier_name=%s, against_order_no=%s, posting_date=%s,
                    posting_time=%s, target_warehouse=%s, supplier_ref_no=%s, carrier=%s,
                    tracking_no=%s, currency=%s, contact_person=%s, shipping_address=%s,
                    billing_address=%s, remarks=%s, total_qty=%s, net_subtotal=%s,
                    tax_total=%s, grand_total=%s, status=%s
                WHERE id=%s
                """,
                [
                    supplier_code, supplier_name, against_order,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("posting_time"), "", 16), target_wh,
                    _clean_str(payload.get("supplier_ref_no"), "", 100),
                    _clean_str(payload.get("carrier"), "", 150), _clean_str(payload.get("tracking_no"), "", 150),
                    currency, _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("shipping_address")), _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("remarks")), total_qty, net_subtotal, tax_total, grand_total, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM purchase_receipt_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO purchase_receipt_details (
                    parent_id, idx, purchase_order_detail_id, item_code, description,
                    pending_qty, received_qty, uom, rate, tax_rate, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if against_order:
                    _apply_receipt_to_purchase_order(
                        cursor, against_order,
                        [{"purchase_order_detail_id": l[1], "item_code": l[2], "received_qty": l[5]} for l in prepared_lines],
                        sign=1,
                    )
                post_date = _clean_date(payload.get("posting_date"), default_today=True)
                post_time = _clean_str(payload.get("posting_time"), "", 16)
                for l in prepared_lines:
                    stock_moves.post_stock_move(
                        cursor,
                        voucher_type="Purchase Receipt",
                        voucher_no=doc_no,
                        posting_date=post_date,
                        posting_time=post_time,
                        item_code=l[2],
                        warehouse=l[9] or target_wh or "WH-MAIN",
                        qty_change=l[5],
                        rate=l[7],
                        remarks=f"Purchase Receipt from {supplier_name}",
                    )
                gl_engine.post_purchase_receipt_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=post_date,
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {"id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name, "grand_total": str(grand_total), "status": doc_status}


def _update_purchase_invoice(doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    valid_items = [it for it in (payload.get("items") or []) if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to update a Purchase Invoice.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    update_stock = _clean_bool(payload.get("update_stock"))
    tax_inclusive = bool(_clean_bool(payload.get("tax_inclusive")))
    target_wh = _clean_str(payload.get("target_warehouse"), "", 100)
    reference_receipt_no = _clean_str(payload.get("reference_receipt_no"), "", 64)
    apply_disc_on = _clean_str(payload.get("apply_discount_on"), "Grand Total")
    addl_disc_pct = _to_decimal(payload.get("additional_discount_pct"))
    addl_disc_amt = _to_decimal(payload.get("additional_discount_amt"))

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(valid_items, start=1):
        qty = _to_decimal(it.get("qty"), "0", _FOUR_DP)
        if qty <= 0:
            raise ValueError(f"Row {idx}: Quantity must be greater than 0.")
        rate = _to_decimal(it.get("rate"))
        disc_pct = _to_decimal(it.get("discount_pct"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(qty, rate, disc_pct, tax_rate, tax_inclusive=tax_inclusive)
        total_qty += qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx, _to_nullable_int(it.get("purchase_receipt_detail_id")),
            _clean_str(it.get("item_code"), "", 100), _clean_str(it.get("description")),
            qty, _clean_str(it.get("uom"), "Nos", 32), rate, disc_pct, tax_rate,
            _clean_str(it.get("expense_account"), "5010", 64),
            _clean_str(it.get("warehouse"), target_wh, 100),
            line_net, line_tax, line_amount,
        ))
    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "purchase_invoice", doc_no)
            cursor.execute(
                """
                UPDATE purchase_invoice SET
                    supplier_code=%s, supplier_name=%s, reference_order_no=%s, reference_receipt_no=%s,
                    posting_date=%s, payment_terms=%s, due_date=%s, currency=%s, credit_to_account=%s,
                    bill_no=%s, bill_date=%s, update_stock=%s, tax_inclusive=%s, target_warehouse=%s,
                    billing_address=%s, shipping_address=%s, terms=%s, remarks=%s,
                    apply_discount_on=%s, additional_discount_pct=%s, additional_discount_amt=%s,
                    total_qty=%s, net_subtotal=%s, tax_total=%s, rounding_adjustment=%s,
                    grand_total=%s, outstanding_amount=%s, status=%s
                WHERE id=%s
                """,
                [
                    supplier_code, supplier_name,
                    _clean_str(payload.get("reference_order_no"), "", 64), reference_receipt_no,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100), _clean_date(payload.get("due_date")),
                    currency, _clean_str(payload.get("credit_to_account"), "2010", 64),
                    _clean_str(payload.get("bill_no"), "", 100), _clean_date(payload.get("bill_date")),
                    update_stock, 1 if tax_inclusive else 0, target_wh,
                    _clean_str(payload.get("billing_address")), _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")), _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj, grand_total, grand_total, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM purchase_invoice_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO purchase_invoice_details (
                    parent_id, idx, purchase_receipt_detail_id, item_code, description,
                    qty, uom, rate, discount_pct, tax_rate, expense_account, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if reference_receipt_no:
                    _apply_invoice_to_purchase_receipt(
                        cursor, reference_receipt_no,
                        [{"purchase_receipt_detail_id": l[1], "item_code": l[2], "qty": l[4]} for l in prepared_lines],
                        sign=1,
                    )
                if update_stock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    for l in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Purchase Invoice",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=l[2],
                            warehouse=l[10] or target_wh or "WH-MAIN",
                            qty_change=l[4],
                            rate=l[6],
                            remarks=f"Purchase Invoice (stock update) from {supplier_name}",
                        )
                gl_engine.post_purchase_invoice_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    credit_to_account=_clean_str(payload.get("credit_to_account"), "2010", 64),
                    lines=[{"expense_account": ln[9], "line_net": ln[11]} for ln in prepared_lines],
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    apply_discount_on=apply_disc_on,
                    additional_discount_pct=addl_disc_pct,
                    additional_discount_amt=addl_disc_amt,
                    rounding_adjustment=rounding_adj,
                    grand_total=grand_total,
                    reference_receipt_no=reference_receipt_no,
                    update_stock=bool(update_stock),
                    reference_no=_clean_str(payload.get("bill_no"), "", 100),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {"id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name, "grand_total": str(grand_total), "status": doc_status}


def _update_purchase_payment(doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    amount_paid = _to_decimal(payload.get("amount_paid"))
    if amount_paid <= 0:
        raise ValueError("Amount Paid must be greater than 0.")
    write_off_amount = _to_decimal(payload.get("write_off_amount"))
    if write_off_amount < 0:
        raise ValueError("Write-off amount cannot be negative.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    allocations = payload.get("allocations") or []
    prepared_lines = []
    total_allocated = Decimal("0.00")

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "purchase_payment", doc_no)
            for idx, row in enumerate(allocations, start=1):
                ref_doc_no = _clean_str(row.get("reference_doc_no") or row.get("invoiceNo"), "", 64)
                alloc_amt = _to_decimal(row.get("allocated_amount", row.get("allocatedAmount")))
                if not ref_doc_no or alloc_amt <= 0:
                    continue
                total_amt = _to_decimal(row.get("total_amount", row.get("totalAmount")))
                outstanding_amt = _to_decimal(row.get("outstanding_amount", row.get("outstandingAmount")))
                due_date = _clean_date(row.get("due_date", row.get("dueDate")))
                cursor.execute(
                    "SELECT id, grand_total, outstanding_amount, due_date FROM purchase_invoice WHERE doc_no=%s FOR UPDATE",
                    [ref_doc_no],
                )
                live_inv = cursor.fetchone()
                if live_inv:
                    total_amt = Decimal(str(live_inv[1])).quantize(_TWO_DP)
                    outstanding_amt = Decimal(str(live_inv[2])).quantize(_TWO_DP)
                    due_date = live_inv[3].isoformat() if live_inv[3] else due_date
                    if alloc_amt > outstanding_amt:
                        raise ValueError(f"Allocated amount ({alloc_amt}) exceeds live outstanding ({outstanding_amt}) for {ref_doc_no}.")
                    if doc_status == "Submitted":
                        cursor.execute("UPDATE purchase_invoice SET outstanding_amount=%s WHERE id=%s", [(outstanding_amt - alloc_amt).quantize(_TWO_DP), live_inv[0]])
                total_allocated += alloc_amt
                prepared_lines.append((idx, _clean_str(row.get("reference_type"), "Purchase Invoice", 64), ref_doc_no, due_date, total_amt, outstanding_amt, alloc_amt))

            unallocated = (amount_paid - total_allocated - write_off_amount).quantize(_TWO_DP)
            if unallocated < 0:
                raise ValueError("Total allocated + write-off cannot exceed Amount Paid.")

            cursor.execute(
                """
                UPDATE purchase_payment SET
                    supplier_code=%s, supplier_name=%s, posting_date=%s, mode_of_payment=%s,
                    currency=%s, paid_from_account=%s, paid_to_account=%s, amount_paid=%s,
                    reference_no=%s, reference_date=%s, write_off_amount=%s,
                    total_allocated=%s, unallocated_amount=%s, remarks=%s, status=%s
                WHERE id=%s
                """,
                [
                    supplier_code, supplier_name, _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64), currency,
                    _clean_str(payload.get("paid_from_account"), "1020", 64),
                    _clean_str(payload.get("paid_to_account"), "2010", 64),
                    amount_paid, _clean_str(payload.get("reference_no"), "", 120),
                    _clean_date(payload.get("reference_date")),
                    write_off_amount, total_allocated, unallocated,
                    _clean_str(payload.get("remarks")), doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM purchase_payment_details WHERE parent_id=%s", [parent_id])
            if prepared_lines:
                cursor.executemany(
                    """
                    INSERT INTO purchase_payment_details (
                        parent_id, idx, reference_type, reference_doc_no,
                        due_date, total_amount, outstanding_amount, allocated_amount
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *line) for line in prepared_lines],
                )
            if doc_status == "Submitted":
                gl_engine.post_purchase_payment_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    paid_from_account=_clean_str(payload.get("paid_from_account"), "1020", 64),
                    paid_to_account=_clean_str(payload.get("paid_to_account"), "2010", 64),
                    amount_paid=amount_paid,
                    write_off_amount=write_off_amount,
                    currency=currency,
                    mode_of_payment=_clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64),
                    reference_no=_clean_str(payload.get("reference_no"), "", 120),
                    reference_date=_clean_date(payload.get("reference_date")),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {"id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name, "amount_paid": str(amount_paid), "status": doc_status}


def _update_purchase_return(doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    supplier_code, supplier_name = _validate_supplier(payload)
    return_against = _clean_str(payload.get("return_against_no"), "", 64)
    if not return_against:
        raise ValueError("Return Against (original Purchase Invoice No) is required.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    return_stock = _clean_bool(payload.get("return_stock", True))
    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    for idx, it in enumerate(payload.get("items") or [], start=1):
        item_code = _clean_str(it.get("item_code"), "", 100)
        return_qty = _to_decimal(it.get("return_qty", it.get("qty")), "0", _FOUR_DP)
        if not item_code or return_qty <= 0:
            continue
        original_qty = _to_decimal(it.get("original_qty"), "0", _FOUR_DP)
        returnable_qty = _to_decimal(it.get("returnable_qty", original_qty), "0", _FOUR_DP)
        if returnable_qty > 0 and return_qty > returnable_qty:
            raise ValueError(f"Return Qty ({return_qty}) for {item_code} exceeds returnable qty ({returnable_qty}).")
        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        pos_net, pos_tax, pos_amount = _calculate_line(return_qty, rate, Decimal("0.00"), tax_rate)
        neg_qty, neg_net, neg_tax, neg_amount = -return_qty, -pos_net, -pos_tax, -pos_amount
        total_qty += neg_qty
        net_subtotal += neg_net
        tax_total += neg_tax
        prepared_lines.append((
            idx, _to_nullable_int(it.get("purchase_invoice_detail_id")),
            item_code, _clean_str(it.get("description")),
            original_qty, returnable_qty, neg_qty,
            _clean_str(it.get("uom"), "Nos", 32), rate, tax_rate,
            neg_net, neg_tax, neg_amount,
        ))
    if not prepared_lines:
        raise ValueError("Enter a Return Qty greater than 0 for at least one item.")
    grand_total = (net_subtotal + tax_total).quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(_TWO_DP)

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "purchase_return", doc_no)
            cursor.execute(
                """
                UPDATE purchase_return SET
                    supplier_code=%s, supplier_name=%s, return_against_no=%s,
                    posting_date=%s, return_reason=%s, currency=%s, return_stock=%s,
                    return_warehouse=%s, remarks=%s, total_qty=%s, net_subtotal=%s,
                    tax_total=%s, grand_total=%s, status=%s
                WHERE id=%s
                """,
                [
                    supplier_code, supplier_name, return_against,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("return_reason"), "Damaged Goods", 120),
                    currency, return_stock, _clean_str(payload.get("return_warehouse"), "", 100),
                    _clean_str(payload.get("remarks")), total_qty, net_subtotal, tax_total, grand_total, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM purchase_return_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO purchase_return_details (
                    parent_id, idx, purchase_invoice_detail_id, item_code, description,
                    original_qty, returnable_qty, return_qty, uom, rate, tax_rate,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if return_against:
                    _apply_return_to_purchase_invoice(
                        cursor, return_against,
                        [{"purchase_invoice_detail_id": l[1], "item_code": l[2], "return_qty": l[6]} for l in prepared_lines],
                        sign=1,
                    )
                if return_stock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    ret_wh = _clean_str(payload.get("return_warehouse"), "", 100) or "WH-RETURN"
                    for l in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Purchase Return",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=l[2],
                            warehouse=ret_wh,
                            qty_change=-abs(l[6]),
                            rate=l[8],
                            remarks=f"Purchase Return to {supplier_name}",
                        )
                gl_engine.post_purchase_return_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    supplier_code=supplier_code,
                    supplier_name=supplier_name,
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    grand_total=grand_total,
                    return_stock=bool(return_stock),
                    reference_no=return_against,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {"id": parent_id, "doc_no": doc_no, "supplier_name": supplier_name, "grand_total": str(grand_total), "status": doc_status}


# ============================================================================
# 6. FIVE PRIVATE AMEND / REVISE FUNCTIONS (/1, /2, /3)
# ============================================================================
def _amend_purchase_order(old_doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)
    return revision_engine.revise_submitted_record("purchase_order", old_doc_no, payload, _create_purchase_order, reason=reason)


def _amend_purchase_receipt(old_doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _reverse_receipt_from_purchase_order(cursor, old_row)
        stock_moves.reverse_voucher_stock_moves(cursor, "Purchase Receipt", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "Purchase Receipt", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "purchase_receipt", old_doc_no, payload, _create_purchase_receipt,
        reason=reason, on_cancel_hook=_on_cancel,
    )


def _amend_purchase_invoice(old_doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _reverse_invoice_from_purchase_receipt(cursor, old_row)
        stock_moves.reverse_voucher_stock_moves(cursor, "Purchase Invoice", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "Purchase Invoice", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "purchase_invoice", old_doc_no, payload, _create_purchase_invoice,
        reason=reason, pre_cancel_hook=_check_purchase_invoice_can_cancel,
        on_cancel_hook=_on_cancel,
    )


def _amend_purchase_payment(old_doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _restore_bill_balances_on_payment_cancel(cursor, old_row)
        gl_engine.reverse_voucher_gl_entries(cursor, "Purchase Payment", old_row["doc_no"], reason)
        gl_engine.cancel_synced_bank_transactions(cursor, "Purchase Payment", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "purchase_payment", old_doc_no, payload, _create_purchase_payment,
        reason=reason, on_cancel_hook=_on_cancel,
    )


def _amend_purchase_return(old_doc_no: str, payload: dict) -> dict:
    ensure_purchase_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _reverse_return_from_purchase_invoice(cursor, old_row)
        stock_moves.reverse_voucher_stock_moves(cursor, "Purchase Return", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "Purchase Return", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "purchase_return", old_doc_no, payload, _create_purchase_return,
        reason=reason, on_cancel_hook=_on_cancel,
    )


# ============================================================================
# 7. GENERIC READ HELPERS & DRF VIEWS
# ============================================================================
def _list_purchase_documents(table_name: str, params=None) -> dict:
    import pagination
    ensure_purchase_tables()
    details_table, _ = _ALLOWED_TABLES[table_name]
    limit, offset = pagination.parse_pagination(params, allow_all=True)
    date_col = "transaction_date" if table_name == "purchase_order" else "posting_date"
    clauses, args = [], []
    st = pagination.clean_status(params)
    if st:
        clauses.append("m.status = %s")
        args.append(st)
    q = pagination.clean_search(params)
    if q:
        like = pagination.make_like(q)
        clauses.append("(m.doc_no LIKE %s OR m.supplier_name LIKE %s OR m.supplier_code LIKE %s)")
        args.extend([like, like, like])
    if params and params.get("from_date"):
        clauses.append(f"m.{date_col} >= %s")
        args.append(params.get("from_date"))
    if params and params.get("to_date"):
        clauses.append(f"m.{date_col} <= %s")
        args.append(params.get("to_date"))
    where_sql = pagination.build_where(clauses)
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT COUNT(*) FROM {table_name} m {where_sql}", args)
        total = int((cursor.fetchone() or [0])[0] or 0)
        cursor.execute(
            f"""
            SELECT m.*, COUNT(d.id) AS details_count
            FROM {table_name} m
            LEFT JOIN {details_table} d ON d.parent_id = m.id
            {where_sql}
            GROUP BY m.id
            ORDER BY m.id DESC
            LIMIT %s OFFSET %s
            """,
            args + [limit, offset],
        )
        rows = _rows_to_dicts(cursor)
    return pagination.paginated_envelope(rows, total, limit, offset)


def _get_purchase_document(table_name: str, doc_no: str) -> dict | None:
    ensure_purchase_tables()
    details_table, _ = _ALLOWED_TABLES[table_name]
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT * FROM {table_name} WHERE doc_no=%s LIMIT 1", [doc_no])
        masters = _rows_to_dicts(cursor)
        if not masters:
            return None
        doc = masters[0]
        cursor.execute(f"SELECT * FROM {details_table} WHERE parent_id=%s ORDER BY idx ASC", [doc["id"]])
        doc["details"] = _rows_to_dicts(cursor)
        if table_name == "purchase_order":
            for line in doc["details"]:
                ordered = Decimal(str(line.get("qty") or 0))
                received = Decimal(str(line.get("qty_received") or 0))
                line["remaining_qty"] = str(max(Decimal("0.0000"), ordered - received))
                line["over_qty"] = str(max(Decimal("0.0000"), received - ordered))
        elif table_name == "purchase_receipt":
            for line in doc["details"]:
                received = Decimal(str(line.get("received_qty") or 0))
                invoiced = Decimal(str(line.get("qty_invoiced") or 0))
                line["remaining_qty"] = str(max(Decimal("0.0000"), received - invoiced))
                line["over_qty"] = str(max(Decimal("0.0000"), invoiced - received))
        elif table_name == "purchase_invoice":
            for line in doc["details"]:
                billed = Decimal(str(line.get("qty") or 0))
                returned = Decimal(str(line.get("qty_returned") or 0))
                line["remaining_return_qty"] = str(max(Decimal("0.0000"), billed - returned))
    doc["revision_chain"] = revision_engine.fetch_revision_chain(table_name, doc_no)
    return doc


def _handle_create(fn, payload):
    try:
        return Response(fn(payload or {}), status=http_status.HTTP_201_CREATED)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _handle_update(fn, doc_no, payload):
    try:
        return Response(fn(doc_no, payload or {}), status=http_status.HTTP_200_OK)
    except LookupError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_404_NOT_FOUND)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _handle_amend(fn, doc_no, payload):
    try:
        return Response(fn(doc_no, payload or {}), status=http_status.HTTP_201_CREATED)
    except LookupError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_404_NOT_FOUND)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _handle_list(table_name, params=None):
    try:
        return Response(_list_purchase_documents(table_name, params))
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _handle_detail(table_name, doc_no):
    try:
        doc = _get_purchase_document(table_name, doc_no)
        if not doc:
            return Response({"error": "Document not found."}, status=http_status.HTTP_404_NOT_FOUND)
        return Response(doc)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["GET", "POST"])
def purchase_orders_view(request):
    return _handle_create(_create_purchase_order, request.data) if request.method == "POST" else _handle_list("purchase_order", request.query_params)

@api_view(["GET", "PUT"])
def purchase_order_detail_view(request, doc_no: str):
    return _handle_update(_update_purchase_order, doc_no, request.data) if request.method == "PUT" else _handle_detail("purchase_order", doc_no)

@api_view(["POST"])
def purchase_order_amend_view(request, doc_no: str):
    return _handle_amend(_amend_purchase_order, doc_no, request.data)


@api_view(["GET", "POST"])
def purchase_receipts_view(request):
    return _handle_create(_create_purchase_receipt, request.data) if request.method == "POST" else _handle_list("purchase_receipt", request.query_params)

@api_view(["GET", "PUT"])
def purchase_receipt_detail_view(request, doc_no: str):
    return _handle_update(_update_purchase_receipt, doc_no, request.data) if request.method == "PUT" else _handle_detail("purchase_receipt", doc_no)

@api_view(["POST"])
def purchase_receipt_amend_view(request, doc_no: str):
    return _handle_amend(_amend_purchase_receipt, doc_no, request.data)


@api_view(["GET", "POST"])
def purchase_invoices_view(request):
    return _handle_create(_create_purchase_invoice, request.data) if request.method == "POST" else _handle_list("purchase_invoice", request.query_params)

@api_view(["GET", "PUT"])
def purchase_invoice_detail_view(request, doc_no: str):
    return _handle_update(_update_purchase_invoice, doc_no, request.data) if request.method == "PUT" else _handle_detail("purchase_invoice", doc_no)

@api_view(["POST"])
def purchase_invoice_amend_view(request, doc_no: str):
    return _handle_amend(_amend_purchase_invoice, doc_no, request.data)


@api_view(["GET", "POST"])
def purchase_payments_view(request):
    return _handle_create(_create_purchase_payment, request.data) if request.method == "POST" else _handle_list("purchase_payment", request.query_params)

@api_view(["GET", "PUT"])
def purchase_payment_detail_view(request, doc_no: str):
    return _handle_update(_update_purchase_payment, doc_no, request.data) if request.method == "PUT" else _handle_detail("purchase_payment", doc_no)

@api_view(["POST"])
def purchase_payment_amend_view(request, doc_no: str):
    return _handle_amend(_amend_purchase_payment, doc_no, request.data)


@api_view(["GET", "POST"])
def purchase_returns_view(request):
    return _handle_create(_create_purchase_return, request.data) if request.method == "POST" else _handle_list("purchase_return", request.query_params)

@api_view(["GET", "PUT"])
def purchase_return_detail_view(request, doc_no: str):
    return _handle_update(_update_purchase_return, doc_no, request.data) if request.method == "PUT" else _handle_detail("purchase_return", doc_no)

@api_view(["POST"])
def purchase_return_amend_view(request, doc_no: str):
    return _handle_amend(_amend_purchase_return, doc_no, request.data)
