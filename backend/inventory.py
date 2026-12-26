"""
Single-file Inventory Backend Module (erp_core/backend/inventory.py)

Contains:
- Idempotent MySQL InnoDB DDL (`ensure_inventory_tables`):
    1. inventory_item
    2. inventory_adjustment / inventory_adjustment_details
    3. inventory_disposal   / inventory_disposal_details
    4. inventory_transfer   / inventory_transfer_details
    (Plus stock_moves & stock_bin via stock_moves.py)
- Private create / draft-update / amend functions reusing `revision_engine.py`
  and posting every Submitted stock movement into `stock_moves.py`.
- Public DRF endpoints for Items, Adjustments, Disposals, Transfers,
  Stock Moves, and live Stock Bins.
"""

from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from tenant_db import connection, get_current_tenant_db, tenant_atomic
from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response
import revision_engine
import stock_moves
import gl_engine

_INVENTORY_DDL = [
    """
    CREATE TABLE IF NOT EXISTS inventory_item (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        item_code VARCHAR(100) NOT NULL UNIQUE,
        item_name VARCHAR(255) NOT NULL,
        item_group VARCHAR(100) NOT NULL DEFAULT 'Products',
        description TEXT,
        base_uom VARCHAR(32) NOT NULL DEFAULT 'Nos',
        barcode VARCHAR(120) DEFAULT '',
        default_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        standard_selling_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        valuation_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        default_tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 18.00,
        opening_stock DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        reorder_level DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        valuation_method VARCHAR(32) NOT NULL DEFAULT 'Moving Average',
        income_account VARCHAR(64) DEFAULT '4010',
        expense_account VARCHAR(64) DEFAULT '5010',
        maintain_stock TINYINT(1) NOT NULL DEFAULT 1,
        allow_sales TINYINT(1) NOT NULL DEFAULT 1,
        allow_purchase TINYINT(1) NOT NULL DEFAULT 1,
        disabled TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_item_group (item_group)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS inventory_adjustment (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        adjustment_type VARCHAR(64) NOT NULL DEFAULT 'Stock Count',
        warehouse VARCHAR(100) NOT NULL DEFAULT 'WH-MAIN',
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        adjustment_account VARCHAR(64) DEFAULT '5040',
        remarks TEXT,
        total_items INT NOT NULL DEFAULT 0,
        net_qty_diff DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        total_value_diff DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_adj_date (posting_date),
        INDEX idx_adj_wh (warehouse)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS inventory_adjustment_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        warehouse VARCHAR(100) NOT NULL,
        current_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        new_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_diff DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        unit_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        value_diff DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_adjd_parent (parent_id),
        CONSTRAINT fk_adjd_parent FOREIGN KEY (parent_id)
            REFERENCES inventory_adjustment(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS inventory_disposal (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        source_warehouse VARCHAR(100) NOT NULL DEFAULT 'WH-MAIN',
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        disposal_reason VARCHAR(120) NOT NULL DEFAULT 'Damaged',
        write_off_account VARCHAR(64) DEFAULT '5050',
        approved_by VARCHAR(150) DEFAULT '',
        remarks TEXT,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        total_value DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_dsp_date (posting_date),
        INDEX idx_dsp_wh (source_warehouse)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS inventory_disposal_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        warehouse VARCHAR(100) NOT NULL,
        available_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        dispose_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        unit_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        loss_value DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_dspd_parent (parent_id),
        CONSTRAINT fk_dspd_parent FOREIGN KEY (parent_id)
            REFERENCES inventory_disposal(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS inventory_transfer (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        source_warehouse VARCHAR(100) NOT NULL,
        target_warehouse VARCHAR(100) NOT NULL,
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        carrier VARCHAR(150) DEFAULT '',
        remarks TEXT,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        total_value DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_trf_date (posting_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS inventory_transfer_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        source_warehouse VARCHAR(100) NOT NULL,
        target_warehouse VARCHAR(100) NOT NULL,
        available_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        transfer_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        unit_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        transfer_value DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_trfd_parent (parent_id),
        CONSTRAINT fk_trfd_parent FOREIGN KEY (parent_id)
            REFERENCES inventory_transfer(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

_ALLOWED_DOC_TABLES = {
    "inventory_adjustment": ("inventory_adjustment_details", "STK-ADJ", "Inventory Adjustment"),
    "inventory_disposal": ("inventory_disposal_details", "STK-DSP", "Inventory Disposal"),
    "inventory_transfer": ("inventory_transfer_details", "STK-TRF", "Inventory Transfer"),
}

_TWO_DP = Decimal("0.01")
_FOUR_DP = Decimal("0.0001")
_VALID_STATUSES = {"Draft", "Submitted"}
_TABLES_READY_DBS = set()


def ensure_inventory_tables(force: bool = False) -> None:
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    with connection.cursor() as cursor:
        for ddl in _INVENTORY_DDL:
            cursor.execute(ddl)
        stock_moves.ensure_stock_tables(cursor)
        for master_table in _ALLOWED_DOC_TABLES.keys():
            revision_engine.ensure_revision_columns(cursor, master_table)
    _TABLES_READY_DBS.add(db_key)


def _dec(val, default: str = "0.00", quant: Decimal = _TWO_DP) -> Decimal:
    if val is None or val == "":
        return Decimal(default).quantize(quant, rounding=ROUND_HALF_UP)
    try:
        return Decimal(str(val)).quantize(quant, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric value: {val!r}") from exc


def _str(val, default: str = "", max_len: int | None = None) -> str:
    text = default if val is None else str(val).strip()
    return text[:max_len] if max_len else text


def _date(val) -> str:
    if val is None or str(val).strip() == "":
        return date.today().isoformat()
    return str(val).strip()[:10]


def _time(val) -> str:
    if val is None or str(val).strip() == "":
        return datetime.now().strftime("%H:%M")
    return str(val).strip()[:16]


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


def _next_doc_no(cursor, table_name: str) -> str:
    _, prefix, _ = _ALLOWED_DOC_TABLES[table_name]
    year = date.today().year
    cursor.execute(
        f"SELECT doc_no FROM {table_name} WHERE doc_no LIKE %s AND revision_no = 0 ORDER BY id DESC LIMIT 1 FOR UPDATE",
        [f"{prefix}-{year}-%"],
    )
    row = cursor.fetchone()
    seq = 1
    if row:
        try:
            seq = int(str(row[0]).split("-")[-1]) + 1
        except (ValueError, IndexError):
            seq = 1
    return f"{prefix}-{year}-{seq:04d}"


def _lock_draft(cursor, table_name: str, doc_no: str) -> int:
    cursor.execute(f"SELECT id, status FROM {table_name} WHERE doc_no = %s FOR UPDATE", [doc_no])
    row = cursor.fetchone()
    if not row:
        raise LookupError(f"Document '{doc_no}' not found.")
    if row[1] != "Draft":
        raise ValueError(f"'{doc_no}' is {row[1]} and cannot be edited directly. Only Draft documents can be modified.")
    return row[0]


# ============================================================================
# 1. ITEM MASTER (CREATE / UPDATE / LIST / DETAIL)
# ============================================================================
def _create_item(payload: dict) -> dict:
    ensure_inventory_tables()
    item_code = _str(payload.get("item_code"), "", 100)
    item_name = _str(payload.get("item_name"), "", 255)
    if not item_code or not item_name:
        raise ValueError("Item Code and Item Name are required.")

    opening_stock = _dec(payload.get("opening_stock"), "0", _FOUR_DP)
    valuation_rate = _dec(payload.get("valuation_rate"))
    default_wh = _str(payload.get("default_warehouse"), "WH-MAIN", 100)
    maintain_stock = _bool(payload.get("maintain_stock", True))

    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM inventory_item WHERE item_code = %s", [item_code])
            if cursor.fetchone():
                raise ValueError(f"Item Code '{item_code}' already exists.")
            cursor.execute(
                """
                INSERT INTO inventory_item (
                    item_code, item_name, item_group, description, base_uom, barcode,
                    default_warehouse, standard_selling_rate, valuation_rate, default_tax_rate,
                    opening_stock, reorder_level, valuation_method, income_account, expense_account,
                    maintain_stock, allow_sales, allow_purchase, disabled
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    item_code, item_name, _str(payload.get("item_group"), "Products", 100),
                    _str(payload.get("description")), _str(payload.get("base_uom"), "Nos", 32),
                    _str(payload.get("barcode"), "", 120), default_wh,
                    _dec(payload.get("standard_selling_rate")), valuation_rate,
                    _dec(payload.get("default_tax_rate"), "18.00"), opening_stock,
                    _dec(payload.get("reorder_level"), "0", _FOUR_DP),
                    _str(payload.get("valuation_method"), "Moving Average", 32),
                    _str(payload.get("income_account"), "4010", 64),
                    _str(payload.get("expense_account"), "5010", 64),
                    maintain_stock, _bool(payload.get("allow_sales", True)),
                    _bool(payload.get("allow_purchase", True)), _bool(payload.get("disabled", False)),
                ],
            )
            item_id = cursor.lastrowid
            if maintain_stock and opening_stock > 0:
                stock_moves.post_stock_move(
                    cursor,
                    voucher_type="Opening Stock",
                    voucher_no=item_code,
                    posting_date=date.today().isoformat(),
                    item_code=item_code,
                    warehouse=default_wh,
                    qty_change=opening_stock,
                    rate=valuation_rate,
                    remarks=f"Opening stock for {item_name}",
                )
                gl_engine.post_opening_stock_gl(
                    cursor,
                    item_code=item_code,
                    posting_date=date.today().isoformat(),
                    value=(opening_stock * valuation_rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP),
                    remarks=f"Opening stock for {item_name}",
                )

    return {"id": item_id, "item_code": item_code, "item_name": item_name, "opening_stock": str(opening_stock)}


