"""
Per-Request Tenant Database Context & Connection Pool Helper
(erp_core/backend/tenant_db.py)

Routes every ERP module query and transaction to the authenticated company's
dedicated MySQL database, while keeping `get_main_connection()` pinned to the
central control-plane database (`erp_core` / `default`).
"""

from __future__ import annotations

import re
from contextvars import ContextVar
from copy import deepcopy

from django.conf import settings
from django.db import connections, transaction

_DB_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")
_ACTIVE_TENANT_DB: ContextVar[str | None] = ContextVar("active_tenant_db", default=None)


def validate_db_name(db_name: str) -> str:
    clean = str(db_name or "").strip()
    if not _DB_NAME_RE.match(clean):
        raise ValueError(f"Invalid tenant database name: {db_name!r}")
    return clean


def set_current_tenant(db_name: str):
    """Set the active tenant database for the current request context."""
    return _ACTIVE_TENANT_DB.set(validate_db_name(db_name))


def clear_current_tenant() -> None:
    """Clear the active tenant database after the request finishes."""
    _ACTIVE_TENANT_DB.set(None)


def get_current_tenant_db() -> str:
    """Return active tenant DB name, falling back to default DB for CLI scripts."""
    active = _ACTIVE_TENANT_DB.get()
    if active:
        return active
    return str(settings.DATABASES["default"].get("NAME") or "erp_core")


def ensure_tenant_alias(db_name: str) -> str:
    """Ensure a Django DB alias exists in `connections.databases` for `db_name`."""
    default_cfg = settings.DATABASES["default"]
    default_db = str(default_cfg.get("NAME") or "erp_core")
    clean = validate_db_name(db_name)
    if clean == default_db:
        return "default"
    alias = f"tenant_{clean}"
    if alias not in connections.databases:
        cfg = deepcopy(default_cfg)
        cfg["NAME"] = clean
        connections.databases[alias] = cfg
    return alias


def get_tenant_alias() -> str:
    """Return the active Django DB alias for the current request."""
    active = _ACTIVE_TENANT_DB.get()
    if not active:
        return "default"
    return ensure_tenant_alias(active)


def get_connection():
    """Drop-in replacement for `django.db.connection` scoped to the active tenant DB."""
    return connections[get_tenant_alias()]


def get_main_connection():
    """Always returns the central main database (`erp_core` / `default`)."""
    return connections["default"]


def tenant_atomic():
    """Drop-in replacement for `django.db.transaction.atomic()` scoped to the active tenant DB."""
    return transaction.atomic(using=get_tenant_alias())


class TenantConnectionProxy:
    """
    Lightweight proxy whose `.cursor()` always resolves to the current request's
    tenant database connection. Keeps `connection.cursor()` call sites unchanged.
    """

    def cursor(self):
        return get_connection().cursor()

    def __getattr__(self, name):
        return getattr(get_connection(), name)


connection = TenantConnectionProxy()
