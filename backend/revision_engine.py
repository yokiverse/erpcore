"""
Reusable Cancel & Revise Engine (erp_core/backend/revision_engine.py)

Provides immutable audit-safe revisioning for submitted documents:
- Never overwrites or deletes a Submitted record.
- Cancels the original row (`status = 'Cancelled'`, `is_cancelled = 1`).
- Inserts a linked replacement revision with `/1`, `/2`, `/3` suffixes
  (e.g., SAL-ORD-2026-0001 -> SAL-ORD-2026-0001/1 -> SAL-ORD-2026-0001/2).
- Links revisions forward (`amended_to`) and backward (`amended_from`).
"""

import re
from decimal import Decimal
from tenant_db import connection, get_current_tenant_db, tenant_atomic

_REVISION_SUFFIX_RE = re.compile(r"/(\d+)$")

_REVISION_COLUMNS = [
    ("base_doc_no", "VARCHAR(64) NULL"),
    ("revision_no", "INT NOT NULL DEFAULT 0"),
    ("amended_from", "VARCHAR(64) NULL"),
    ("amended_to", "VARCHAR(64) NULL"),
    ("is_cancelled", "TINYINT(1) NOT NULL DEFAULT 0"),
    ("cancelled_at", "TIMESTAMP NULL"),
    ("cancel_reason", "VARCHAR(255) DEFAULT ''"),
]


def get_base_doc_no(doc_no: str) -> str:
    """Strip any trailing /1, /2, /3 revision suffix to return the root document ID."""
    clean = str(doc_no or "").strip()
    return _REVISION_SUFFIX_RE.sub("", clean)


def get_revision_no(doc_no: str) -> int:
    """Extract numeric revision suffix from a document ID (0 for original)."""
    match = _REVISION_SUFFIX_RE.search(str(doc_no or "").strip())
    return int(match.group(1)) if match else 0


def ensure_revision_columns(cursor, table_name: str) -> None:
    """Idempotently add revision/cancellation columns to an existing MySQL table."""
    cursor.execute(
        """
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s
        """,
        [table_name],
    )
    existing = {row[0].lower() for row in cursor.fetchall()}

    for col_name, col_def in _REVISION_COLUMNS:
        if col_name.lower() not in existing:
            cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")

    # Backfill base_doc_no for legacy rows created before revision support
    cursor.execute(
        f"UPDATE {table_name} SET base_doc_no = doc_no WHERE base_doc_no IS NULL OR base_doc_no = ''"
    )


def next_revision_doc_no(cursor, table_name: str, base_doc_no: str) -> tuple[str, int]:
    """Compute the next sequential `<base>/<n>` revision number inside a transaction."""
    like_pattern = f"{base_doc_no}/%"
    cursor.execute(
        f"""
        SELECT doc_no, revision_no
        FROM {table_name}
        WHERE base_doc_no = %s OR doc_no = %s OR doc_no LIKE %s
        FOR UPDATE
        """,
        [base_doc_no, base_doc_no, like_pattern],
    )
    max_rev = 0
    for existing_doc_no, existing_rev in cursor.fetchall():
        parsed = max(int(existing_rev or 0), get_revision_no(existing_doc_no))
        if parsed > max_rev:
            max_rev = parsed
    next_rev = max_rev + 1
    return f"{base_doc_no}/{next_rev}", next_rev


def cancel_record(cursor, table_name: str, doc_no: str, reason: str = "") -> None:
    """Mark an existing row as Cancelled without deleting or mutating financial details."""
    cursor.execute(
        f"""
        UPDATE {table_name}
        SET status = 'Cancelled',
            is_cancelled = 1,
            cancelled_at = CURRENT_TIMESTAMP,
            cancel_reason = %s
        WHERE doc_no = %s
        """,
        [str(reason or "").strip()[:255], doc_no],
    )


def revise_submitted_record(
    table_name: str,
    old_doc_no: str,
    payload: dict,
    creator_fn,
    reason: str = "",
    pre_cancel_hook=None,
    on_cancel_hook=None,
) -> dict:
    """
    Atomically cancel a Submitted document and insert a new linked revision (/1, /2, /3).

    Args:
        table_name: Master MySQL table name (e.g., 'sales_order').
        old_doc_no: Document number being revised.
        payload: New form payload saved into the replacement revision.
        creator_fn: Existing private insert function accepting `(payload, forced_doc_no=...)`.
        reason: Optional human-readable cancellation/revision reason.
        pre_cancel_hook: Optional callable `(cursor, old_row_dict)` raising ValueError to abort.
        on_cancel_hook: Optional callable `(cursor, old_row_dict)` posting reversing balances.
    """
    with tenant_atomic():
        with connection.cursor() as cursor:
            ensure_revision_columns(cursor, table_name)

            cursor.execute(
                f"SELECT * FROM {table_name} WHERE doc_no = %s FOR UPDATE",
                [old_doc_no],
            )
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Document '{old_doc_no}' not found.")

            cols = [c[0] for c in cursor.description]
            old_row = {
                k: (str(v) if isinstance(v, Decimal) else v)
                for k, v in zip(cols, row)
            }

            current_status = old_row.get("status")
            if current_status != "Submitted":
                raise ValueError(
                    f"Only Submitted documents can be revised. '{old_doc_no}' is currently {current_status}."
                )

            if pre_cancel_hook:
                pre_cancel_hook(cursor, old_row)

            base_doc_no = old_row.get("base_doc_no") or get_base_doc_no(old_doc_no)
            new_doc_no, new_rev_no = next_revision_doc_no(cursor, table_name, base_doc_no)

            if on_cancel_hook:
                on_cancel_hook(cursor, old_row)

            cancel_record(cursor, table_name, old_doc_no, reason=reason)

            # Create replacement revision using the exact same private save helper
            created = creator_fn(payload, forced_doc_no=new_doc_no)

            # Link forward (old -> new) and backward (new -> old)
            cursor.execute(
                f"""
                UPDATE {table_name}
                SET amended_to = %s,
                    base_doc_no = %s
                WHERE id = %s
                """,
                [new_doc_no, base_doc_no, old_row["id"]],
            )
            cursor.execute(
                f"""
                UPDATE {table_name}
                SET amended_from = %s,
                    base_doc_no = %s,
                    revision_no = %s
                WHERE id = %s
                """,
                [old_doc_no, base_doc_no, new_rev_no, created["id"]],
            )

    created["amended_from"] = old_doc_no
    created["base_doc_no"] = base_doc_no
    created["revision_no"] = new_rev_no
    created["cancelled_doc_no"] = old_doc_no
    return created


def fetch_revision_chain(table_name: str, doc_no: str) -> list[dict]:
    """Return all revisions sharing the same base_doc_no ordered 0, 1, 2, ..."""
    base_doc_no = get_base_doc_no(doc_no)
    with connection.cursor() as cursor:
        ensure_revision_columns(cursor, table_name)
        cursor.execute(
            f"""
            SELECT doc_no, revision_no, status, amended_from, amended_to, is_cancelled
            FROM {table_name}
            WHERE base_doc_no = %s OR doc_no = %s
            ORDER BY revision_no ASC, id ASC
            """,
            [base_doc_no, base_doc_no],
        )
        return [
            {
                "doc_no": r[0],
                "revision_no": int(r[1] or 0),
                "status": r[2],
                "amended_from": r[3],
                "amended_to": r[4],
                "is_cancelled": bool(r[5]),
            }
            for r in cursor.fetchall()
        ]