def _update_item(item_code: str, payload: dict) -> dict:
    ensure_inventory_tables()
    item_name = _str(payload.get("item_name"), "", 255)
    if not item_name:
        raise ValueError("Item Name is required.")
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM inventory_item WHERE item_code = %s FOR UPDATE", [item_code])
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Item '{item_code}' not found.")
            cursor.execute(
                """
                UPDATE inventory_item SET
                    item_name=%s, item_group=%s, description=%s, base_uom=%s, barcode=%s,
                    default_warehouse=%s, standard_selling_rate=%s, valuation_rate=%s,
                    default_tax_rate=%s, reorder_level=%s, valuation_method=%s,
                    income_account=%s, expense_account=%s, maintain_stock=%s,
                    allow_sales=%s, allow_purchase=%s, disabled=%s
                WHERE id=%s
                """,
                [
                    item_name, _str(payload.get("item_group"), "Products", 100),
                    _str(payload.get("description")), _str(payload.get("base_uom"), "Nos", 32),
                    _str(payload.get("barcode"), "", 120), _str(payload.get("default_warehouse"), "WH-MAIN", 100),
                    _dec(payload.get("standard_selling_rate")), _dec(payload.get("valuation_rate")),
                    _dec(payload.get("default_tax_rate"), "18.00"), _dec(payload.get("reorder_level"), "0", _FOUR_DP),
                    _str(payload.get("valuation_method"), "Moving Average", 32),
                    _str(payload.get("income_account"), "4010", 64), _str(payload.get("expense_account"), "5010", 64),
                    _bool(payload.get("maintain_stock", True)), _bool(payload.get("allow_sales", True)),
                    _bool(payload.get("allow_purchase", True)), _bool(payload.get("disabled", False)),
                    row[0],
                ],
            )
    return {"id": row[0], "item_code": item_code, "item_name": item_name}


