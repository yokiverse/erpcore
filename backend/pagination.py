"""
Shared Server-Side Pagination & Filter Helper (erp_core/backend/pagination.py)

Standardizes `LIMIT / OFFSET` pagination across every ERP list endpoint so
large MySQL tables load strictly 25 rows at a time on scroll while keeping
filters 100% accurate across the entire table.

Query params supported on every endpoint:
- `limit` or `page_size` : rows per page (default 25, clamped 1..200)
- `offset`               : row offset (default 0)
- `page`                 : optional 1-indexed page shortcut (computed into offset)
- `all=1`                : opt-in escape hatch for dropdown lookups (capped at 1000)

Response envelope:
{
    "results": [...],
    "total": 128,
    "limit": 25,
    "offset": 0,
    "has_more": True,
    "next_offset": 25,
}
"""

from __future__ import annotations

DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 200
MAX_LOOKUP_SIZE = 1000


def _to_int(val, default: int) -> int:
    try:
        return int(val)
    except (TypeError, ValueError):
        return default


def parse_pagination(
    params,
    *,
    default_limit: int = DEFAULT_PAGE_SIZE,
    max_limit: int = MAX_PAGE_SIZE,
    allow_all: bool = False,
) -> tuple[int, int]:
    """Return safe `(limit, offset)` integers from DRF `request.query_params`."""
    p = params or {}
    if allow_all and str(p.get("all") or "").strip().lower() in ("1", "true", "yes"):
        return MAX_LOOKUP_SIZE, 0

    raw_limit = p.get("limit") if p.get("limit") not in (None, "") else p.get("page_size")
    limit = _to_int(raw_limit, default_limit)
    effective_max = MAX_LOOKUP_SIZE if (allow_all and raw_limit not in (None, "")) else max_limit
    limit = max(1, min(effective_max, limit))

    if p.get("offset") not in (None, ""):
        offset = max(0, _to_int(p.get("offset"), 0))
    elif p.get("page") not in (None, ""):
        page = max(1, _to_int(p.get("page"), 1))
        offset = (page - 1) * limit
    else:
        offset = 0

    return limit, offset


def paginated_envelope(rows: list, total: int, limit: int, offset: int) -> dict:
    """Build the standardized paginated JSON response."""
    safe_total = max(0, int(total))
    loaded_end = offset + len(rows)
    has_more = loaded_end < safe_total
    return {
        "results": rows,
        "total": safe_total,
        "limit": limit,
        "offset": offset,
        "has_more": has_more,
        "next_offset": loaded_end if has_more else None,
    }


def build_where(clauses: list[str]) -> str:
    """Join SQL condition strings into a WHERE clause (or empty string)."""
    valid = [c.strip() for c in clauses if c and c.strip()]
    return f" WHERE {' AND '.join(valid)} " if valid else ""


def clean_search(params) -> str:
    return str((params or {}).get("q") or (params or {}).get("search") or "").strip()[:120]


def clean_status(params) -> str:
    val = str((params or {}).get("status") or "").strip()[:48]
    return "" if val.lower() in ("", "all") else val


def make_like(term: str) -> str:
    escaped = str(term).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
