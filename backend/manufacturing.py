"""
Single-file Manufacturing Backend Module (erp_core/backend/manufacturing.py)

Contains:
- Idempotent MySQL InnoDB DDL (`_MFG_DDL` / `ensure_manufacturing_tables`) for 8 tables:
    1. mfg_bom                / mfg_bom_details
    2. mfg_work_order         / mfg_work_order_details
    3. mfg_material_issue     / mfg_material_issue_details
    4. mfg_production_entry   / mfg_production_entry_details
- Strict Item Group rules:
    * Output / Finished items MUST belong to `Manufactured`.
    * Input / Component items MUST belong to `Raw Material` (or `Raw Materials`).
- Tenant-aware (`tenant_db`), revision-safe (`revision_engine`), and wired
  directly into `stock_moves.py` (`WO Material Issue` and `WO Manufacture`).
"""

from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response
import revision_engine
import stock_moves
import gl_engine
from tenant_db import connection, get_current_tenant_db, tenant_atomic

_MANUFACTURED_GROUPS = {"manufactured"}
_RAW_MATERIAL_GROUPS = {"raw material", "raw materials"}

_MFG_DDL = [
    """
    CREATE TABLE IF NOT EXISTS mfg_bom (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        output_item_code VARCHAR(100) NOT NULL,
        output_item_name VARCHAR(255) DEFAULT '',
        base_qty DECIMAL(18, 4) NOT NULL DEFAULT 1.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        fg_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        raw_material_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        additional_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        cost_per_unit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        is_default TINYINT(1) NOT NULL DEFAULT 0,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_bom_output (output_item_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS mfg_bom_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        item_name VARCHAR(255) DEFAULT '',
        description TEXT,
        qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        unit_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_bomd_parent (parent_id),
        CONSTRAINT fk_bomd_parent FOREIGN KEY (parent_id)
            REFERENCES mfg_bom(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS mfg_work_order (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        production_item VARCHAR(100) NOT NULL,
        item_name VARCHAR(255) DEFAULT '',
        bom_no VARCHAR(64) DEFAULT '',
        qty_to_produce DECIMAL(18, 4) NOT NULL DEFAULT 1.0000,
        qty_produced DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        fg_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        planned_start_date DATE NOT NULL,
        expected_date DATE NULL,
        planned_material_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        additional_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_planned_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_wo_item (production_item),
        INDEX idx_wo_bom (bom_no),
        INDEX idx_wo_date (planned_start_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS mfg_work_order_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        item_name VARCHAR(255) DEFAULT '',
        description TEXT,
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        required_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_issued DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_consumed DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        unit_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_wod_parent (parent_id),
        CONSTRAINT fk_wod_parent FOREIGN KEY (parent_id)
            REFERENCES mfg_work_order(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS mfg_material_issue (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        work_order_no VARCHAR(64) NOT NULL,
        production_item VARCHAR(100) DEFAULT '',
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        total_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_mi_wo (work_order_no),
        INDEX idx_mi_date (posting_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS mfg_material_issue_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        work_order_detail_id BIGINT NULL,
        item_code VARCHAR(100) NOT NULL,
        item_name VARCHAR(255) DEFAULT '',
        description TEXT,
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        required_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        remaining_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        issue_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        unit_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_mid_parent (parent_id),
        CONSTRAINT fk_mid_parent FOREIGN KEY (parent_id)
            REFERENCES mfg_material_issue(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS mfg_production_entry (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        work_order_no VARCHAR(64) NOT NULL,
        output_item_code VARCHAR(100) NOT NULL,
        output_item_name VARCHAR(255) DEFAULT '',
        fg_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        qty_produced DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        auto_consume TINYINT(1) NOT NULL DEFAULT 1,
        material_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        additional_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        unit_cost DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_pe_wo (work_order_no),
        INDEX idx_pe_item (output_item_code),
        INDEX idx_pe_date (posting_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS mfg_production_entry_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        work_order_detail_id BIGINT NULL,
        item_code VARCHAR(100) NOT NULL,
        item_name VARCHAR(255) DEFAULT '',
        source_warehouse VARCHAR(100) DEFAULT 'WH-MAIN',
        consumed_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        unit_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_ped_parent (parent_id),
        CONSTRAINT fk_ped_parent FOREIGN KEY (parent_id)
            REFERENCES mfg_production_entry(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

_ALLOWED_TABLES = {
    "mfg_bom": ("mfg_bom_details", "MFG-BOM"),
    "mfg_work_order": ("mfg_work_order_details", "MFG-WO"),
    "mfg_material_issue": ("mfg_material_issue_details", "MFG-ISS"),
    "mfg_production_entry": ("mfg_production_entry_details", "MFG-PRD"),
}

_TWO_DP = Decimal("0.01")
_FOUR_DP = Decimal("0.0001")
_VALID_STATUSES = {"Draft", "Submitted"}
_TABLES_READY_DBS = set()


def ensure_manufacturing_tables(force: bool = False) -> None:
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    with connection.cursor() as cursor:
        for ddl in _MFG_DDL:
            cursor.execute(ddl)
        stock_moves.ensure_stock_tables(cursor)
        for master_table in _ALLOWED_TABLES.keys():
            revision_engine.ensure_revision_columns(cursor, master_table)
    _TABLES_READY_DBS.add(db_key)


# ============================================================================
# HELPERS & ITEM GROUP VALIDATION
# ============================================================================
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


def _nullable_date(val):
    if val is None or str(val).strip() == "":
        return None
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


def _to_nullable_int(val):
    if val is None or val == "":
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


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
    _, prefix = _ALLOWED_TABLES[table_name]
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


def _validate_item_group(cursor, item_code: str, allowed_groups: set[str], role_label: str, expected_label: str) -> dict:
    """Strictly verify that `item_code` exists and belongs to the permitted Item Group."""
    code = _str(item_code)
    if not code:
        raise ValueError(f"{role_label} item is required.")
    cursor.execute(
        "SELECT item_code, item_name, item_group, base_uom, valuation_rate FROM inventory_item WHERE item_code = %s LIMIT 1",
        [code],
    )
    row = cursor.fetchone()
    if not row:
        raise ValueError(f"{role_label} item '{code}' was not found in Inventory Items.")
    actual_group = _str(row[2]).lower()
    if actual_group not in allowed_groups:
        raise ValueError(
            f"{role_label} item '{code}' is in group '{row[2]}'. "
            f"Only '{expected_label}' items are allowed."
        )
    return {
        "item_code": row[0],
        "item_name": row[1] or row[0],
        "item_group": row[2],
        "base_uom": row[3] or "Nos",
        "valuation_rate": _dec(row[4], "0.00", _TWO_DP),
    }


def _validate_manufactured_item(cursor, item_code: str) -> dict:
    return _validate_item_group(cursor, item_code, _MANUFACTURED_GROUPS, "Output", "Manufactured")


def _validate_raw_material_item(cursor, item_code: str) -> dict:
    return _validate_item_group(cursor, item_code, _RAW_MATERIAL_GROUPS, "Component", "Raw Material / Raw Materials")


# ============================================================================
# 1. BILL OF MATERIALS (BOM)
# ============================================================================
def _prepare_bom(cursor, payload: dict):
    out_meta = _validate_manufactured_item(cursor, payload.get("output_item_code"))
    base_qty = _dec(payload.get("base_qty"), "1", _FOUR_DP)
    if base_qty <= 0:
        raise ValueError("Base Qty must be greater than 0.")
    additional_cost = _dec(payload.get("additional_cost"), "0.00")
    src_wh = _str(payload.get("source_warehouse"), "WH-MAIN", 100)
    fg_wh = _str(payload.get("fg_warehouse"), "WH-MAIN", 100)

    raw_items = [it for it in (payload.get("items") or []) if _str(it.get("item_code"))]
    if not raw_items:
        raise ValueError("Add at least one Raw Material component to the BOM.")

    lines = []
    rm_cost = Decimal("0.00")
    for idx, it in enumerate(raw_items, start=1):
        meta = _validate_raw_material_item(cursor, it.get("item_code"))
        qty = _dec(it.get("qty"), "0", _FOUR_DP)
        if qty <= 0:
            raise ValueError(f"Row {idx}: Component Qty must be greater than 0.")
        rate = _dec(it.get("unit_rate", meta["valuation_rate"]), "0.00")
        amount = (qty * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        rm_cost += amount
        lines.append((
            idx,
            meta["item_code"],
            meta["item_name"],
            _str(it.get("description")),
            qty,
            _str(it.get("uom"), meta["base_uom"], 32),
            _str(it.get("source_warehouse"), src_wh, 100),
            rate,
            amount,
        ))

    total_cost = (rm_cost + additional_cost).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    unit_cost = (total_cost / base_qty).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    return out_meta, base_qty, src_wh, fg_wh, rm_cost, additional_cost, total_cost, unit_cost, lines


def _create_bom(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            out_meta, base_qty, src_wh, fg_wh, rm_cost, addl_cost, total_cost, unit_cost, lines = _prepare_bom(cursor, payload)
            doc_no = forced_doc_no or _next_doc_no(cursor, "mfg_bom")
            is_default = _bool(payload.get("is_default", False))
            if is_default and doc_status == "Submitted":
                cursor.execute(
                    "UPDATE mfg_bom SET is_default = 0 WHERE output_item_code = %s",
                    [out_meta["item_code"]],
                )
            cursor.execute(
                """
                INSERT INTO mfg_bom (
                    doc_no, output_item_code, output_item_name, base_qty, uom,
                    fg_warehouse, source_warehouse, raw_material_cost, additional_cost,
                    total_cost, cost_per_unit, is_active, is_default, remarks, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, out_meta["item_code"], out_meta["item_name"], base_qty,
                    _str(payload.get("uom"), out_meta["base_uom"], 32),
                    fg_wh, src_wh, rm_cost, addl_cost, total_cost, unit_cost,
                    _bool(payload.get("is_active", True)), is_default,
                    _str(payload.get("remarks")), doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO mfg_bom_details (
                    parent_id, idx, item_code, item_name, description,
                    qty, uom, source_warehouse, unit_rate, amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
    return {
        "id": parent_id, "doc_no": doc_no, "output_item_code": out_meta["item_code"],
        "total_cost": str(total_cost), "cost_per_unit": str(unit_cost), "status": doc_status,
    }


def _update_bom(doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft(cursor, "mfg_bom", doc_no)
            out_meta, base_qty, src_wh, fg_wh, rm_cost, addl_cost, total_cost, unit_cost, lines = _prepare_bom(cursor, payload)
            is_default = _bool(payload.get("is_default", False))
            if is_default and doc_status == "Submitted":
                cursor.execute("UPDATE mfg_bom SET is_default = 0 WHERE output_item_code = %s AND id <> %s", [out_meta["item_code"], parent_id])
            cursor.execute(
                """
                UPDATE mfg_bom SET
                    output_item_code=%s, output_item_name=%s, base_qty=%s, uom=%s,
                    fg_warehouse=%s, source_warehouse=%s, raw_material_cost=%s,
                    additional_cost=%s, total_cost=%s, cost_per_unit=%s,
                    is_active=%s, is_default=%s, remarks=%s, status=%s
                WHERE id=%s
                """,
                [
                    out_meta["item_code"], out_meta["item_name"], base_qty,
                    _str(payload.get("uom"), out_meta["base_uom"], 32),
                    fg_wh, src_wh, rm_cost, addl_cost, total_cost, unit_cost,
                    _bool(payload.get("is_active", True)), is_default,
                    _str(payload.get("remarks")), doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM mfg_bom_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO mfg_bom_details (
                    parent_id, idx, item_code, item_name, description,
                    qty, uom, source_warehouse, unit_rate, amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
    return {"id": parent_id, "doc_no": doc_no, "total_cost": str(total_cost), "status": doc_status}


def _amend_bom(old_doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)
    return revision_engine.revise_submitted_record("mfg_bom", old_doc_no, payload, _create_bom, reason=reason)


# ============================================================================
# 2. WORK ORDER (WO)
# ============================================================================
def _prepare_work_order(cursor, payload: dict):
    out_meta = _validate_manufactured_item(cursor, payload.get("production_item"))
    qty_to_produce = _dec(payload.get("qty_to_produce"), "1", _FOUR_DP)
    if qty_to_produce <= 0:
        raise ValueError("Qty to Produce must be greater than 0.")
    src_wh = _str(payload.get("source_warehouse"), "WH-MAIN", 100)
    fg_wh = _str(payload.get("fg_warehouse"), "WH-MAIN", 100)
    bom_no = _str(payload.get("bom_no"), "", 64)
    additional_cost = _dec(payload.get("additional_cost"), "0.00")

    bom_base_qty = None
    bom_map = {}
    bom_rows = []
    if bom_no:
        cursor.execute(
            "SELECT id, base_qty, additional_cost FROM mfg_bom WHERE doc_no = %s LIMIT 1",
            [bom_no],
        )
        bom_header = cursor.fetchone()
        if not bom_header:
            raise ValueError(f"BOM '{bom_no}' was not found.")
        bom_id, raw_base, raw_addl = bom_header
        bom_base_qty = _dec(raw_base, "1", _FOUR_DP)
        if bom_base_qty <= 0:
            bom_base_qty = Decimal("1.0000")
        if payload.get("additional_cost") in (None, ""):
            additional_cost = ((_dec(raw_addl, "0.00") * qty_to_produce) / bom_base_qty).quantize(
                _TWO_DP, rounding=ROUND_HALF_UP
            )
        cursor.execute(
            """
            SELECT item_code, description, source_warehouse, qty, uom, unit_rate
            FROM mfg_bom_details
            WHERE parent_id = %s
            ORDER BY idx ASC
            """,
            [bom_id],
        )
        bom_rows = cursor.fetchall()
        for r in bom_rows:
            bom_map[r[0]] = r

    raw_items = [it for it in (payload.get("items") or []) if _str(it.get("item_code"))]
    if not raw_items and bom_rows:
        # Auto-build component rows scaled from BOM when items are omitted
        raw_items = [
            {
                "item_code": r[0],
                "description": r[1],
                "source_warehouse": r[2] or src_wh,
                "required_qty": ((_dec(r[3], "0", _FOUR_DP) * qty_to_produce) / bom_base_qty).quantize(
                    _FOUR_DP, rounding=ROUND_HALF_UP
                ),
                "uom": r[4],
                "unit_rate": r[5],
            }
            for r in bom_rows
        ]
    if not raw_items:
        raise ValueError("Add at least one Raw Material component to the Work Order.")

    lines = []
    mat_cost = Decimal("0.00")
    for idx, it in enumerate(raw_items, start=1):
        meta = _validate_raw_material_item(cursor, it.get("item_code"))
        if bom_no and bom_base_qty and meta["item_code"] in bom_map:
            bom_qty = _dec(bom_map[meta["item_code"]][3], "0", _FOUR_DP)
            req_qty = ((bom_qty * qty_to_produce) / bom_base_qty).quantize(_FOUR_DP, rounding=ROUND_HALF_UP)
        else:
            req_qty = _dec(it.get("required_qty", it.get("qty")), "0", _FOUR_DP)
        if req_qty <= 0:
            raise ValueError(f"Row {idx}: Required Qty must be greater than 0.")
        rate = _dec(it.get("unit_rate", meta["valuation_rate"]), "0.00")
        amount = (req_qty * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        mat_cost += amount
        lines.append((
            idx,
            meta["item_code"],
            meta["item_name"],
            _str(it.get("description")),
            _str(it.get("source_warehouse"), src_wh, 100),
            req_qty,
            _str(it.get("uom"), meta["base_uom"], 32),
            rate,
            amount,
        ))
    total_cost = (mat_cost + additional_cost).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    return out_meta, qty_to_produce, src_wh, fg_wh, mat_cost, additional_cost, total_cost, lines


def _create_work_order(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            out_meta, qty_prod, src_wh, fg_wh, mat_cost, addl_cost, total_cost, lines = _prepare_work_order(cursor, payload)
            doc_no = forced_doc_no or _next_doc_no(cursor, "mfg_work_order")
            cursor.execute(
                """
                INSERT INTO mfg_work_order (
                    doc_no, production_item, item_name, bom_no, qty_to_produce,
                    uom, source_warehouse, fg_warehouse, planned_start_date, expected_date,
                    planned_material_cost, additional_cost, total_planned_cost, remarks, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, out_meta["item_code"], out_meta["item_name"],
                    _str(payload.get("bom_no"), "", 64), qty_prod,
                    _str(payload.get("uom"), out_meta["base_uom"], 32),
                    src_wh, fg_wh, _date(payload.get("planned_start_date")),
                    _nullable_date(payload.get("expected_date")),
                    mat_cost, addl_cost, total_cost, _str(payload.get("remarks")), doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO mfg_work_order_details (
                    parent_id, idx, item_code, item_name, description,
                    source_warehouse, required_qty, uom, unit_rate, amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
    return {
        "id": parent_id, "doc_no": doc_no, "production_item": out_meta["item_code"],
        "qty_to_produce": str(qty_prod), "total_planned_cost": str(total_cost), "status": doc_status,
    }


def _update_work_order(doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft(cursor, "mfg_work_order", doc_no)
            out_meta, qty_prod, src_wh, fg_wh, mat_cost, addl_cost, total_cost, lines = _prepare_work_order(cursor, payload)
            cursor.execute(
                """
                UPDATE mfg_work_order SET
                    production_item=%s, item_name=%s, bom_no=%s, qty_to_produce=%s,
                    uom=%s, source_warehouse=%s, fg_warehouse=%s, planned_start_date=%s,
                    expected_date=%s, planned_material_cost=%s, additional_cost=%s,
                    total_planned_cost=%s, remarks=%s, status=%s
                WHERE id=%s
                """,
                [
                    out_meta["item_code"], out_meta["item_name"],
                    _str(payload.get("bom_no"), "", 64), qty_prod,
                    _str(payload.get("uom"), out_meta["base_uom"], 32),
                    src_wh, fg_wh, _date(payload.get("planned_start_date")),
                    _nullable_date(payload.get("expected_date")),
                    mat_cost, addl_cost, total_cost, _str(payload.get("remarks")), doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM mfg_work_order_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO mfg_work_order_details (
                    parent_id, idx, item_code, item_name, description,
                    source_warehouse, required_qty, uom, unit_rate, amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
    return {"id": parent_id, "doc_no": doc_no, "total_planned_cost": str(total_cost), "status": doc_status}


def _amend_work_order(old_doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)
    return revision_engine.revise_submitted_record("mfg_work_order", old_doc_no, payload, _create_work_order, reason=reason)


# ============================================================================
# 3. MATERIAL ISSUE (RAW MATERIALS OUT -> STOCK MOVES)
# ============================================================================
def _apply_issue_to_wo(cursor, work_order_no: str, lines: list[dict], sign: int = 1) -> None:
    if not work_order_no or not lines:
        return
    cursor.execute("SELECT id FROM mfg_work_order WHERE doc_no = %s LIMIT 1", [work_order_no])
    wo_row = cursor.fetchone()
    wo_id = wo_row[0] if wo_row else None
    for line in lines:
        delta = _dec(line.get("issue_qty"), "0", _FOUR_DP) * Decimal(sign)
        if delta == 0:
            continue
        det_id = _to_nullable_int(line.get("work_order_detail_id"))
        if det_id:
            cursor.execute(
                "UPDATE mfg_work_order_details SET qty_issued = GREATEST(0, qty_issued + %s) WHERE id = %s",
                [delta, det_id],
            )
            if cursor.rowcount:
                continue
        if wo_id and line.get("item_code"):
            cursor.execute(
                "SELECT id FROM mfg_work_order_details WHERE parent_id = %s AND item_code = %s ORDER BY idx ASC LIMIT 1 FOR UPDATE",
                [wo_id, line["item_code"]],
            )
            m = cursor.fetchone()
            if m:
                cursor.execute(
                    "UPDATE mfg_work_order_details SET qty_issued = GREATEST(0, qty_issued + %s) WHERE id = %s",
                    [delta, m[0]],
                )


def _prepare_material_issue(cursor, payload: dict):
    wo_no = _str(payload.get("work_order_no"), "", 64)
    if not wo_no:
        raise ValueError("Work Order No is required.")
    src_wh = _str(payload.get("source_warehouse"), "WH-MAIN", 100)
    raw_items = [it for it in (payload.get("items") or []) if _str(it.get("item_code"))]
    if not raw_items:
        raise ValueError("Add at least one Raw Material item to issue.")

    lines = []
    total_qty = Decimal("0.0000")
    total_cost = Decimal("0.00")
    for idx, it in enumerate(raw_items, start=1):
        meta = _validate_raw_material_item(cursor, it.get("item_code"))
        qty = _dec(it.get("issue_qty", it.get("qty")), "0", _FOUR_DP)
        if qty <= 0:
            continue
        rate = _dec(it.get("unit_rate", meta["valuation_rate"]), "0.00")
        amt = (qty * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        total_qty += qty
        total_cost += amt
        lines.append((
            idx,
            _to_nullable_int(it.get("work_order_detail_id")),
            meta["item_code"],
            meta["item_name"],
            _str(it.get("description")),
            _str(it.get("source_warehouse"), src_wh, 100),
            _dec(it.get("required_qty"), "0", _FOUR_DP),
            _dec(it.get("remaining_qty"), "0", _FOUR_DP),
            qty,
            _str(it.get("uom"), meta["base_uom"], 32),
            rate,
            amt,
        ))
    if not lines:
        raise ValueError("Enter an Issue Qty greater than 0 for at least one Raw Material.")
    return wo_no, src_wh, total_qty, total_cost, lines


def _post_material_issue_moves(cursor, doc_no, wo_no, p_date, p_time, lines):
    for l in lines:
        stock_moves.post_stock_move(
            cursor,
            voucher_type="WO Material Issue",
            voucher_no=doc_no,
            posting_date=p_date,
            posting_time=p_time,
            item_code=l[2],
            warehouse=l[5],
            qty_change=-l[8],
            rate=l[10],
            remarks=f"Material issue for {wo_no}",
        )


def _create_material_issue(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            wo_no, src_wh, total_qty, total_cost, lines = _prepare_material_issue(cursor, payload)
            doc_no = forced_doc_no or _next_doc_no(cursor, "mfg_material_issue")
            cursor.execute(
                """
                INSERT INTO mfg_material_issue (
                    doc_no, work_order_no, production_item, source_warehouse,
                    posting_date, posting_time, total_qty, total_cost, remarks, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, wo_no, _str(payload.get("production_item"), "", 100),
                    src_wh, p_date, p_time, total_qty, total_cost, _str(payload.get("remarks")), doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO mfg_material_issue_details (
                    parent_id, idx, work_order_detail_id, item_code, item_name, description,
                    source_warehouse, required_qty, remaining_qty, issue_qty, uom, unit_rate, amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _apply_issue_to_wo(
                    cursor, wo_no,
                    [{"work_order_detail_id": l[1], "item_code": l[2], "issue_qty": l[8]} for l in lines],
                    sign=1,
                )
                _post_material_issue_moves(cursor, doc_no, wo_no, p_date, p_time, lines)
                gl_engine.post_mfg_material_issue_gl(
                    cursor, doc_no=doc_no, posting_date=p_date,
                    remarks=_str(payload.get("remarks")) or f"Material Issue for {wo_no}",
                )
    return {"id": parent_id, "doc_no": doc_no, "work_order_no": wo_no, "total_qty": str(total_qty), "total_cost": str(total_cost), "status": doc_status}


def _update_material_issue(doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            parent_id = _lock_draft(cursor, "mfg_material_issue", doc_no)
            wo_no, src_wh, total_qty, total_cost, lines = _prepare_material_issue(cursor, payload)
            cursor.execute(
                """
                UPDATE mfg_material_issue SET
                    work_order_no=%s, production_item=%s, source_warehouse=%s,
                    posting_date=%s, posting_time=%s, total_qty=%s, total_cost=%s,
                    remarks=%s, status=%s WHERE id=%s
                """,
                [
                    wo_no, _str(payload.get("production_item"), "", 100),
                    src_wh, p_date, p_time, total_qty, total_cost,
                    _str(payload.get("remarks")), doc_status, parent_id,
                ],
            )
            cursor.execute("DELETE FROM mfg_material_issue_details WHERE parent_id=%s", [parent_id])
            cursor.executemany(
                """
                INSERT INTO mfg_material_issue_details (
                    parent_id, idx, work_order_detail_id, item_code, item_name, description,
                    source_warehouse, required_qty, remaining_qty, issue_qty, uom, unit_rate, amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *l) for l in lines],
            )
            if doc_status == "Submitted":
                _apply_issue_to_wo(
                    cursor, wo_no,
                    [{"work_order_detail_id": l[1], "item_code": l[2], "issue_qty": l[8]} for l in lines],
                    sign=1,
                )
                _post_material_issue_moves(cursor, doc_no, wo_no, p_date, p_time, lines)
                gl_engine.post_mfg_material_issue_gl(
                    cursor, doc_no=doc_no, posting_date=p_date,
                    remarks=_str(payload.get("remarks")) or f"Material Issue for {wo_no}",
                )
    return {"id": parent_id, "doc_no": doc_no, "total_cost": str(total_cost), "status": doc_status}


def _amend_material_issue(old_doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        cursor.execute(
            "SELECT work_order_detail_id, item_code, issue_qty FROM mfg_material_issue_details WHERE parent_id = %s",
            [old_row["id"]],
        )
        lines = [{"work_order_detail_id": r[0], "item_code": r[1], "issue_qty": r[2]} for r in cursor.fetchall()]
        _apply_issue_to_wo(cursor, _str(old_row.get("work_order_no")), lines, sign=-1)
        stock_moves.reverse_voucher_stock_moves(cursor, "WO Material Issue", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "WO Material Issue", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "mfg_material_issue", old_doc_no, payload, _create_material_issue,
        reason=reason, on_cancel_hook=_on_cancel,
    )


# ============================================================================
# 4. PRODUCTION ENTRY (FINISHED MANUFACTURED OUTPUT + OPTIONAL AUTO-CONSUME)
# ============================================================================
def _apply_production_to_wo(cursor, work_order_no: str, qty_produced: Decimal, consumed_lines: list[dict], sign: int = 1) -> None:
    if not work_order_no:
        return
    cursor.execute("SELECT id FROM mfg_work_order WHERE doc_no = %s LIMIT 1", [work_order_no])
    wo_row = cursor.fetchone()
    if not wo_row:
        return
    wo_id = wo_row[0]
    delta_out = qty_produced * Decimal(sign)
    cursor.execute(
        "UPDATE mfg_work_order SET qty_produced = GREATEST(0, qty_produced + %s) WHERE id = %s",
        [delta_out, wo_id],
    )
    for line in consumed_lines:
        det_id = _to_nullable_int(line.get("work_order_detail_id"))
        c_delta = _dec(line.get("consumed_qty"), "0", _FOUR_DP) * Decimal(sign)
        if det_id and c_delta != 0:
            cursor.execute(
                """
                UPDATE mfg_work_order_details
                SET qty_consumed = GREATEST(0, qty_consumed + %s),
                    qty_issued = GREATEST(0, qty_issued + %s)
                WHERE id = %s
                """,
                [c_delta, c_delta, det_id],
            )


def _create_production_entry(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    p_date, p_time = _date(payload.get("posting_date")), _time(payload.get("posting_time"))
    wo_no = _str(payload.get("work_order_no"), "", 64)
    if not wo_no:
        raise ValueError("Work Order No is required.")
    qty_produced = _dec(payload.get("qty_produced"), "0", _FOUR_DP)
    if qty_produced <= 0:
        raise ValueError("Qty Produced must be greater than 0.")
    fg_wh = _str(payload.get("fg_warehouse"), "WH-MAIN", 100)
    src_wh = _str(payload.get("source_warehouse"), "WH-MAIN", 100)
    auto_consume = _bool(payload.get("auto_consume", True))
    additional_cost = _dec(payload.get("additional_cost"), "0.00")

    with tenant_atomic():
        with connection.cursor() as cursor:
            out_meta = _validate_manufactured_item(cursor, payload.get("output_item_code"))

            cursor.execute(
                "SELECT id, qty_to_produce, qty_produced FROM mfg_work_order WHERE doc_no = %s LIMIT 1 FOR UPDATE",
                [wo_no],
            )
            wo_row = cursor.fetchone()
            if not wo_row:
                raise ValueError(f"Work Order '{wo_no}' not found.")
            wo_id, wo_target, wo_done = wo_row[0], _dec(wo_row[1], "0", _FOUR_DP), _dec(wo_row[2], "0", _FOUR_DP)
            if doc_status == "Submitted" and (wo_done + qty_produced) > wo_target:
                rem = max(Decimal("0.0000"), wo_target - wo_done)
                raise ValueError(
                    f"Cannot produce {qty_produced} against '{wo_no}'. Remaining qty: {rem}."
                )

            consumed_lines = []
            mat_cost = Decimal("0.00")
            if auto_consume:
                cursor.execute(
                    """
                    SELECT id, item_code, item_name, source_warehouse, required_qty, qty_issued, uom, unit_rate
                    FROM mfg_work_order_details
                    WHERE parent_id = %s ORDER BY idx ASC
                    """,
                    [wo_id],
                )
                ratio = (qty_produced / wo_target) if wo_target > 0 else Decimal("1")
                idx = 1
                for det_id, i_code, i_name, i_wh, req_qty, issued_qty, i_uom, i_rate in cursor.fetchall():
                    # Validate raw material group on consumption as well
                    _validate_raw_material_item(cursor, i_code)
                    needed = (_dec(req_qty, "0", _FOUR_DP) * ratio).quantize(_FOUR_DP, rounding=ROUND_HALF_UP)
                    already_issued = _dec(issued_qty, "0", _FOUR_DP)
                    # Consume only unissued portion from stock (never double-deduct!)
                    to_deduct = max(Decimal("0.0000"), needed - already_issued)
                    rate = _dec(i_rate, "0.00")
                    amt = (needed * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
                    mat_cost += amt
                    if to_deduct > 0:
                        consumed_lines.append((
                            idx, det_id, i_code, i_name or i_code,
                            i_wh or src_wh, to_deduct, i_uom or "Nos", rate,
                            (to_deduct * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP),
                        ))
                        idx += 1
            else:
                cursor.execute(
                    "SELECT COALESCE(SUM(total_cost), 0) FROM mfg_material_issue WHERE work_order_no = %s AND status = 'Submitted' AND is_cancelled = 0",
                    [wo_no],
                )
                issued_total_cost = _dec(cursor.fetchone()[0], "0.00")
                ratio = (qty_produced / wo_target) if wo_target > 0 else Decimal("1")
                mat_cost = (issued_total_cost * ratio).quantize(_TWO_DP, rounding=ROUND_HALF_UP)

            total_cost = (mat_cost + additional_cost).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
            unit_cost = (total_cost / qty_produced).quantize(_TWO_DP, rounding=ROUND_HALF_UP)

            doc_no = forced_doc_no or _next_doc_no(cursor, "mfg_production_entry")
            cursor.execute(
                """
                INSERT INTO mfg_production_entry (
                    doc_no, work_order_no, output_item_code, output_item_name,
                    fg_warehouse, source_warehouse, posting_date, posting_time,
                    qty_produced, uom, auto_consume, material_cost, additional_cost,
                    total_cost, unit_cost, remarks, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    doc_no, wo_no, out_meta["item_code"], out_meta["item_name"],
                    fg_wh, src_wh, p_date, p_time, qty_produced,
                    _str(payload.get("uom"), out_meta["base_uom"], 32),
                    auto_consume, mat_cost, additional_cost, total_cost, unit_cost,
                    _str(payload.get("remarks")), doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            if consumed_lines:
                cursor.executemany(
                    """
                    INSERT INTO mfg_production_entry_details (
                        parent_id, idx, work_order_detail_id, item_code, item_name,
                        source_warehouse, consumed_qty, uom, unit_rate, amount
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *l) for l in consumed_lines],
                )

            if doc_status == "Submitted":
                _apply_production_to_wo(
                    cursor, wo_no, qty_produced,
                    [{"work_order_detail_id": l[1], "consumed_qty": l[5]} for l in consumed_lines],
                    sign=1,
                )
                # Deduct any auto-consumed Raw Materials
                for l in consumed_lines:
                    stock_moves.post_stock_move(
                        cursor,
                        voucher_type="WO Material Issue",
                        voucher_no=doc_no,
                        posting_date=p_date,
                        posting_time=p_time,
                        item_code=l[2],
                        warehouse=l[4],
                        qty_change=-l[5],
                        rate=l[7],
                        remarks=f"Auto-consumed for {wo_no}",
                    )
                # Add finished Manufactured item into FG Warehouse
                stock_moves.post_stock_move(
                    cursor,
                    voucher_type="WO Manufacture",
                    voucher_no=doc_no,
                    posting_date=p_date,
                    posting_time=p_time,
                    item_code=out_meta["item_code"],
                    warehouse=fg_wh,
                    qty_change=qty_produced,
                    rate=unit_cost,
                    remarks=f"Produced under {wo_no}",
                )
                gl_engine.post_mfg_production_entry_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=p_date,
                    auto_consume=bool(auto_consume),
                    material_cost=material_cost,
                    additional_cost=additional_cost,
                    total_cost=total_cost,
                    remarks=_str(payload.get("remarks")) or f"Production Entry for {wo_no}",
                )

    return {
        "id": parent_id, "doc_no": doc_no, "work_order_no": wo_no,
        "output_item_code": out_meta["item_code"], "qty_produced": str(qty_produced),
        "total_cost": str(total_cost), "unit_cost": str(unit_cost), "status": doc_status,
    }


def _update_production_entry(doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    doc_status = _status(payload.get("status"))
    with tenant_atomic():
        with connection.cursor() as cursor:
            _lock_draft(cursor, "mfg_production_entry", doc_no)
            # Re-create Draft cleanly by deleting old draft row inside atomic tx
            cursor.execute("DELETE FROM mfg_production_entry WHERE doc_no = %s", [doc_no])
    payload_copy = dict(payload)
    payload_copy["status"] = doc_status
    return _create_production_entry(payload_copy, forced_doc_no=doc_no)


def _amend_production_entry(old_doc_no: str, payload: dict) -> dict:
    ensure_manufacturing_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        cursor.execute(
            "SELECT work_order_detail_id, consumed_qty FROM mfg_production_entry_details WHERE parent_id = %s",
            [old_row["id"]],
        )
        c_lines = [{"work_order_detail_id": r[0], "consumed_qty": r[1]} for r in cursor.fetchall()]
        _apply_production_to_wo(
            cursor,
            _str(old_row.get("work_order_no")),
            _dec(old_row.get("qty_produced"), "0", _FOUR_DP),
            c_lines,
            sign=-1,
        )
        stock_moves.reverse_voucher_stock_moves(cursor, "WO Material Issue", old_row["doc_no"], reason)
        stock_moves.reverse_voucher_stock_moves(cursor, "WO Manufacture", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "WO Manufacture", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "mfg_production_entry", old_doc_no, payload, _create_production_entry,
        reason=reason, on_cancel_hook=_on_cancel,
    )


# ============================================================================
# 5. READ HELPERS & DRF API VIEWS
# ============================================================================
def _list_docs(table_name: str, params=None) -> dict:
    import pagination
    ensure_manufacturing_tables()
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
    ensure_manufacturing_tables()
    details_table, _ = _ALLOWED_TABLES[table_name]
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT * FROM {table_name} WHERE doc_no=%s LIMIT 1", [doc_no])
        masters = _rows_to_dicts(cursor)
        if not masters:
            return None
        doc = masters[0]
        cursor.execute(f"SELECT * FROM {details_table} WHERE parent_id=%s ORDER BY idx ASC", [doc["id"]])
        doc["details"] = _rows_to_dicts(cursor)
        if table_name == "mfg_work_order":
            target = _dec(doc.get("qty_to_produce"), "0", _FOUR_DP)
            done = _dec(doc.get("qty_produced"), "0", _FOUR_DP)
            doc["remaining_to_produce"] = str(max(Decimal("0.0000"), target - done))
            for line in doc["details"]:
                req = _dec(line.get("required_qty"), "0", _FOUR_DP)
                issued = _dec(line.get("qty_issued"), "0", _FOUR_DP)
                line["remaining_to_issue"] = str(max(Decimal("0.0000"), req - issued))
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
def boms_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_bom(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: _list_docs("mfg_bom", request.query_params))

@api_view(["GET", "PUT"])
def bom_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_bom(doc_no, request.data or {}))
    def _get():
        doc = _get_doc("mfg_bom", doc_no)
        if not doc: raise LookupError("BOM not found.")
        return doc
    return _wrap(_get)

@api_view(["POST"])
def bom_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_bom(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def work_orders_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_work_order(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: _list_docs("mfg_work_order", request.query_params))

@api_view(["GET", "PUT"])
def work_order_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_work_order(doc_no, request.data or {}))
    def _get():
        doc = _get_doc("mfg_work_order", doc_no)
        if not doc: raise LookupError("Work Order not found.")
        return doc
    return _wrap(_get)

@api_view(["POST"])
def work_order_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_work_order(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def material_issues_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_material_issue(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: _list_docs("mfg_material_issue", request.query_params))

@api_view(["GET", "PUT"])
def material_issue_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_material_issue(doc_no, request.data or {}))
    def _get():
        doc = _get_doc("mfg_material_issue", doc_no)
        if not doc: raise LookupError("Material Issue not found.")
        return doc
    return _wrap(_get)

@api_view(["POST"])
def material_issue_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_material_issue(doc_no, request.data or {}), http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def production_entries_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_production_entry(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: _list_docs("mfg_production_entry", request.query_params))

@api_view(["GET", "PUT"])
def production_entry_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_production_entry(doc_no, request.data or {}))
    def _get():
        doc = _get_doc("mfg_production_entry", doc_no)
        if not doc: raise LookupError("Production Entry not found.")
        return doc
    return _wrap(_get)

@api_view(["POST"])
def production_entry_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_production_entry(doc_no, request.data or {}), http_status.HTTP_201_CREATED)