# ============================================================================
# 2. STOCK ADJUSTMENT (CREATE / UPDATE / AMEND)
# ============================================================================
def _prepare_adjustment(payload: dict):
    items = [it for it in (payload.get("items") or []) if _str(it.get("item_code"))]
    if not items:
        raise ValueError("Add at least one item for stock adjustment.")
    header_wh = _str(payload.get("warehouse"), "WH-MAIN", 100)
    lines = []
    net_diff = Decimal("0.0000")
    total_val = Decimal("0.00")
    for idx, it in enumerate(items, start=1):
        curr = _dec(it.get("current_qty"), "0", _FOUR_DP)
        new = _dec(it.get("new_qty"), "0", _FOUR_DP)
        if new < 0:
            raise ValueError(f"Row {idx}: New Qty cannot be negative.")
        diff = (new - curr).quantize(_FOUR_DP, rounding=ROUND_HALF_UP)
        rate = _dec(it.get("unit_rate", it.get("rate")))
        val_diff = (diff * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        net_diff += diff
        total_val += val_diff
        lines.append((
            idx, _str(it.get("item_code"), "", 100), _str(it.get("description")),
            _str(it.get("warehouse"), header_wh, 100), curr, new, diff,
            _str(it.get("uom"), "Nos", 32), rate, val_diff,
        ))
    return lines, net_diff, total_val


def _post_adjustment_moves(cursor, doc_no, p_date, p_time, lines, remarks=""):
    for line in lines:
        _, item_code, _, wh, _, _, diff, _, rate, _ = line
        if diff != 0:
            stock_moves.post_stock_move(
                cursor, voucher_type="Inventory Adjustment", voucher_no=doc_no,
                posting_date=p_date, posting_time=p_time, item_code=item_code,
                warehouse=wh, qty_change=diff, rate=rate, remarks=remarks or "Stock adjustment",
            )


def _create_adjustment(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_inventory_tables()
    lines, net_diff, total_val = _prepare_adjustment(payload)
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    remarks = _str(payload.get("remarks"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "inventory_adjustment")
            cursor.execute(
                """
                INSERT INTO inventory_adjustment (
                    doc_no, adjustment_type, warehouse, posting_date, posting_time,
                    adjustment_account, remarks, total_items, net_qty_diff, total_value_diff, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, _str(payload.get("adjustment_type"), "Stock Count", 64),
                    _str(payload.get("warehouse"), "WH-MAIN", 100), p_date, p_time,
                    _str(payload.get("adjustment_account"), "5040", 64), remarks,
                    len(lines), net_diff, total_val, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO inventory_adjustment_details (
                    parent_id, idx, item_code, description, warehouse,
                    current_qty, new_qty, qty_diff, uom, unit_rate, value_diff
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _post_adjustment_moves(cursor, doc_no, p_date, p_time, lines, remarks)
                gl_engine.post_inventory_adjustment_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=p_date,
                    adjustment_account=_str(payload.get("adjustment_account"), "5040", 64),
                    remarks=remarks,
                )
    return {"id": parent_id, "doc_no": doc_no, "net_qty_diff": str(net_diff), "total_value_diff": str(total_val), "status": doc_status}


def _update_adjustment(doc_no: str, payload: dict) -> dict:
    ensure_inventory_tables()
    lines, net_diff, total_val = _prepare_adjustment(payload)
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    remarks = _str(payload.get("remarks"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft(cursor, "inventory_adjustment", doc_no)
            cursor.execute(
                """
                UPDATE inventory_adjustment SET
                    adjustment_type=%s, warehouse=%s, posting_date=%s, posting_time=%s,
                    adjustment_account=%s, remarks=%s, total_items=%s, net_qty_diff=%s,
                    total_value_diff=%s, status=%s WHERE id=%s
                """,
                [
                    _str(payload.get("adjustment_type"), "Stock Count", 64),
                    _str(payload.get("warehouse"), "WH-MAIN", 100), p_date, p_time,
                    _str(payload.get("adjustment_account"), "5040", 64), remarks,
                    len(lines), net_diff, total_val, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM inventory_adjustment_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO inventory_adjustment_details (
                    parent_id, idx, item_code, description, warehouse,
                    current_qty, new_qty, qty_diff, uom, unit_rate, value_diff
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _post_adjustment_moves(cursor, doc_no, p_date, p_time, lines, remarks)
                gl_engine.post_inventory_adjustment_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=p_date,
                    adjustment_account=_str(payload.get("adjustment_account"), "5040", 64),
                    remarks=remarks,
                )
    return {"id": parent_id, "doc_no": doc_no, "net_qty_diff": str(net_diff), "total_value_diff": str(total_val), "status": doc_status}


def _amend_adjustment(old_doc_no: str, payload: dict) -> dict:
    ensure_inventory_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cur, old):
        stock_moves.reverse_voucher_stock_moves(cur, "Inventory Adjustment", old["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cur, "Inventory Adjustment", old["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "inventory_adjustment", old_doc_no, payload, _create_adjustment, reason=reason,
        on_cancel_hook=_on_cancel,
    )


# ============================================================================
# 3. STOCK DISPOSAL (CREATE / UPDATE / AMEND)
# ============================================================================
def _prepare_disposal(payload: dict):
    items = [it for it in (payload.get("items") or []) if _str(it.get("item_code"))]
    if not items:
        raise ValueError("Add at least one item to dispose.")
    header_wh = _str(payload.get("source_warehouse"), "WH-MAIN", 100)
    lines = []
    total_qty = Decimal("0.0000")
    total_val = Decimal("0.00")
    for idx, it in enumerate(items, start=1):
        dqty = _dec(it.get("dispose_qty", it.get("qty")), "0", _FOUR_DP)
        if dqty <= 0:
            raise ValueError(f"Row {idx}: Dispose Qty must be greater than 0.")
        rate = _dec(it.get("unit_rate", it.get("rate")))
        loss_val = -(dqty * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        total_qty += dqty
        total_val += loss_val
        lines.append((
            idx, _str(it.get("item_code"), "", 100), _str(it.get("description")),
            _str(it.get("warehouse"), header_wh, 100), _dec(it.get("available_qty"), "0", _FOUR_DP),
            dqty, _str(it.get("uom"), "Nos", 32), rate, loss_val,
        ))
    return lines, total_qty, total_val


def _post_disposal_moves(cursor, doc_no, p_date, p_time, lines, reason=""):
    for line in lines:
        _, item_code, _, wh, _, dqty, _, rate, _ = line
        stock_moves.post_stock_move(
            cursor, voucher_type="Inventory Disposal", voucher_no=doc_no,
            posting_date=p_date, posting_time=p_time, item_code=item_code,
            warehouse=wh, qty_change=-dqty, rate=rate, remarks=reason or "Stock disposal",
        )


def _create_disposal(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_inventory_tables()
    lines, total_qty, total_val = _prepare_disposal(payload)
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    reason = _str(payload.get("disposal_reason"), "Damaged", 120)
    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "inventory_disposal")
            cursor.execute(
                """
                INSERT INTO inventory_disposal (
                    doc_no, source_warehouse, posting_date, posting_time,
                    disposal_reason, write_off_account, approved_by, remarks,
                    total_qty, total_value, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, _str(payload.get("source_warehouse"), "WH-MAIN", 100),
                    p_date, p_time, reason, _str(payload.get("write_off_account"), "5050", 64),
                    _str(payload.get("approved_by"), "", 150), _str(payload.get("remarks")),
                    total_qty, total_val, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO inventory_disposal_details (
                    parent_id, idx, item_code, description, warehouse,
                    available_qty, dispose_qty, uom, unit_rate, loss_value
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _post_disposal_moves(cursor, doc_no, p_date, p_time, lines, reason)
                gl_engine.post_inventory_disposal_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=p_date,
                    write_off_account=_str(payload.get("write_off_account"), "5050", 64),
                    remarks=_str(payload.get("remarks")) or reason,
                )
    return {"id": parent_id, "doc_no": doc_no, "total_qty": str(total_qty), "total_value": str(total_val), "status": doc_status}


def _update_disposal(doc_no: str, payload: dict) -> dict:
    ensure_inventory_tables()
    lines, total_qty, total_val = _prepare_disposal(payload)
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    reason = _str(payload.get("disposal_reason"), "Damaged", 120)
    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft(cursor, "inventory_disposal", doc_no)
            cursor.execute(
                """
                UPDATE inventory_disposal SET
                    source_warehouse=%s, posting_date=%s, posting_time=%s, disposal_reason=%s,
                    write_off_account=%s, approved_by=%s, remarks=%s, total_qty=%s, total_value=%s, status=%s
                WHERE id=%s
                """,
                [
                    _str(payload.get("source_warehouse"), "WH-MAIN", 100), p_date, p_time, reason,
                    _str(payload.get("write_off_account"), "5050", 64), _str(payload.get("approved_by"), "", 150),
                    _str(payload.get("remarks")), total_qty, total_val, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM inventory_disposal_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO inventory_disposal_details (
                    parent_id, idx, item_code, description, warehouse,
                    available_qty, dispose_qty, uom, unit_rate, loss_value
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _post_disposal_moves(cursor, doc_no, p_date, p_time, lines, reason)
                gl_engine.post_inventory_disposal_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=p_date,
                    write_off_account=_str(payload.get("write_off_account"), "5050", 64),
                    remarks=_str(payload.get("remarks")) or reason,
                )
    return {"id": parent_id, "doc_no": doc_no, "total_qty": str(total_qty), "total_value": str(total_val), "status": doc_status}


def _amend_disposal(old_doc_no: str, payload: dict) -> dict:
    ensure_inventory_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cur, old):
        stock_moves.reverse_voucher_stock_moves(cur, "Inventory Disposal", old["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cur, "Inventory Disposal", old["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "inventory_disposal", old_doc_no, payload, _create_disposal, reason=reason,
        on_cancel_hook=_on_cancel,
    )


# ============================================================================
# 4. STOCK TRANSFER (CREATE / UPDATE / AMEND — PAIRED -/+ MOVES)
# ============================================================================
def _prepare_transfer(payload: dict):
    src_wh = _str(payload.get("source_warehouse"), "", 100)
    tgt_wh = _str(payload.get("target_warehouse"), "", 100)
    if not src_wh or not tgt_wh:
        raise ValueError("Both Source Warehouse and Target Warehouse are required.")
    if src_wh == tgt_wh:
        raise ValueError("Source and Target warehouses must be different.")
    items = [it for it in (payload.get("items") or []) if _str(it.get("item_code"))]
    if not items:
        raise ValueError("Add at least one item to transfer.")
    lines = []
    total_qty = Decimal("0.0000")
    total_val = Decimal("0.00")
    for idx, it in enumerate(items, start=1):
        tqty = _dec(it.get("transfer_qty", it.get("qty")), "0", _FOUR_DP)
        if tqty <= 0:
            raise ValueError(f"Row {idx}: Transfer Qty must be greater than 0.")
        r_src = _str(it.get("source_warehouse"), src_wh, 100)
        r_tgt = _str(it.get("target_warehouse"), tgt_wh, 100)
        if r_src == r_tgt:
            raise ValueError(f"Row {idx}: Source and Target warehouses must be different.")
        rate = _dec(it.get("unit_rate", it.get("rate")))
        val = (tqty * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        total_qty += tqty
        total_val += val
        lines.append((
            idx, _str(it.get("item_code"), "", 100), _str(it.get("description")),
            r_src, r_tgt, _dec(it.get("available_qty"), "0", _FOUR_DP), tqty,
            _str(it.get("uom"), "Nos", 32), rate, val,
        ))
    return src_wh, tgt_wh, lines, total_qty, total_val


def _post_transfer_moves(cursor, doc_no, p_date, p_time, lines):
    for line in lines:
        _, item_code, _, r_src, r_tgt, _, tqty, _, rate, _ = line
        stock_moves.post_stock_move(
            cursor, voucher_type="Inventory Transfer", voucher_no=doc_no,
            posting_date=p_date, posting_time=p_time, item_code=item_code,
            warehouse=r_src, qty_change=-tqty, rate=rate, remarks=f"Transfer out to {r_tgt}",
        )
        stock_moves.post_stock_move(
            cursor, voucher_type="Inventory Transfer", voucher_no=doc_no,
            posting_date=p_date, posting_time=p_time, item_code=item_code,
            warehouse=r_tgt, qty_change=tqty, rate=rate, remarks=f"Transfer in from {r_src}",
        )


def _create_transfer(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_inventory_tables()
    src_wh, tgt_wh, lines, total_qty, total_val = _prepare_transfer(payload)
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _next_doc_no(cursor, "inventory_transfer")
            cursor.execute(
                """
                INSERT INTO inventory_transfer (
                    doc_no, source_warehouse, target_warehouse, posting_date, posting_time,
                    carrier, remarks, total_qty, total_value, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, src_wh, tgt_wh, p_date, p_time,
                    _str(payload.get("carrier"), "", 150), _str(payload.get("remarks")),
                    total_qty, total_val, doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO inventory_transfer_details (
                    parent_id, idx, item_code, description, source_warehouse, target_warehouse,
                    available_qty, transfer_qty, uom, unit_rate, transfer_value
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _post_transfer_moves(cursor, doc_no, p_date, p_time, lines)
    return {"id": parent_id, "doc_no": doc_no, "total_qty": str(total_qty), "total_value": str(total_val), "status": doc_status}


def _update_transfer(doc_no: str, payload: dict) -> dict:
    ensure_inventory_tables()
    src_wh, tgt_wh, lines, total_qty, total_val = _prepare_transfer(payload)
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft(cursor, "inventory_transfer", doc_no)
            cursor.execute(
                """
                UPDATE inventory_transfer SET
                    source_warehouse=%s, target_warehouse=%s, posting_date=%s, posting_time=%s,
                    carrier=%s, remarks=%s, total_qty=%s, total_value=%s, status=%s WHERE id=%s
                """,
                [
                    src_wh, tgt_wh, p_date, p_time, _str(payload.get("carrier"), "", 150),
                    _str(payload.get("remarks")), total_qty, total_val, doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM inventory_transfer_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO inventory_transfer_details (
                    parent_id, idx, item_code, description, source_warehouse, target_warehouse,
                    available_qty, transfer_qty, uom, unit_rate, transfer_value
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _post_transfer_moves(cursor, doc_no, p_date, p_time, lines)
    return {"id": parent_id, "doc_no": doc_no, "total_qty": str(total_qty), "total_value": str(total_val), "status": doc_status}


def _amend_transfer(old_doc_no: str, payload: dict) -> dict:
    ensure_inventory_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)
    return revision_engine.revise_submitted_record(
        "inventory_transfer", old_doc_no, payload, _create_transfer, reason=reason,
        on_cancel_hook=lambda cur, old: stock_moves.reverse_voucher_stock_moves(cur, "Inventory Transfer", old["doc_no"], reason),
    )


# ============================================================================
# 5. READ HELPERS & DRF API VIEWS
# ============================================================================
def _list_docs(table_name: str, params=None) -> dict:
    import pagination
    ensure_inventory_tables()
    details_table, _, _ = _ALLOWED_DOC_TABLES[table_name]
    limit, offset = pagination.parse_pagination(params, allow_all=True)
    clauses, args = [], []
    st = pagination.clean_status(params)
    if st:
        clauses.append("m.status = %s")
        args.append(st)
    q = pagination.clean_search(params)
    if q:
        like = pagination.make_like(q)
        clauses.append("m.doc_no LIKE %s")
        args.append(like)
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


def _get_doc(table_name: str, doc_no: str) -> dict | None:
    ensure_inventory_tables()
    details_table, _, _ = _ALLOWED_DOC_TABLES[table_name]
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT * FROM {table_name} WHERE doc_no=%s LIMIT 1", [doc_no])
        masters = _rows_to_dicts(cursor)
        if not masters:
            return None
        doc = masters[0]
        cursor.execute(f"SELECT * FROM {details_table} WHERE parent_id=%s ORDER BY idx ASC", [doc["id"]])
        doc["details"] = _rows_to_dicts(cursor)
    doc["revision_chain"] = revision_engine.fetch_revision_chain(table_name, doc_no)
    return doc


def _wrap(fn, ok_status=http_status.HTTP_200_OK):
    try:
        return Response(fn(), status=ok_status)
    except LookupError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_404_NOT_FOUND)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["GET", "POST"])
def items_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_item(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_inventory_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(i.item_code LIKE %s OR i.item_name LIKE %s OR i.item_group LIKE %s)")
            args.extend([like, like, like])
        if p.get("item_group") and p.get("item_group") != "All":
            clauses.append("i.item_group = %s")
            args.append(p.get("item_group"))
        st = pagination.clean_status(p)
        if st == "Active":
            clauses.append("i.disabled = 0")
        elif st == "Disabled":
            clauses.append("i.disabled = 1")
        where_sql = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM inventory_item i {where_sql}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(
                f"""
                SELECT i.*, COALESCE(SUM(b.actual_qty), 0) AS total_stock
                FROM inventory_item i
                LEFT JOIN stock_bin b ON b.item_code = i.item_code
                {where_sql}
                GROUP BY i.id
                ORDER BY i.id DESC
                LIMIT %s OFFSET %s
                """,
                args + [limit, offset],
            )
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)


@api_view(["GET", "PUT"])
def item_detail_view(request, item_code: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_item(item_code, request.data or {}))
    def _get():
        ensure_inventory_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM inventory_item WHERE item_code=%s LIMIT 1", [item_code])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Item '{item_code}' not found.")
            item = rows[0]
            cursor.execute("SELECT warehouse, actual_qty, valuation_rate, stock_value FROM stock_bin WHERE item_code=%s ORDER BY warehouse ASC", [item_code])
            item["bins"] = _rows_to_dicts(cursor)
            return item
    return _wrap(_get)


@api_view(["GET", "POST"])
def adjustments_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_adjustment(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: _list_docs("inventory_adjustment", request.query_params))

@api_view(["GET", "PUT"])
def adjustment_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_adjustment(doc_no, request.data or {}))
    def _get():
        doc = _get_doc("inventory_adjustment", doc_no)
        if not doc: raise LookupError("Document not found.")
        return doc
    return _wrap(_get)

@api_view(["POST"])
def adjustment_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_adjustment(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def disposals_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_disposal(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: _list_docs("inventory_disposal", request.query_params))

@api_view(["GET", "PUT"])
def disposal_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_disposal(doc_no, request.data or {}))
    def _get():
        doc = _get_doc("inventory_disposal", doc_no)
        if not doc: raise LookupError("Document not found.")
        return doc
    return _wrap(_get)

@api_view(["POST"])
def disposal_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_disposal(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def transfers_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_transfer(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: _list_docs("inventory_transfer", request.query_params))

@api_view(["GET", "PUT"])
def transfer_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_transfer(doc_no, request.data or {}))
    def _get():
        doc = _get_doc("inventory_transfer", doc_no)
        if not doc: raise LookupError("Document not found.")
        return doc
    return _wrap(_get)

@api_view(["POST"])
def transfer_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_transfer(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["GET"])
def stock_moves_view(request):
    import pagination
    p = request.query_params
    limit, offset = pagination.parse_pagination(p, allow_all=True)
    return _wrap(lambda: stock_moves.list_stock_moves_paginated(
        item_code=p.get("item_code", ""),
        warehouse=p.get("warehouse", ""),
        voucher_type=p.get("voucher_type", ""),
        voucher_no=p.get("voucher_no", ""),
        search=pagination.clean_search(p),
        limit=limit,
        offset=offset,
    ))


@api_view(["GET"])
def stock_bins_view(request):
    p = request.query_params
    return _wrap(lambda: {
        "results": stock_moves.list_stock_bins(
            item_code=p.get("item_code", ""),
            warehouse=p.get("warehouse", ""),
        )
    })
