"""
Single-file Sales Backend Module (erp_core/backend/sales.py)

Contains:
- Idempotent MySQL InnoDB DDL (`ensure_sales_tables`) for 10 tables:
    1. sales_order            / sales_order_details
    2. sales_delivery         / sales_delivery_details
    3. sales_invoice          / sales_invoice_details
    4. sales_payment          / sales_payment_details
    5. sales_return           / sales_return_details
- Exact Decimal calculation & sequential document number helpers
- 5 private core save functions:
    _create_sales_order
    _create_sales_delivery
    _create_sales_invoice
    _create_sales_payment
    _create_sales_return
- Thin DRF API views (GET list, GET detail, POST create)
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
_SALES_TABLE_DDL = [
    """
    CREATE TABLE IF NOT EXISTS sales_order (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        customer_code VARCHAR(64) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        order_type VARCHAR(64) NOT NULL DEFAULT 'Sales',
        transaction_date DATE NOT NULL,
        expected_delivery_date DATE NULL,
        po_no VARCHAR(100) DEFAULT '',
        po_date DATE NULL,
        warehouse VARCHAR(100) DEFAULT '',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        price_list VARCHAR(100) DEFAULT 'Standard Selling',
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
        INDEX idx_so_customer (customer_code),
        INDEX idx_so_date (transaction_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_order_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        delivery_date DATE NULL,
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
        INDEX idx_sod_parent (parent_id),
        CONSTRAINT fk_sod_parent FOREIGN KEY (parent_id)
            REFERENCES sales_order(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_delivery (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        customer_code VARCHAR(64) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        against_order_no VARCHAR(64) DEFAULT '',
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        source_warehouse VARCHAR(100) DEFAULT '',
        po_no VARCHAR(100) DEFAULT '',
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
        INDEX idx_sd_customer (customer_code),
        INDEX idx_sd_date (posting_date),
        INDEX idx_sd_order (against_order_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_delivery_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        sales_order_detail_id BIGINT NULL,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        ordered_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        pending_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        delivered_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_invoiced DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        warehouse VARCHAR(100) DEFAULT '',
        line_net DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_tax DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_sdd_parent (parent_id),
        CONSTRAINT fk_sdd_parent FOREIGN KEY (parent_id)
            REFERENCES sales_delivery(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_invoice (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        customer_code VARCHAR(64) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        reference_order_no VARCHAR(64) DEFAULT '',
        reference_delivery_no VARCHAR(64) DEFAULT '',
        posting_date DATE NOT NULL,
        payment_terms VARCHAR(100) DEFAULT 'Net 30',
        due_date DATE NULL,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        debit_to_account VARCHAR(64) DEFAULT '1200',
        po_no VARCHAR(100) DEFAULT '',
        po_date DATE NULL,
        update_stock TINYINT(1) NOT NULL DEFAULT 0,
        tax_inclusive TINYINT(1) NOT NULL DEFAULT 0,
        source_warehouse VARCHAR(100) DEFAULT '',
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
        INDEX idx_si_customer (customer_code),
        INDEX idx_si_date (posting_date),
        INDEX idx_si_outstanding (outstanding_amount)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_invoice_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        sales_delivery_detail_id BIGINT NULL,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_returned DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        discount_pct DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        income_account VARCHAR(64) DEFAULT '4010',
        warehouse VARCHAR(100) DEFAULT '',
        line_net DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_tax DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_sid_parent (parent_id),
        CONSTRAINT fk_sid_parent FOREIGN KEY (parent_id)
            REFERENCES sales_invoice(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_payment (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        customer_code VARCHAR(64) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        payment_type VARCHAR(32) NOT NULL DEFAULT 'Receive',
        posting_date DATE NOT NULL,
        mode_of_payment VARCHAR(64) NOT NULL DEFAULT 'Bank Transfer',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        paid_from_account VARCHAR(64) DEFAULT '1200',
        paid_to_account VARCHAR(64) DEFAULT '1020',
        amount_received DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        reference_no VARCHAR(120) DEFAULT '',
        reference_date DATE NULL,
        write_off_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_allocated DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        unallocated_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_sp_customer (customer_code),
        INDEX idx_sp_date (posting_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_payment_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        reference_type VARCHAR(64) NOT NULL DEFAULT 'Sales Invoice',
        reference_doc_no VARCHAR(64) NOT NULL,
        due_date DATE NULL,
        total_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        outstanding_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        allocated_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_spd_parent (parent_id),
        INDEX idx_spd_ref (reference_doc_no),
        CONSTRAINT fk_spd_parent FOREIGN KEY (parent_id)
            REFERENCES sales_payment(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_return (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        customer_code VARCHAR(64) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        return_against_no VARCHAR(64) NOT NULL,
        posting_date DATE NOT NULL,
        return_reason VARCHAR(120) DEFAULT 'Damaged Goods',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        restock_inventory TINYINT(1) NOT NULL DEFAULT 1,
        return_warehouse VARCHAR(100) DEFAULT '',
        remarks TEXT,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        net_subtotal DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        grand_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_sr_customer (customer_code),
        INDEX idx_sr_date (posting_date),
        INDEX idx_sr_against (return_against_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS sales_return_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        sales_invoice_detail_id BIGINT NULL,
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
        INDEX idx_srd_parent (parent_id),
        CONSTRAINT fk_srd_parent FOREIGN KEY (parent_id)
            REFERENCES sales_return(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]


_TABLES_INITIALIZED_DBS = set()


def _ensure_column(cursor, table_name: str, col_name: str, col_def: str) -> None:
    """Idempotently add a column to an existing MySQL table."""
    cursor.execute(
        """
        SELECT 1
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s
        LIMIT 1
        """,
        [table_name, col_name],
    )
    if not cursor.fetchone():
        cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")


def _to_nullable_int(value):
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (ValueError, TypeError):
        return None


def _apply_delivery_to_sales_order(cursor, against_order_no: str, lines: list[dict], sign: int = 1) -> None:
    """
    Atomically adjust sales_order_details.qty_received for a Submitted delivery.
    sign = +1 adds delivered_qty; sign = -1 reverses on Cancel/Revise.
    Over-delivery is allowed (no upper cap error).
    """
    if not against_order_no or not lines:
        return
    cursor.execute(
        "SELECT id FROM sales_order WHERE doc_no = %s LIMIT 1",
        [against_order_no],
    )
    order_row = cursor.fetchone()
    order_id = order_row[0] if order_row else None

    for line in lines:
        delta = _to_decimal(line.get("delivered_qty"), "0", _FOUR_DP) * Decimal(sign)
        if delta == 0:
            continue
        detail_id = _to_nullable_int(line.get("sales_order_detail_id"))
        if detail_id:
            cursor.execute(
                """
                UPDATE sales_order_details
                SET qty_received = GREATEST(0, qty_received + %s)
                WHERE id = %s
                """,
                [delta, detail_id],
            )
            if cursor.rowcount:
                continue

        if order_id and line.get("item_code"):
            cursor.execute(
                """
                SELECT id FROM sales_order_details
                WHERE parent_id = %s AND item_code = %s
                ORDER BY idx ASC
                LIMIT 1 FOR UPDATE
                """,
                [order_id, line["item_code"]],
            )
            match = cursor.fetchone()
            if match:
                cursor.execute(
                    """
                    UPDATE sales_order_details
                    SET qty_received = GREATEST(0, qty_received + %s)
                    WHERE id = %s
                    """,
                    [delta, match[0]],
                )


def _reverse_delivery_from_sales_order(cursor, old_row: dict) -> None:
    """on_cancel_hook: subtract a cancelled Submitted delivery's qty from sales_order_details.qty_received."""
    against_order_no = _clean_str(old_row.get("against_order_no"))
    if not against_order_no:
        return
    cursor.execute(
        """
        SELECT sales_order_detail_id, item_code, delivered_qty
        FROM sales_delivery_details
        WHERE parent_id = %s
        """,
        [old_row["id"]],
    )
    lines = [
        {"sales_order_detail_id": r[0], "item_code": r[1], "delivered_qty": r[2]}
        for r in cursor.fetchall()
    ]
    _apply_delivery_to_sales_order(cursor, against_order_no, lines, sign=-1)


def _apply_invoice_to_sales_delivery(cursor, reference_delivery_no: str, lines: list[dict], sign: int = 1) -> None:
    """
    Atomically adjust sales_delivery_details.qty_invoiced for a Submitted invoice.
    sign = +1 validates qty_invoiced + qty <= delivered_qty (hard cap) and increments.
    sign = -1 reverses on Cancel/Revise.
    """
    if not reference_delivery_no or not lines:
        return
    cursor.execute(
        "SELECT id FROM sales_delivery WHERE doc_no = %s LIMIT 1",
        [reference_delivery_no],
    )
    dn_row = cursor.fetchone()
    dn_id = dn_row[0] if dn_row else None

    for line in lines:
        qty = _to_decimal(line.get("qty"), "0", _FOUR_DP)
        if qty == 0:
            continue
        detail_id = _to_nullable_int(line.get("sales_delivery_detail_id"))
        target = None
        if detail_id:
            cursor.execute(
                "SELECT id, item_code, delivered_qty, qty_invoiced FROM sales_delivery_details WHERE id = %s FOR UPDATE",
                [detail_id],
            )
            target = cursor.fetchone()
        if not target and dn_id and line.get("item_code"):
            cursor.execute(
                """
                SELECT id, item_code, delivered_qty, qty_invoiced
                FROM sales_delivery_details
                WHERE parent_id = %s AND item_code = %s
                ORDER BY idx ASC
                LIMIT 1 FOR UPDATE
                """,
                [dn_id, line["item_code"]],
            )
            target = cursor.fetchone()
        if not target:
            continue

        t_id, t_item, t_delivered, t_invoiced = target
        delivered = Decimal(str(t_delivered or 0)).quantize(_FOUR_DP)
        invoiced = Decimal(str(t_invoiced or 0)).quantize(_FOUR_DP)
        if sign > 0 and (invoiced + qty) > delivered:
            remaining = max(Decimal("0.0000"), delivered - invoiced)
            raise ValueError(
                f"Cannot invoice {qty} of '{t_item}' against delivery '{reference_delivery_no}'. "
                f"Remaining to invoice: {remaining} (Delivered: {delivered}, Already Invoiced: {invoiced})."
            )
        new_invoiced = max(Decimal("0.0000"), (invoiced + (qty * Decimal(sign))).quantize(_FOUR_DP))
        cursor.execute(
            "UPDATE sales_delivery_details SET qty_invoiced = %s WHERE id = %s",
            [new_invoiced, t_id],
        )


def _reverse_invoice_from_sales_delivery(cursor, old_row: dict) -> None:
    """on_cancel_hook: subtract a cancelled Submitted invoice's qty from sales_delivery_details.qty_invoiced."""
    ref_dn = _clean_str(old_row.get("reference_delivery_no"))
    if not ref_dn:
        return
    cursor.execute(
        """
        SELECT sales_delivery_detail_id, item_code, qty
        FROM sales_invoice_details
        WHERE parent_id = %s
        """,
        [old_row["id"]],
    )
    lines = [
        {"sales_delivery_detail_id": r[0], "item_code": r[1], "qty": r[2]}
        for r in cursor.fetchall()
    ]
    _apply_invoice_to_sales_delivery(cursor, ref_dn, lines, sign=-1)


def _apply_return_to_sales_invoice(cursor, return_against_no: str, lines: list[dict], sign: int = 1) -> None:
    """
    Atomically adjust sales_invoice_details.qty_returned for a Submitted return.
    sign = +1 validates qty_returned + abs(return_qty) <= qty (hard cap) and increments.
    sign = -1 reverses on Cancel/Revise.
    """
    if not return_against_no or not lines:
        return
    cursor.execute(
        "SELECT id FROM sales_invoice WHERE doc_no = %s LIMIT 1",
        [return_against_no],
    )
    inv_row = cursor.fetchone()
    inv_id = inv_row[0] if inv_row else None

    for line in lines:
        qty = abs(_to_decimal(line.get("return_qty"), "0", _FOUR_DP))
        if qty == 0:
            continue
        detail_id = _to_nullable_int(line.get("sales_invoice_detail_id"))
        target = None
        if detail_id:
            cursor.execute(
                "SELECT id, item_code, qty, qty_returned FROM sales_invoice_details WHERE id = %s FOR UPDATE",
                [detail_id],
            )
            target = cursor.fetchone()
        if not target and inv_id and line.get("item_code"):
            cursor.execute(
                """
                SELECT id, item_code, qty, qty_returned
                FROM sales_invoice_details
                WHERE parent_id = %s AND item_code = %s
                ORDER BY idx ASC
                LIMIT 1 FOR UPDATE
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
                f"Cannot return {qty} of '{t_item}' against invoice '{return_against_no}'. "
                f"Remaining returnable: {remaining} (Invoiced: {invoiced}, Already Returned: {returned})."
            )
        new_returned = max(Decimal("0.0000"), (returned + (qty * Decimal(sign))).quantize(_FOUR_DP))
        cursor.execute(
            "UPDATE sales_invoice_details SET qty_returned = %s WHERE id = %s",
            [new_returned, t_id],
        )


def _reverse_return_from_sales_invoice(cursor, old_row: dict) -> None:
    """on_cancel_hook: subtract a cancelled Submitted return's qty from sales_invoice_details.qty_returned."""
    ref_inv = _clean_str(old_row.get("return_against_no"))
    if not ref_inv:
        return
    cursor.execute(
        """
        SELECT sales_invoice_detail_id, item_code, return_qty
        FROM sales_return_details
        WHERE parent_id = %s
        """,
        [old_row["id"]],
    )
    lines = [
        {"sales_invoice_detail_id": r[0], "item_code": r[1], "return_qty": r[2]}
        for r in cursor.fetchall()
    ]
    _apply_return_to_sales_invoice(cursor, ref_inv, lines, sign=-1)


def ensure_sales_tables(force: bool = False) -> None:
    """Create all 10 Sales MySQL InnoDB tables and ensure revision/progress columns idempotently."""
    db_key = get_current_tenant_db()
    if db_key in _TABLES_INITIALIZED_DBS and not force:
        return
    with connection.cursor() as cursor:
        for ddl in _SALES_TABLE_DDL:
            cursor.execute(ddl)
        for master_table in _ALLOWED_TABLES.keys():
            revision_engine.ensure_revision_columns(cursor, master_table)
        _ensure_column(cursor, "sales_order_details", "qty_received", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
        _ensure_column(cursor, "sales_delivery_details", "sales_order_detail_id", "BIGINT NULL")
        _ensure_column(cursor, "sales_delivery_details", "qty_invoiced", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
        _ensure_column(cursor, "sales_invoice", "reference_delivery_no", "VARCHAR(64) DEFAULT ''")
        _ensure_column(cursor, "sales_invoice_details", "sales_delivery_detail_id", "BIGINT NULL")
        _ensure_column(cursor, "sales_invoice_details", "qty_returned", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
        _ensure_column(cursor, "sales_return_details", "sales_invoice_detail_id", "BIGINT NULL")
    _TABLES_INITIALIZED_DBS.add(db_key)


# ============================================================================
# 2. PRIVATE HELPERS (VALIDATION, DECIMAL MATH, NUMBERING, SERIALIZATION)
# ============================================================================
_ALLOWED_TABLES = {
    "sales_order": ("sales_order_details", "SAL-ORD"),
    "sales_delivery": ("sales_delivery_details", "MAT-DN"),
    "sales_invoice": ("sales_invoice_details", "ACC-SINV"),
    "sales_payment": ("sales_payment_details", "ACC-PAY"),
    "sales_return": ("sales_return_details", "ACC-RET"),
}

_VALID_STATUSES = {"Draft", "Submitted"}
_TWO_DP = Decimal("0.01")
_FOUR_DP = Decimal("0.0001")
_ONE = Decimal("1")
_HUNDRED = Decimal("100")


def _to_decimal(value, default: str = "0.00", quant: Decimal = _TWO_DP) -> Decimal:
    if value is None or value == "":
        return Decimal(default).quantize(quant, rounding=ROUND_HALF_UP)
    try:
        return Decimal(str(value)).quantize(quant, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric value: {value!r}") from exc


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
    """Generate sequential document number inside an active transaction."""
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


def _validate_customer(payload: dict) -> tuple[str, str]:
    customer_code = _clean_str(payload.get("customer_code") or payload.get("customer"))
    customer_name = _clean_str(payload.get("customer_name") or customer_code)
    if not customer_code:
        raise ValueError("Customer Name is required.")
    return customer_code, customer_name


# ============================================================================
# 3. FIVE PRIVATE CORE SAVE FUNCTIONS (ATOMIC MASTER + DETAILS)
# ============================================================================
def _create_sales_order(payload: dict, forced_doc_no: str | None = None) -> dict:
    """Private save handler for sales_order + sales_order_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    items = payload.get("items") or []
    valid_items = [it for it in items if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to create a Sales Order.")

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
            idx,
            _clean_str(it.get("item_code"), "", 100),
            _clean_str(it.get("description")),
            _clean_date(it.get("delivery_date")),
            qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            disc_pct,
            tax_rate,
            _clean_str(it.get("warehouse"), _clean_str(payload.get("warehouse")), 100),
            line_net,
            line_tax,
            line_amount,
        ))

    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "sales_order")
            cursor.execute(
                """
                INSERT INTO sales_order (
                    doc_no, customer_code, customer_name, order_type,
                    transaction_date, expected_delivery_date, po_no, po_date,
                    warehouse, currency, price_list, contact_person, payment_terms,
                    billing_address, shipping_address, terms, remarks,
                    apply_discount_on, additional_discount_pct, additional_discount_amt,
                    total_qty, net_subtotal, tax_total, rounding_adjustment,
                    grand_total, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, customer_code, customer_name,
                    _clean_str(payload.get("order_type"), "Sales", 64),
                    _clean_date(payload.get("transaction_date"), default_today=True),
                    _clean_date(payload.get("expected_delivery_date")),
                    _clean_str(payload.get("po_no"), "", 100),
                    _clean_date(payload.get("po_date")),
                    _clean_str(payload.get("warehouse"), "", 100),
                    currency,
                    _clean_str(payload.get("price_list"), "Standard Selling", 100),
                    _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100),
                    _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")),
                    _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj,
                    grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO sales_order_details (
                    parent_id, idx, item_code, description, delivery_date,
                    qty, uom, rate, discount_pct, tax_rate, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "date": _clean_date(payload.get("transaction_date"), default_today=True),
        "expected_delivery_date": _clean_date(payload.get("expected_delivery_date")),
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _create_sales_delivery(payload: dict, forced_doc_no: str | None = None) -> dict:
    """Private save handler for sales_delivery + sales_delivery_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    items = payload.get("items") or []
    valid_items = [it for it in items if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one delivered item.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    against_order = _clean_str(payload.get("against_order_no"), "", 64)
    source_wh = _clean_str(payload.get("source_warehouse"), "", 100)

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")

    for idx, it in enumerate(valid_items, start=1):
        delivered_qty = _to_decimal(it.get("delivered_qty", it.get("qty")), "0", _FOUR_DP)
        if delivered_qty <= 0:
            raise ValueError(f"Row {idx}: Delivered Qty must be greater than 0.")
        ordered_qty = _to_decimal(it.get("ordered_qty"), "0", _FOUR_DP)
        pending_qty = _to_decimal(it.get("pending_qty"), "0", _FOUR_DP)
        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(
            delivered_qty, rate, Decimal("0.00"), tax_rate
        )
        total_qty += delivered_qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx,
            _to_nullable_int(it.get("sales_order_detail_id")),
            _clean_str(it.get("item_code"), "", 100),
            _clean_str(it.get("description")),
            ordered_qty,
            pending_qty,
            delivered_qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            tax_rate,
            _clean_str(it.get("warehouse"), source_wh, 100),
            line_net,
            line_tax,
            line_amount,
        ))

    grand_total, _ = _calculate_doc_totals(net_subtotal, tax_total, do_round=True)

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "sales_delivery")
            cursor.execute(
                """
                INSERT INTO sales_delivery (
                    doc_no, customer_code, customer_name, against_order_no,
                    posting_date, posting_time, source_warehouse, po_no,
                    carrier, tracking_no, currency, contact_person,
                    shipping_address, billing_address, remarks,
                    total_qty, net_subtotal, tax_total, grand_total, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, customer_code, customer_name, against_order,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("posting_time"), "", 16),
                    source_wh,
                    _clean_str(payload.get("po_no"), "", 100),
                    _clean_str(payload.get("carrier"), "", 150),
                    _clean_str(payload.get("tracking_no"), "", 150),
                    currency,
                    _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("remarks")),
                    total_qty, net_subtotal, tax_total, grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO sales_delivery_details (
                    parent_id, idx, sales_order_detail_id, item_code, description,
                    ordered_qty, pending_qty, delivered_qty, uom, rate, tax_rate,
                    warehouse, line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if against_order:
                    _apply_delivery_to_sales_order(
                        cursor,
                        against_order,
                        [
                            {
                                "sales_order_detail_id": line[1],
                                "item_code": line[2],
                                "delivered_qty": line[6],
                            }
                            for line in prepared_lines
                        ],
                        sign=1,
                    )
                post_date = _clean_date(payload.get("posting_date"), default_today=True)
                post_time = _clean_str(payload.get("posting_time"), "", 16)
                for line in prepared_lines:
                    stock_moves.post_stock_move(
                        cursor,
                        voucher_type="Sales Delivery",
                        voucher_no=doc_no,
                        posting_date=post_date,
                        posting_time=post_time,
                        item_code=line[2],
                        warehouse=line[10] or source_wh or "WH-MAIN",
                        qty_change=-line[6],
                        rate=line[8],
                        remarks=f"Sales Delivery to {customer_name}",
                    )
                gl_engine.post_sales_delivery_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=post_date,
                    customer_code=customer_code,
                    customer_name=customer_name,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "against_order_no": against_order,
        "date": _clean_date(payload.get("posting_date"), default_today=True),
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _create_sales_invoice(payload: dict, forced_doc_no: str | None = None) -> dict:
    """Private save handler for sales_invoice + sales_invoice_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    items = payload.get("items") or []
    valid_items = [it for it in items if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to create a Sales Invoice.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    update_stock = _clean_bool(payload.get("update_stock"))
    tax_inclusive = bool(_clean_bool(payload.get("tax_inclusive")))
    source_wh = _clean_str(payload.get("source_warehouse"), "", 100)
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
        line_net, line_tax, line_amount = _calculate_line(
            qty, rate, disc_pct, tax_rate, tax_inclusive=tax_inclusive
        )
        total_qty += qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx,
            _to_nullable_int(it.get("sales_delivery_detail_id")),
            _clean_str(it.get("item_code"), "", 100),
            _clean_str(it.get("description")),
            qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            disc_pct,
            tax_rate,
            _clean_str(it.get("income_account"), "4010", 64),
            _clean_str(it.get("warehouse"), source_wh, 100),
            line_net,
            line_tax,
            line_amount,
        ))

    reference_delivery_no = _clean_str(payload.get("reference_delivery_no"), "", 64)
    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "sales_invoice")
            cursor.execute(
                """
                INSERT INTO sales_invoice (
                    doc_no, customer_code, customer_name, reference_order_no,
                    reference_delivery_no, posting_date, payment_terms, due_date,
                    currency, debit_to_account, po_no, po_date, update_stock,
                    tax_inclusive, source_warehouse, billing_address, shipping_address,
                    terms, remarks, apply_discount_on, additional_discount_pct,
                    additional_discount_amt, total_qty, net_subtotal, tax_total,
                    rounding_adjustment, grand_total, outstanding_amount, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, customer_code, customer_name,
                    _clean_str(payload.get("reference_order_no"), "", 64),
                    reference_delivery_no,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100),
                    _clean_date(payload.get("due_date")),
                    currency,
                    _clean_str(payload.get("debit_to_account"), "1200", 64),
                    _clean_str(payload.get("po_no"), "", 100),
                    _clean_date(payload.get("po_date")),
                    update_stock,
                    1 if tax_inclusive else 0,
                    source_wh,
                    _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")),
                    _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj,
                    grand_total, grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO sales_invoice_details (
                    parent_id, idx, sales_delivery_detail_id, item_code, description,
                    qty, uom, rate, discount_pct, tax_rate, income_account, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if reference_delivery_no:
                    _apply_invoice_to_sales_delivery(
                        cursor,
                        reference_delivery_no,
                        [
                            {
                                "sales_delivery_detail_id": line[1],
                                "item_code": line[2],
                                "qty": line[4],
                            }
                            for line in prepared_lines
                        ],
                        sign=1,
                    )
                if update_stock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    for line in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Sales Invoice",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=line[2],
                            warehouse=line[10] or source_wh or "WH-MAIN",
                            qty_change=-line[4],
                            rate=line[6],
                            remarks=f"Sales Invoice (stock update) to {customer_name}",
                        )
                gl_engine.post_sales_invoice_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    customer_code=customer_code,
                    customer_name=customer_name,
                    debit_to_account=_clean_str(payload.get("debit_to_account"), "1200", 64),
                    lines=[{"income_account": ln[9], "line_net": ln[11]} for ln in prepared_lines],
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    apply_discount_on=apply_disc_on,
                    additional_discount_pct=addl_disc_pct,
                    additional_discount_amt=addl_disc_amt,
                    rounding_adjustment=rounding_adj,
                    grand_total=grand_total,
                    update_stock=bool(update_stock),
                    reference_no=_clean_str(payload.get("po_no"), "", 100),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "date": _clean_date(payload.get("posting_date"), default_today=True),
        "due_date": _clean_date(payload.get("due_date")),
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "outstanding_amount": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _create_sales_payment(payload: dict, forced_doc_no: str | None = None) -> dict:
    """Private save handler for sales_payment + sales_payment_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    amount_received = _to_decimal(payload.get("amount_received"))
    if amount_received <= 0:
        raise ValueError("Amount Received must be greater than 0.")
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

                # If the invoice exists in MySQL, lock and validate against live balance
                cursor.execute(
                    "SELECT id, grand_total, outstanding_amount, due_date FROM sales_invoice WHERE doc_no = %s FOR UPDATE",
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
                        new_outstanding = (outstanding_amt - alloc_amt).quantize(_TWO_DP)
                        cursor.execute(
                            "UPDATE sales_invoice SET outstanding_amount = %s WHERE id = %s",
                            [new_outstanding, live_inv[0]],
                        )
                elif alloc_amt > outstanding_amt and outstanding_amt > 0:
                    raise ValueError(
                        f"Allocated amount ({alloc_amt}) exceeds outstanding ({outstanding_amt}) for {ref_doc_no}."
                    )

                total_allocated += alloc_amt
                prepared_lines.append((
                    idx,
                    _clean_str(row.get("reference_type"), "Sales Invoice", 64),
                    ref_doc_no,
                    due_date,
                    total_amt,
                    outstanding_amt,
                    alloc_amt,
                ))

            unallocated = (amount_received - total_allocated - write_off_amount).quantize(_TWO_DP)
            if unallocated < 0:
                raise ValueError("Total allocated + write-off cannot exceed Amount Received.")

            doc_no = forced_doc_no or _next_doc_no(cursor, "sales_payment")
            cursor.execute(
                """
                INSERT INTO sales_payment (
                    doc_no, customer_code, customer_name, payment_type,
                    posting_date, mode_of_payment, currency, paid_from_account,
                    paid_to_account, amount_received, reference_no, reference_date,
                    write_off_amount, total_allocated, unallocated_amount,
                    remarks, status
                ) VALUES (
                    %s, %s, %s, 'Receive', %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, customer_code, customer_name,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64),
                    currency,
                    _clean_str(payload.get("paid_from_account"), "1200", 64),
                    _clean_str(payload.get("paid_to_account"), "1020", 64),
                    amount_received,
                    _clean_str(payload.get("reference_no"), "", 120),
                    _clean_date(payload.get("reference_date")),
                    write_off_amount,
                    total_allocated,
                    unallocated,
                    _clean_str(payload.get("remarks")),
                    doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            if prepared_lines:
                cursor.executemany(
                    """
                    INSERT INTO sales_payment_details (
                        parent_id, idx, reference_type, reference_doc_no,
                        due_date, total_amount, outstanding_amount, allocated_amount
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *line) for line in prepared_lines],
                )
            if doc_status == "Submitted":
                gl_engine.post_sales_payment_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    customer_code=customer_code,
                    customer_name=customer_name,
                    paid_from_account=_clean_str(payload.get("paid_from_account"), "1200", 64),
                    paid_to_account=_clean_str(payload.get("paid_to_account"), "1020", 64),
                    amount_received=amount_received,
                    write_off_amount=write_off_amount,
                    currency=currency,
                    mode_of_payment=_clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64),
                    reference_no=_clean_str(payload.get("reference_no"), "", 120),
                    reference_date=_clean_date(payload.get("reference_date")),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "date": _clean_date(payload.get("posting_date"), default_today=True),
        "mode_of_payment": _clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64),
        "amount_received": str(amount_received),
        "total_allocated": str(total_allocated),
        "unallocated_amount": str(unallocated),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _create_sales_return(payload: dict, forced_doc_no: str | None = None) -> dict:
    """Private save handler for sales_return + sales_return_details (audit-safe negative reversals)."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    return_against = _clean_str(payload.get("return_against_no"), "", 64)
    if not return_against:
        raise ValueError("Return Against (original Invoice No) is required.")

    items = payload.get("items") or []
    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    restock = _clean_bool(payload.get("restock_inventory", True))

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")

    for idx, it in enumerate(items, start=1):
        item_code = _clean_str(it.get("item_code"), "", 100)
        return_qty = _to_decimal(it.get("return_qty", it.get("qty")), "0", _FOUR_DP)
        if not item_code or return_qty <= 0:
            continue
        original_qty = _to_decimal(it.get("original_qty"), "0", _FOUR_DP)
        returnable_qty = _to_decimal(it.get("returnable_qty", original_qty), "0", _FOUR_DP)
        if returnable_qty > 0 and return_qty > returnable_qty:
            raise ValueError(
                f"Return Qty ({return_qty}) for {item_code} exceeds returnable qty ({returnable_qty})."
            )

        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        pos_net, pos_tax, pos_amount = _calculate_line(return_qty, rate, Decimal("0.00"), tax_rate)

        # Store as immutable reversing negative entries
        neg_qty = -return_qty
        neg_net = -pos_net
        neg_tax = -pos_tax
        neg_amount = -pos_amount

        total_qty += neg_qty
        net_subtotal += neg_net
        tax_total += neg_tax
        prepared_lines.append((
            idx,
            _to_nullable_int(it.get("sales_invoice_detail_id")),
            item_code,
            _clean_str(it.get("description")),
            original_qty,
            returnable_qty,
            neg_qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            tax_rate,
            neg_net,
            neg_tax,
            neg_amount,
        ))

    if not prepared_lines:
        raise ValueError("Enter a Return Qty greater than 0 for at least one item.")

    grand_total = (net_subtotal + tax_total).quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(_TWO_DP)

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "sales_return")
            cursor.execute(
                """
                INSERT INTO sales_return (
                    doc_no, customer_code, customer_name, return_against_no,
                    posting_date, return_reason, currency, restock_inventory,
                    return_warehouse, remarks, total_qty, net_subtotal,
                    tax_total, grand_total, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, customer_code, customer_name, return_against,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("return_reason"), "Damaged Goods", 120),
                    currency, restock,
                    _clean_str(payload.get("return_warehouse"), "", 100),
                    _clean_str(payload.get("remarks")),
                    total_qty, net_subtotal, tax_total, grand_total, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO sales_return_details (
                    parent_id, idx, sales_invoice_detail_id, item_code, description,
                    original_qty, returnable_qty, return_qty, uom, rate, tax_rate,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if return_against:
                    _apply_return_to_sales_invoice(
                        cursor,
                        return_against,
                        [
                            {
                                "sales_invoice_detail_id": line[1],
                                "item_code": line[2],
                                "return_qty": line[6],
                            }
                            for line in prepared_lines
                        ],
                        sign=1,
                    )
                if restock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    ret_wh = _clean_str(payload.get("return_warehouse"), "", 100) or "WH-RETURN"
                    for line in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Sales Return",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=line[2],
                            warehouse=ret_wh,
                            qty_change=abs(line[6]),
                            rate=line[8],
                            remarks=f"Sales Return restock from {customer_name}",
                        )
                gl_engine.post_sales_return_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    customer_code=customer_code,
                    customer_name=customer_name,
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    grand_total=grand_total,
                    restock_inventory=bool(restock),
                    reference_no=return_against,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "return_against_no": return_against,
        "date": _clean_date(payload.get("posting_date"), default_today=True),
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


# ============================================================================
# 3B. FIVE PRIVATE UPDATE FUNCTIONS (DRAFT-ONLY, ATOMIC MASTER + DETAILS)
# ============================================================================
def _lock_draft_parent(cursor, table_name: str, doc_no: str) -> int:
    """Lock target document inside an active transaction and enforce Draft-only edits."""
    cursor.execute(
        f"SELECT id, status FROM {table_name} WHERE doc_no = %s FOR UPDATE",
        [doc_no],
    )
    row = cursor.fetchone()
    if not row:
        raise LookupError(f"Document '{doc_no}' not found.")
    parent_id, current_status = row[0], row[1]
    if current_status != "Draft":
        raise ValueError(
            f"'{doc_no}' is {current_status} and cannot be edited. Only Draft documents can be modified."
        )
    return parent_id


def _update_sales_order(doc_no: str, payload: dict) -> dict:
    """Private update handler for Draft sales_order + sales_order_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    items = payload.get("items") or []
    valid_items = [it for it in items if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to update a Sales Order.")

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
            idx,
            _clean_str(it.get("item_code"), "", 100),
            _clean_str(it.get("description")),
            _clean_date(it.get("delivery_date")),
            qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            disc_pct,
            tax_rate,
            _clean_str(it.get("warehouse"), _clean_str(payload.get("warehouse")), 100),
            line_net,
            line_tax,
            line_amount,
        ))

    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "sales_order", doc_no)
            cursor.execute(
                """
                UPDATE sales_order SET
                    customer_code = %s, customer_name = %s, order_type = %s,
                    transaction_date = %s, expected_delivery_date = %s,
                    po_no = %s, po_date = %s, warehouse = %s, currency = %s,
                    price_list = %s, contact_person = %s, payment_terms = %s,
                    billing_address = %s, shipping_address = %s, terms = %s,
                    remarks = %s, apply_discount_on = %s,
                    additional_discount_pct = %s, additional_discount_amt = %s,
                    total_qty = %s, net_subtotal = %s, tax_total = %s,
                    rounding_adjustment = %s, grand_total = %s, status = %s
                WHERE id = %s
                """,
                [
                    customer_code, customer_name,
                    _clean_str(payload.get("order_type"), "Sales", 64),
                    _clean_date(payload.get("transaction_date"), default_today=True),
                    _clean_date(payload.get("expected_delivery_date")),
                    _clean_str(payload.get("po_no"), "", 100),
                    _clean_date(payload.get("po_date")),
                    _clean_str(payload.get("warehouse"), "", 100),
                    currency,
                    _clean_str(payload.get("price_list"), "Standard Selling", 100),
                    _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100),
                    _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")),
                    _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj,
                    grand_total, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM sales_order_details WHERE parent_id = %s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO sales_order_details (
                    parent_id, idx, item_code, description, delivery_date,
                    qty, uom, rate, discount_pct, tax_rate, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _update_sales_delivery(doc_no: str, payload: dict) -> dict:
    """Private update handler for Draft sales_delivery + sales_delivery_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    items = payload.get("items") or []
    valid_items = [it for it in items if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one delivered item.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    against_order = _clean_str(payload.get("against_order_no"), "", 64)
    source_wh = _clean_str(payload.get("source_warehouse"), "", 100)

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")

    for idx, it in enumerate(valid_items, start=1):
        delivered_qty = _to_decimal(it.get("delivered_qty", it.get("qty")), "0", _FOUR_DP)
        if delivered_qty <= 0:
            raise ValueError(f"Row {idx}: Delivered Qty must be greater than 0.")
        ordered_qty = _to_decimal(it.get("ordered_qty"), "0", _FOUR_DP)
        pending_qty = _to_decimal(it.get("pending_qty"), "0", _FOUR_DP)
        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        line_net, line_tax, line_amount = _calculate_line(
            delivered_qty, rate, Decimal("0.00"), tax_rate
        )
        total_qty += delivered_qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx,
            _to_nullable_int(it.get("sales_order_detail_id")),
            _clean_str(it.get("item_code"), "", 100),
            _clean_str(it.get("description")),
            ordered_qty,
            pending_qty,
            delivered_qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            tax_rate,
            _clean_str(it.get("warehouse"), source_wh, 100),
            line_net,
            line_tax,
            line_amount,
        ))

    grand_total, _ = _calculate_doc_totals(net_subtotal, tax_total, do_round=True)

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "sales_delivery", doc_no)
            cursor.execute(
                """
                UPDATE sales_delivery SET
                    customer_code = %s, customer_name = %s, against_order_no = %s,
                    posting_date = %s, posting_time = %s, source_warehouse = %s,
                    po_no = %s, carrier = %s, tracking_no = %s, currency = %s,
                    contact_person = %s, shipping_address = %s, billing_address = %s,
                    remarks = %s, total_qty = %s, net_subtotal = %s,
                    tax_total = %s, grand_total = %s, status = %s
                WHERE id = %s
                """,
                [
                    customer_code, customer_name, against_order,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("posting_time"), "", 16),
                    source_wh,
                    _clean_str(payload.get("po_no"), "", 100),
                    _clean_str(payload.get("carrier"), "", 150),
                    _clean_str(payload.get("tracking_no"), "", 150),
                    currency,
                    _clean_str(payload.get("contact_person"), "", 150),
                    _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("remarks")),
                    total_qty, net_subtotal, tax_total, grand_total, doc_status,
                    parent_id,
                ],
            )
            cursor.execute("DELETE FROM sales_delivery_details WHERE parent_id = %s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO sales_delivery_details (
                    parent_id, idx, sales_order_detail_id, item_code, description,
                    ordered_qty, pending_qty, delivered_qty, uom, rate, tax_rate,
                    warehouse, line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if against_order:
                    _apply_delivery_to_sales_order(
                        cursor,
                        against_order,
                        [
                            {
                                "sales_order_detail_id": line[1],
                                "item_code": line[2],
                                "delivered_qty": line[6],
                            }
                            for line in prepared_lines
                        ],
                        sign=1,
                    )
                post_date = _clean_date(payload.get("posting_date"), default_today=True)
                post_time = _clean_str(payload.get("posting_time"), "", 16)
                for line in prepared_lines:
                    stock_moves.post_stock_move(
                        cursor,
                        voucher_type="Sales Delivery",
                        voucher_no=doc_no,
                        posting_date=post_date,
                        posting_time=post_time,
                        item_code=line[2],
                        warehouse=line[10] or source_wh or "WH-MAIN",
                        qty_change=-line[6],
                        rate=line[8],
                        remarks=f"Sales Delivery to {customer_name}",
                    )
                gl_engine.post_sales_delivery_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=post_date,
                    customer_code=customer_code,
                    customer_name=customer_name,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "against_order_no": against_order,
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _update_sales_invoice(doc_no: str, payload: dict) -> dict:
    """Private update handler for Draft sales_invoice + sales_invoice_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    items = payload.get("items") or []
    valid_items = [it for it in items if _clean_str(it.get("item_code"))]
    if not valid_items:
        raise ValueError("Add at least one item to update a Sales Invoice.")

    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    update_stock = _clean_bool(payload.get("update_stock"))
    tax_inclusive = bool(_clean_bool(payload.get("tax_inclusive")))
    source_wh = _clean_str(payload.get("source_warehouse"), "", 100)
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
        line_net, line_tax, line_amount = _calculate_line(
            qty, rate, disc_pct, tax_rate, tax_inclusive=tax_inclusive
        )
        total_qty += qty
        net_subtotal += line_net
        tax_total += line_tax
        prepared_lines.append((
            idx,
            _to_nullable_int(it.get("sales_delivery_detail_id")),
            _clean_str(it.get("item_code"), "", 100),
            _clean_str(it.get("description")),
            qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            disc_pct,
            tax_rate,
            _clean_str(it.get("income_account"), "4010", 64),
            _clean_str(it.get("warehouse"), source_wh, 100),
            line_net,
            line_tax,
            line_amount,
        ))

    reference_delivery_no = _clean_str(payload.get("reference_delivery_no"), "", 64)
    grand_total, rounding_adj = _calculate_doc_totals(
        net_subtotal, tax_total, apply_disc_on, addl_disc_pct, addl_disc_amt, do_round=True
    )

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "sales_invoice", doc_no)
            cursor.execute(
                """
                UPDATE sales_invoice SET
                    customer_code = %s, customer_name = %s, reference_order_no = %s,
                    reference_delivery_no = %s, posting_date = %s, payment_terms = %s,
                    due_date = %s, currency = %s, debit_to_account = %s, po_no = %s,
                    po_date = %s, update_stock = %s, tax_inclusive = %s,
                    source_warehouse = %s, billing_address = %s, shipping_address = %s,
                    terms = %s, remarks = %s, apply_discount_on = %s,
                    additional_discount_pct = %s, additional_discount_amt = %s,
                    total_qty = %s, net_subtotal = %s, tax_total = %s,
                    rounding_adjustment = %s, grand_total = %s,
                    outstanding_amount = %s, status = %s
                WHERE id = %s
                """,
                [
                    customer_code, customer_name,
                    _clean_str(payload.get("reference_order_no"), "", 64),
                    reference_delivery_no,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("payment_terms"), "Net 30", 100),
                    _clean_date(payload.get("due_date")),
                    currency,
                    _clean_str(payload.get("debit_to_account"), "1200", 64),
                    _clean_str(payload.get("po_no"), "", 100),
                    _clean_date(payload.get("po_date")),
                    update_stock,
                    1 if tax_inclusive else 0,
                    source_wh,
                    _clean_str(payload.get("billing_address")),
                    _clean_str(payload.get("shipping_address")),
                    _clean_str(payload.get("terms")),
                    _clean_str(payload.get("remarks")),
                    apply_disc_on, addl_disc_pct, addl_disc_amt,
                    total_qty, net_subtotal, tax_total, rounding_adj,
                    grand_total, grand_total, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM sales_invoice_details WHERE parent_id = %s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO sales_invoice_details (
                    parent_id, idx, sales_delivery_detail_id, item_code, description,
                    qty, uom, rate, discount_pct, tax_rate, income_account, warehouse,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if reference_delivery_no:
                    _apply_invoice_to_sales_delivery(
                        cursor,
                        reference_delivery_no,
                        [
                            {
                                "sales_delivery_detail_id": line[1],
                                "item_code": line[2],
                                "qty": line[4],
                            }
                            for line in prepared_lines
                        ],
                        sign=1,
                    )
                if update_stock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    for line in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Sales Invoice",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=line[2],
                            warehouse=line[10] or source_wh or "WH-MAIN",
                            qty_change=-line[4],
                            rate=line[6],
                            remarks=f"Sales Invoice (stock update) to {customer_name}",
                        )
                gl_engine.post_sales_invoice_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    customer_code=customer_code,
                    customer_name=customer_name,
                    debit_to_account=_clean_str(payload.get("debit_to_account"), "1200", 64),
                    lines=[{"income_account": ln[9], "line_net": ln[11]} for ln in prepared_lines],
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    apply_discount_on=apply_disc_on,
                    additional_discount_pct=addl_disc_pct,
                    additional_discount_amt=addl_disc_amt,
                    rounding_adjustment=rounding_adj,
                    grand_total=grand_total,
                    update_stock=bool(update_stock),
                    reference_no=_clean_str(payload.get("po_no"), "", 100),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "outstanding_amount": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _update_sales_payment(doc_no: str, payload: dict) -> dict:
    """Private update handler for Draft sales_payment + sales_payment_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    amount_received = _to_decimal(payload.get("amount_received"))
    if amount_received <= 0:
        raise ValueError("Amount Received must be greater than 0.")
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
            parent_id = _lock_draft_parent(cursor, "sales_payment", doc_no)

            for idx, row in enumerate(allocations, start=1):
                ref_doc_no = _clean_str(row.get("reference_doc_no") or row.get("invoiceNo"), "", 64)
                alloc_amt = _to_decimal(row.get("allocated_amount", row.get("allocatedAmount")))
                if not ref_doc_no or alloc_amt <= 0:
                    continue

                total_amt = _to_decimal(row.get("total_amount", row.get("totalAmount")))
                outstanding_amt = _to_decimal(row.get("outstanding_amount", row.get("outstandingAmount")))
                due_date = _clean_date(row.get("due_date", row.get("dueDate")))

                cursor.execute(
                    "SELECT id, grand_total, outstanding_amount, due_date FROM sales_invoice WHERE doc_no = %s FOR UPDATE",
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
                        new_outstanding = (outstanding_amt - alloc_amt).quantize(_TWO_DP)
                        cursor.execute(
                            "UPDATE sales_invoice SET outstanding_amount = %s WHERE id = %s",
                            [new_outstanding, live_inv[0]],
                        )
                elif alloc_amt > outstanding_amt and outstanding_amt > 0:
                    raise ValueError(
                        f"Allocated amount ({alloc_amt}) exceeds outstanding ({outstanding_amt}) for {ref_doc_no}."
                    )

                total_allocated += alloc_amt
                prepared_lines.append((
                    idx,
                    _clean_str(row.get("reference_type"), "Sales Invoice", 64),
                    ref_doc_no,
                    due_date,
                    total_amt,
                    outstanding_amt,
                    alloc_amt,
                ))

            unallocated = (amount_received - total_allocated - write_off_amount).quantize(_TWO_DP)
            if unallocated < 0:
                raise ValueError("Total allocated + write-off cannot exceed Amount Received.")

            cursor.execute(
                """
                UPDATE sales_payment SET
                    customer_code = %s, customer_name = %s, posting_date = %s,
                    mode_of_payment = %s, currency = %s, paid_from_account = %s,
                    paid_to_account = %s, amount_received = %s, reference_no = %s,
                    reference_date = %s, write_off_amount = %s,
                    total_allocated = %s, unallocated_amount = %s,
                    remarks = %s, status = %s
                WHERE id = %s
                """,
                [
                    customer_code, customer_name,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64),
                    currency,
                    _clean_str(payload.get("paid_from_account"), "1200", 64),
                    _clean_str(payload.get("paid_to_account"), "1020", 64),
                    amount_received,
                    _clean_str(payload.get("reference_no"), "", 120),
                    _clean_date(payload.get("reference_date")),
                    write_off_amount,
                    total_allocated,
                    unallocated,
                    _clean_str(payload.get("remarks")),
                    doc_status,
                    parent_id,
                ],
            )
            cursor.execute("DELETE FROM sales_payment_details WHERE parent_id = %s", [parent_id])
            if prepared_lines:
                cursor.executemany(
                    """
                    INSERT INTO sales_payment_details (
                        parent_id, idx, reference_type, reference_doc_no,
                        due_date, total_amount, outstanding_amount, allocated_amount
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *line) for line in prepared_lines],
                )
            if doc_status == "Submitted":
                gl_engine.post_sales_payment_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    customer_code=customer_code,
                    customer_name=customer_name,
                    paid_from_account=_clean_str(payload.get("paid_from_account"), "1200", 64),
                    paid_to_account=_clean_str(payload.get("paid_to_account"), "1020", 64),
                    amount_received=amount_received,
                    write_off_amount=write_off_amount,
                    currency=currency,
                    mode_of_payment=_clean_str(payload.get("mode_of_payment"), "Bank Transfer", 64),
                    reference_no=_clean_str(payload.get("reference_no"), "", 120),
                    reference_date=_clean_date(payload.get("reference_date")),
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "amount_received": str(amount_received),
        "total_allocated": str(total_allocated),
        "unallocated_amount": str(unallocated),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


def _update_sales_return(doc_no: str, payload: dict) -> dict:
    """Private update handler for Draft sales_return + sales_return_details."""
    ensure_sales_tables()
    customer_code, customer_name = _validate_customer(payload)
    return_against = _clean_str(payload.get("return_against_no"), "", 64)
    if not return_against:
        raise ValueError("Return Against (original Invoice No) is required.")

    items = payload.get("items") or []
    doc_status = _clean_status(payload.get("status"))
    currency = _clean_str(payload.get("currency"), "INR", 16)
    restock = _clean_bool(payload.get("restock_inventory", True))

    prepared_lines = []
    total_qty = Decimal("0.0000")
    net_subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")

    for idx, it in enumerate(items, start=1):
        item_code = _clean_str(it.get("item_code"), "", 100)
        return_qty = _to_decimal(it.get("return_qty", it.get("qty")), "0", _FOUR_DP)
        if not item_code or return_qty <= 0:
            continue
        original_qty = _to_decimal(it.get("original_qty"), "0", _FOUR_DP)
        returnable_qty = _to_decimal(it.get("returnable_qty", original_qty), "0", _FOUR_DP)
        if returnable_qty > 0 and return_qty > returnable_qty:
            raise ValueError(
                f"Return Qty ({return_qty}) for {item_code} exceeds returnable qty ({returnable_qty})."
            )

        rate = _to_decimal(it.get("rate"))
        tax_rate = _to_decimal(it.get("tax_rate"))
        pos_net, pos_tax, pos_amount = _calculate_line(return_qty, rate, Decimal("0.00"), tax_rate)

        neg_qty = -return_qty
        neg_net = -pos_net
        neg_tax = -pos_tax
        neg_amount = -pos_amount

        total_qty += neg_qty
        net_subtotal += neg_net
        tax_total += neg_tax
        prepared_lines.append((
            idx,
            _to_nullable_int(it.get("sales_invoice_detail_id")),
            item_code,
            _clean_str(it.get("description")),
            original_qty,
            returnable_qty,
            neg_qty,
            _clean_str(it.get("uom"), "Nos", 32),
            rate,
            tax_rate,
            neg_net,
            neg_tax,
            neg_amount,
        ))

    if not prepared_lines:
        raise ValueError("Enter a Return Qty greater than 0 for at least one item.")

    grand_total = (net_subtotal + tax_total).quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(_TWO_DP)

    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft_parent(cursor, "sales_return", doc_no)
            cursor.execute(
                """
                UPDATE sales_return SET
                    customer_code = %s, customer_name = %s, return_against_no = %s,
                    posting_date = %s, return_reason = %s, currency = %s,
                    restock_inventory = %s, return_warehouse = %s, remarks = %s,
                    total_qty = %s, net_subtotal = %s, tax_total = %s,
                    grand_total = %s, status = %s
                WHERE id = %s
                """,
                [
                    customer_code, customer_name, return_against,
                    _clean_date(payload.get("posting_date"), default_today=True),
                    _clean_str(payload.get("return_reason"), "Damaged Goods", 120),
                    currency, restock,
                    _clean_str(payload.get("return_warehouse"), "", 100),
                    _clean_str(payload.get("remarks")),
                    total_qty, net_subtotal, tax_total, grand_total, doc_status,
                    parent_id,
                ],
            )
            cursor.execute("DELETE FROM sales_return_details WHERE parent_id = %s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO sales_return_details (
                    parent_id, idx, sales_invoice_detail_id, item_code, description,
                    original_qty, returnable_qty, return_qty, uom, rate, tax_rate,
                    line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *line) for line in prepared_lines],
            )
            if doc_status == "Submitted":
                if return_against:
                    _apply_return_to_sales_invoice(
                        cursor,
                        return_against,
                        [
                            {
                                "sales_invoice_detail_id": line[1],
                                "item_code": line[2],
                                "return_qty": line[6],
                            }
                            for line in prepared_lines
                        ],
                        sign=1,
                    )
                if restock:
                    post_date = _clean_date(payload.get("posting_date"), default_today=True)
                    ret_wh = _clean_str(payload.get("return_warehouse"), "", 100) or "WH-RETURN"
                    for line in prepared_lines:
                        stock_moves.post_stock_move(
                            cursor,
                            voucher_type="Sales Return",
                            voucher_no=doc_no,
                            posting_date=post_date,
                            item_code=line[2],
                            warehouse=ret_wh,
                            qty_change=abs(line[6]),
                            rate=line[8],
                            remarks=f"Sales Return restock from {customer_name}",
                        )
                gl_engine.post_sales_return_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=_clean_date(payload.get("posting_date"), default_today=True),
                    customer_code=customer_code,
                    customer_name=customer_name,
                    net_subtotal=net_subtotal,
                    tax_total=tax_total,
                    grand_total=grand_total,
                    restock_inventory=bool(restock),
                    reference_no=return_against,
                    remarks=_clean_str(payload.get("remarks")),
                )

    return {
        "id": parent_id,
        "doc_no": doc_no,
        "customer_name": customer_name,
        "return_against_no": return_against,
        "total_qty": str(total_qty),
        "grand_total": str(grand_total),
        "currency": currency,
        "status": doc_status,
        "details_count": len(prepared_lines),
    }


# ============================================================================
# 4. GENERIC READ HELPERS
# ============================================================================
def _list_sales_documents(table_name: str, date_col: str, params=None) -> dict:
    import pagination
    ensure_sales_tables()
    details_table, _ = _ALLOWED_TABLES[table_name]
    limit, offset = pagination.parse_pagination(params, allow_all=True)
    clauses, args = [], []
    st = pagination.clean_status(params)
    if st:
        clauses.append("m.status = %s")
        args.append(st)
    q = pagination.clean_search(params)
    if q:
        like = pagination.make_like(q)
        clauses.append("(m.doc_no LIKE %s OR m.customer_name LIKE %s OR m.customer_code LIKE %s)")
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


def _get_sales_document(table_name: str, doc_no: str) -> dict | None:
    ensure_sales_tables()
    details_table, _ = _ALLOWED_TABLES[table_name]
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT * FROM {table_name} WHERE doc_no = %s LIMIT 1", [doc_no])
        masters = _rows_to_dicts(cursor)
        if not masters:
            return None
        doc = masters[0]
        cursor.execute(
            f"SELECT * FROM {details_table} WHERE parent_id = %s ORDER BY idx ASC",
            [doc["id"]],
        )
        doc["details"] = _rows_to_dicts(cursor)
        if table_name == "sales_order":
            for line in doc["details"]:
                ordered = Decimal(str(line.get("qty") or 0))
                received = Decimal(str(line.get("qty_received") or 0))
                line["remaining_qty"] = str(max(Decimal("0.0000"), ordered - received))
                line["over_qty"] = str(max(Decimal("0.0000"), received - ordered))
        elif table_name == "sales_delivery":
            for line in doc["details"]:
                delivered = Decimal(str(line.get("delivered_qty") or 0))
                invoiced = Decimal(str(line.get("qty_invoiced") or 0))
                line["remaining_qty"] = str(max(Decimal("0.0000"), delivered - invoiced))
                line["over_qty"] = str(max(Decimal("0.0000"), invoiced - delivered))
        elif table_name == "sales_invoice":
            for line in doc["details"]:
                billed = Decimal(str(line.get("qty") or 0))
                returned = Decimal(str(line.get("qty_returned") or 0))
                line["remaining_return_qty"] = str(max(Decimal("0.0000"), billed - returned))
    doc["revision_chain"] = revision_engine.fetch_revision_chain(table_name, doc_no)
    return doc


# ============================================================================
# 3C. CANCEL & REVISE SAFEGUARDS (/1, /2, /3 REVISIONS FOR SUBMITTED ENTRIES)
# ============================================================================
def _check_invoice_can_cancel(cursor, old_row: dict) -> None:
    """Prevent cancelling/revising an invoice that has active Submitted payments allocated."""
    cursor.execute(
        """
        SELECT DISTINCT p.doc_no
        FROM sales_payment p
        INNER JOIN sales_payment_details d ON d.parent_id = p.id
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
            f"Cannot revise invoice '{old_row['doc_no']}' while active payment(s) are allocated: {joined}. "
            "Revise or cancel those payment(s) first."
        )


def _restore_invoice_balances_on_payment_cancel(cursor, old_row: dict) -> None:
    """Restore allocated amounts back to linked sales_invoice.outstanding_amount atomically."""
    cursor.execute(
        """
        SELECT reference_doc_no, allocated_amount
        FROM sales_payment_details
        WHERE parent_id = %s
        """,
        [old_row["id"]],
    )
    for ref_doc_no, alloc_amt in cursor.fetchall():
        alloc = Decimal(str(alloc_amt or 0)).quantize(_TWO_DP)
        if alloc <= 0:
            continue
        cursor.execute(
            "SELECT id, grand_total, outstanding_amount FROM sales_invoice WHERE doc_no = %s FOR UPDATE",
            [ref_doc_no],
        )
        inv = cursor.fetchone()
        if inv:
            grand_total = Decimal(str(inv[1])).quantize(_TWO_DP)
            current_out = Decimal(str(inv[2])).quantize(_TWO_DP)
            restored = min(grand_total, (current_out + alloc).quantize(_TWO_DP))
            cursor.execute(
                "UPDATE sales_invoice SET outstanding_amount = %s WHERE id = %s",
                [restored, inv[0]],
            )


def _amend_sales_order(old_doc_no: str, payload: dict) -> dict:
    ensure_sales_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)
    return revision_engine.revise_submitted_record(
        "sales_order", old_doc_no, payload, _create_sales_order, reason=reason
    )


def _amend_sales_delivery(old_doc_no: str, payload: dict) -> dict:
    ensure_sales_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _reverse_delivery_from_sales_order(cursor, old_row)
        stock_moves.reverse_voucher_stock_moves(cursor, "Sales Delivery", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "Sales Delivery", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "sales_delivery",
        old_doc_no,
        payload,
        _create_sales_delivery,
        reason=reason,
        on_cancel_hook=_on_cancel,
    )


def _amend_sales_invoice(old_doc_no: str, payload: dict) -> dict:
    ensure_sales_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _reverse_invoice_from_sales_delivery(cursor, old_row)
        stock_moves.reverse_voucher_stock_moves(cursor, "Sales Invoice", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "Sales Invoice", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "sales_invoice",
        old_doc_no,
        payload,
        _create_sales_invoice,
        reason=reason,
        pre_cancel_hook=_check_invoice_can_cancel,
        on_cancel_hook=_on_cancel,
    )


def _amend_sales_payment(old_doc_no: str, payload: dict) -> dict:
    ensure_sales_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _restore_invoice_balances_on_payment_cancel(cursor, old_row)
        gl_engine.reverse_voucher_gl_entries(cursor, "Sales Payment", old_row["doc_no"], reason)
        gl_engine.cancel_synced_bank_transactions(cursor, "Sales Payment", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "sales_payment",
        old_doc_no,
        payload,
        _create_sales_payment,
        reason=reason,
        on_cancel_hook=_on_cancel,
    )


def _amend_sales_return(old_doc_no: str, payload: dict) -> dict:
    ensure_sales_tables()
    reason = _clean_str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        _reverse_return_from_sales_invoice(cursor, old_row)
        stock_moves.reverse_voucher_stock_moves(cursor, "Sales Return", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "Sales Return", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "sales_return",
        old_doc_no,
        payload,
        _create_sales_return,
        reason=reason,
        on_cancel_hook=_on_cancel,
    )


# ============================================================================
# 5. PUBLIC DRF API ENDPOINTS (THIN WRAPPERS OVER PRIVATE SAVE FUNCTIONS)
# ============================================================================
def _handle_create(creator_fn, payload):
    try:
        data = creator_fn(payload or {})
        return Response(data, status=http_status.HTTP_201_CREATED)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _handle_list(table_name: str, date_col: str, params=None):
    try:
        return Response(_list_sales_documents(table_name, date_col, params))
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _handle_detail(table_name: str, doc_no: str):
    try:
        doc = _get_sales_document(table_name, doc_no)
        if not doc:
            return Response({"error": "Document not found."}, status=http_status.HTTP_404_NOT_FOUND)
        return Response(doc)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


def _handle_update(updater_fn, doc_no: str, payload):
    try:
        data = updater_fn(doc_no, payload or {})
        return Response(data, status=http_status.HTTP_200_OK)
    except LookupError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_404_NOT_FOUND)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["GET", "POST"])
def sales_orders_view(request):
    if request.method == "POST":
        return _handle_create(_create_sales_order, request.data)
    return _handle_list("sales_order", "transaction_date", request.query_params)


@api_view(["GET", "PUT"])
def sales_order_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _handle_update(_update_sales_order, doc_no, request.data)
    return _handle_detail("sales_order", doc_no)


@api_view(["GET", "POST"])
def sales_deliveries_view(request):
    if request.method == "POST":
        return _handle_create(_create_sales_delivery, request.data)
    return _handle_list("sales_delivery", "posting_date", request.query_params)


@api_view(["GET", "PUT"])
def sales_delivery_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _handle_update(_update_sales_delivery, doc_no, request.data)
    return _handle_detail("sales_delivery", doc_no)


@api_view(["GET", "POST"])
def sales_invoices_view(request):
    if request.method == "POST":
        return _handle_create(_create_sales_invoice, request.data)
    return _handle_list("sales_invoice", "posting_date", request.query_params)


@api_view(["GET", "PUT"])
def sales_invoice_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _handle_update(_update_sales_invoice, doc_no, request.data)
    return _handle_detail("sales_invoice", doc_no)


@api_view(["GET", "POST"])
def sales_payments_view(request):
    if request.method == "POST":
        return _handle_create(_create_sales_payment, request.data)
    return _handle_list("sales_payment", "posting_date", request.query_params)


@api_view(["GET", "PUT"])
def sales_payment_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _handle_update(_update_sales_payment, doc_no, request.data)
    return _handle_detail("sales_payment", doc_no)


@api_view(["GET", "POST"])
def sales_returns_view(request):
    if request.method == "POST":
        return _handle_create(_create_sales_return, request.data)
    return _handle_list("sales_return", "posting_date", request.query_params)


@api_view(["GET", "PUT"])
def sales_return_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _handle_update(_update_sales_return, doc_no, request.data)
    return _handle_detail("sales_return", doc_no)


def _handle_amend(amender_fn, doc_no: str, payload):
    try:
        data = amender_fn(doc_no, payload or {})
        return Response(data, status=http_status.HTTP_201_CREATED)
    except LookupError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_404_NOT_FOUND)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["POST"])
def sales_order_amend_view(request, doc_no: str):
    return _handle_amend(_amend_sales_order, doc_no, request.data)


@api_view(["POST"])
def sales_delivery_amend_view(request, doc_no: str):
    return _handle_amend(_amend_sales_delivery, doc_no, request.data)


@api_view(["POST"])
def sales_invoice_amend_view(request, doc_no: str):
    return _handle_amend(_amend_sales_invoice, doc_no, request.data)


@api_view(["POST"])
def sales_payment_amend_view(request, doc_no: str):
    return _handle_amend(_amend_sales_payment, doc_no, request.data)


@api_view(["POST"])
def sales_return_amend_view(request, doc_no: str):
    return _handle_amend(_amend_sales_return, doc_no, request.data)
