"""
Unified Append-Only Stock Moves & Bin Balance Engine (erp_core/backend/stock_moves.py)

Shared across Inventory (Opening Stock, Adjustment, Disposal, Transfer),
Sales (Delivery, Invoice update_stock, Return restock_inventory), and
Purchase (Receipt, Invoice update_stock, Return return_stock).

Rules:
- `stock_moves` is strictly append-only (never UPDATE or DELETE historical rows).
- Cancellations/revisions append exact offsetting reversing rows (`is_reversal = 1`).
- `stock_bin` maintains real-time `(item_code, warehouse)` balances inside the active transaction.
"""

from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from tenant_db import connection, get_current_tenant_db

_TWO_DP = Decimal("0.01")
_FOUR_DP = Decimal("0.0001")
_TABLES_READY_DBS = set()

_STOCK_DDL = [
    """
    CREATE TABLE IF NOT EXISTS stock_moves (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        voucher_type VARCHAR(64) NOT NULL,
        voucher_no VARCHAR(64) NOT NULL,
        posting_date DATE NOT NULL,
        posting_time VARCHAR(16) DEFAULT '',
        item_code VARCHAR(100) NOT NULL,
        warehouse VARCHAR(100) NOT NULL,
        qty_change DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        qty_after DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        valuation_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        value_change DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        is_reversal TINYINT(1) NOT NULL DEFAULT 0,
        remarks VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sm_item_wh (item_code, warehouse),
        INDEX idx_sm_voucher (voucher_type, voucher_no),
        INDEX idx_sm_date (posting_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS stock_bin (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        item_code VARCHAR(100) NOT NULL,
        warehouse VARCHAR(100) NOT NULL,
        actual_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        valuation_rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        stock_value DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_bin_item_wh (item_code, warehouse)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]


def ensure_stock_tables(cursor=None, force: bool = False) -> None:
    """Create stock_moves and stock_bin tables idempotently."""
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    if cursor is not None:
        for ddl in _STOCK_DDL:
            cursor.execute(ddl)
    else:
        with connection.cursor() as cur:
            for ddl in _STOCK_DDL:
                cur.execute(ddl)
    _TABLES_READY_DBS.add(db_key)


def _dec(value, quant: Decimal = _FOUR_DP) -> Decimal:
    return Decimal(str(value or 0)).quantize(quant, rounding=ROUND_HALF_UP)


def _norm_date(value) -> str:
    if value is None or str(value).strip() == "":
        return date.today().isoformat()
    return str(value).strip()[:10]


def _norm_time(value) -> str:
    if value is None or str(value).strip() == "":
        return datetime.now().strftime("%H:%M")
    return str(value).strip()[:16]


def get_bin_state(cursor, item_code: str, warehouse: str) -> tuple[Decimal, Decimal]:
    """Return locked (actual_qty, valuation_rate) for (item_code, warehouse)."""
    ensure_stock_tables(cursor)
    cursor.execute(
        "SELECT actual_qty, valuation_rate FROM stock_bin WHERE item_code = %s AND warehouse = %s FOR UPDATE",
        [item_code, warehouse],
    )
    row = cursor.fetchone()
    if not row:
        return Decimal("0.0000"), Decimal("0.00")
    return _dec(row[0], _FOUR_DP), _dec(row[1], _TWO_DP)


def post_stock_move(
    cursor,
    *,
    voucher_type: str,
    voucher_no: str,
    posting_date,
    posting_time: str = "",
    item_code: str,
    warehouse: str,
    qty_change,
    rate=None,
    is_reversal: bool = False,
    remarks: str = "",
) -> dict:
    """
    Append an immutable row to `stock_moves` and atomically update `stock_bin`.
    Moving-average valuation updates on positive incoming stock.
    """
    ensure_stock_tables(cursor)
    clean_item = str(item_code or "").strip()[:100]
    clean_wh = str(warehouse or "").strip()[:100]
    delta_qty = _dec(qty_change, _FOUR_DP)
    if not clean_item or not clean_wh or delta_qty == 0:
        return {"posted": False}

    curr_qty, curr_rate = get_bin_state(cursor, clean_item, clean_wh)
    in_rate = curr_rate if rate is None else _dec(rate, _TWO_DP)
    if in_rate < 0:
        in_rate = Decimal("0.00")

    new_qty = (curr_qty + delta_qty).quantize(_FOUR_DP, rounding=ROUND_HALF_UP)

    if delta_qty > 0 and not is_reversal:
        if curr_qty > 0 and (curr_qty + delta_qty) > 0:
            total_val = (curr_qty * curr_rate) + (delta_qty * in_rate)
            new_rate = (total_val / (curr_qty + delta_qty)).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        else:
            new_rate = in_rate if in_rate > 0 else curr_rate
    else:
        new_rate = curr_rate if curr_rate > 0 else in_rate

    effective_rate = in_rate if (in_rate > 0 and (delta_qty > 0 or curr_rate == 0)) else new_rate
    value_change = (delta_qty * effective_rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    new_stock_value = (new_qty * new_rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)

    cursor.execute(
        """
        INSERT INTO stock_moves (
            voucher_type, voucher_no, posting_date, posting_time,
            item_code, warehouse, qty_change, qty_after,
            valuation_rate, value_change, is_reversal, remarks
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        [
            str(voucher_type)[:64],
            str(voucher_no)[:64],
            _norm_date(posting_date),
            _norm_time(posting_time),
            clean_item,
            clean_wh,
            delta_qty,
            new_qty,
            effective_rate,
            value_change,
            1 if is_reversal else 0,
            str(remarks or "")[:255],
        ],
    )

    cursor.execute(
        """
        INSERT INTO stock_bin (item_code, warehouse, actual_qty, valuation_rate, stock_value)
        VALUES (%s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            actual_qty = VALUES(actual_qty),
            valuation_rate = VALUES(valuation_rate),
            stock_value = VALUES(stock_value)
        """,
        [clean_item, clean_wh, new_qty, new_rate, new_stock_value],
    )

    return {
        "posted": True,
        "item_code": clean_item,
        "warehouse": clean_wh,
        "qty_change": str(delta_qty),
        "qty_after": str(new_qty),
        "valuation_rate": str(new_rate),
    }


def reverse_voucher_stock_moves(cursor, voucher_type: str, voucher_no: str, reason: str = "") -> int:
    """
    Reverse all active stock_moves for a cancelled/revised voucher by appending
    offsetting negative/positive rows. Never mutates or deletes original rows.
    """
    ensure_stock_tables(cursor)
    cursor.execute(
        """
        SELECT item_code, warehouse, qty_change, valuation_rate, posting_date, posting_time
        FROM stock_moves
        WHERE voucher_type = %s AND voucher_no = %s AND is_reversal = 0
        ORDER BY id ASC
        """,
        [voucher_type, voucher_no],
    )
    rows = cursor.fetchall()
    count = 0
    note = f"Reversal of {voucher_no}" + (f": {reason}" if reason else "")
    for item_code, warehouse, qty_change, val_rate, p_date, p_time in rows:
        delta = -_dec(qty_change, _FOUR_DP)
        if delta == 0:
            continue
        post_stock_move(
            cursor,
            voucher_type=voucher_type,
            voucher_no=voucher_no,
            posting_date=date.today().isoformat(),
            posting_time=_norm_time(""),
            item_code=item_code,
            warehouse=warehouse,
            qty_change=delta,
            rate=val_rate,
            is_reversal=True,
            remarks=note,
        )
        count += 1
    return count


def list_stock_moves_paginated(
    *,
    item_code: str = "",
    warehouse: str = "",
    voucher_type: str = "",
    voucher_no: str = "",
    search: str = "",
    limit: int = 25,
    offset: int = 0,
) -> dict:
    """Query append-only stock_moves with filters and exact LIMIT/OFFSET pagination."""
    import pagination
    ensure_stock_tables()
    clauses, params = [], []
    if item_code:
        clauses.append("item_code = %s")
        params.append(item_code)
    if warehouse:
        clauses.append("warehouse = %s")
        params.append(warehouse)
    if voucher_type:
        clauses.append("voucher_type = %s")
        params.append(voucher_type)
    if voucher_no:
        clauses.append("voucher_no LIKE %s")
        params.append(pagination.make_like(voucher_no))
    if search:
        like = pagination.make_like(search)
        clauses.append("(item_code LIKE %s OR voucher_no LIKE %s OR voucher_type LIKE %s OR warehouse LIKE %s)")
        params.extend([like, like, like, like])
    where_sql = pagination.build_where(clauses)
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT COUNT(*) FROM stock_moves {where_sql}", params)
        total = int((cursor.fetchone() or [0])[0] or 0)
        cursor.execute(
            f"""
            SELECT id, voucher_type, voucher_no, posting_date, posting_time,
                   item_code, warehouse, qty_change, qty_after,
                   valuation_rate, value_change, is_reversal, remarks, created_at
            FROM stock_moves
            {where_sql}
            ORDER BY id DESC
            LIMIT %s OFFSET %s
            """,
            params + [int(limit), int(offset)],
        )
        cols = [c[0] for c in cursor.description]
        results = []
        for row in cursor.fetchall():
            d = {}
            for k, v in zip(cols, row):
                if isinstance(v, Decimal):
                    d[k] = str(v)
                elif hasattr(v, "isoformat"):
                    d[k] = v.isoformat()
                else:
                    d[k] = v
            results.append(d)
    return pagination.paginated_envelope(results, total, int(limit), int(offset))


def list_stock_moves(
    *,
    item_code: str = "",
    warehouse: str = "",
    voucher_type: str = "",
    voucher_no: str = "",
    limit: int = 300,
) -> list[dict]:
    return list_stock_moves_paginated(
        item_code=item_code,
        warehouse=warehouse,
        voucher_type=voucher_type,
        voucher_no=voucher_no,
        limit=min(max(1, int(limit or 300)), 1000),
        offset=0,
    )["results"]


def list_stock_bins(item_code: str = "", warehouse: str = "") -> list[dict]:
    """Query live stock_bin balances."""
    ensure_stock_tables()
    clauses = []
    params = []
    if item_code:
        clauses.append("item_code = %s")
        params.append(item_code)
    if warehouse:
        clauses.append("warehouse = %s")
        params.append(warehouse)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with connection.cursor() as cursor:
        cursor.execute(
            f"""
            SELECT id, item_code, warehouse, actual_qty, valuation_rate, stock_value, updated_at
            FROM stock_bin
            {where_sql}
            ORDER BY item_code ASC, warehouse ASC
            """,
            params,
        )
        cols = [c[0] for c in cursor.description]
        results = []
        for row in cursor.fetchall():
            d = {}
            for k, v in zip(cols, row):
                if isinstance(v, Decimal):
                    d[k] = str(v)
                elif hasattr(v, "isoformat"):
                    d[k] = v.isoformat()
                else:
                    d[k] = v
            results.append(d)
        return results
