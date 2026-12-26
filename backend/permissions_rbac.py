"""
Granular User Permissions & RBAC Engine (erp_core/backend/permissions_rbac.py)

Tenant-scoped table (`user_permission`) stored inside each company's isolated DB.
Controls Read / Create / Edit / Delete permissions for all 43 tabs & transactions
across all 11 ERP modules.

Rules:
- `Owner` role ALWAYS has full access (cannot be restricted or locked out).
- `Admin` role defaults to full access when no custom rows exist in `user_permission`.
- `User` role defaults to deny-all when no rows exist (presets assigned on creation).
- Smart coupling: enabling Create / Edit / Delete automatically enables Read;
  disabling Read automatically disables Create / Edit / Delete.
- Read-only resources (Dashboard, Stock Moves, GL, Financial Reports, Reports Center,
  CRM Pipeline, Activity Log) support `read` only.
"""

from __future__ import annotations

from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

import tenant_db
from tenant_db import connection, get_current_tenant_db, tenant_atomic

_TABLES_READY_DBS: set[str] = set()

_PERMISSIONS_DDL = [
    """
    CREATE TABLE IF NOT EXISTS user_permission (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT NOT NULL,
        module_key VARCHAR(48) NOT NULL,
        resource_key VARCHAR(80) NOT NULL,
        can_read TINYINT(1) NOT NULL DEFAULT 0,
        can_create TINYINT(1) NOT NULL DEFAULT 0,
        can_edit TINYINT(1) NOT NULL DEFAULT 0,
        can_delete TINYINT(1) NOT NULL DEFAULT 0,
        updated_by_user_id BIGINT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_perm_resource (user_id, resource_key),
        INDEX idx_up_user (user_id),
        INDEX idx_up_module (module_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

_CRUD = ("read", "create", "edit", "delete")
_READ_ONLY = ("read",)

# Complete 43-resource catalog matching every tab & transaction in the ERP
PERMISSION_RESOURCES = [
    # Dashboard (1)
    {"module_key": "dashboard", "module_label": "Dashboard", "resource_key": "dashboard.owner", "label": "Owner Dashboard", "supports": list(_READ_ONLY)},
    # Sales (5)
    {"module_key": "sales", "module_label": "Sales", "resource_key": "sales.order", "label": "Sales Order", "supports": list(_CRUD)},
    {"module_key": "sales", "module_label": "Sales", "resource_key": "sales.delivery", "label": "Sales Delivery", "supports": list(_CRUD)},
    {"module_key": "sales", "module_label": "Sales", "resource_key": "sales.invoice", "label": "Sales Invoice", "supports": list(_CRUD)},
    {"module_key": "sales", "module_label": "Sales", "resource_key": "sales.payment", "label": "Sales Payment", "supports": list(_CRUD)},
    {"module_key": "sales", "module_label": "Sales", "resource_key": "sales.return", "label": "Sales Return", "supports": list(_CRUD)},
    # Purchase (5)
    {"module_key": "purchase", "module_label": "Purchase", "resource_key": "purchase.order", "label": "Purchase Order", "supports": list(_CRUD)},
    {"module_key": "purchase", "module_label": "Purchase", "resource_key": "purchase.receipt", "label": "Purchase Receipt", "supports": list(_CRUD)},
    {"module_key": "purchase", "module_label": "Purchase", "resource_key": "purchase.invoice", "label": "Purchase Invoice", "supports": list(_CRUD)},
    {"module_key": "purchase", "module_label": "Purchase", "resource_key": "purchase.payment", "label": "Purchase Payment", "supports": list(_CRUD)},
    {"module_key": "purchase", "module_label": "Purchase", "resource_key": "purchase.return", "label": "Purchase Return", "supports": list(_CRUD)},
    # Inventory (5)
    {"module_key": "inventory", "module_label": "Inventory", "resource_key": "inventory.items", "label": "Items Master", "supports": list(_CRUD)},
    {"module_key": "inventory", "module_label": "Inventory", "resource_key": "inventory.adjustment", "label": "Stock Adjustment", "supports": list(_CRUD)},
    {"module_key": "inventory", "module_label": "Inventory", "resource_key": "inventory.disposal", "label": "Stock Disposal", "supports": list(_CRUD)},
    {"module_key": "inventory", "module_label": "Inventory", "resource_key": "inventory.transfer", "label": "Stock Transfer", "supports": list(_CRUD)},
    {"module_key": "inventory", "module_label": "Inventory", "resource_key": "inventory.stock_moves", "label": "Stock Moves (Ledger)", "supports": list(_READ_ONLY)},
    # Manufacturing (4)
    {"module_key": "manufacturing", "module_label": "Manufacturing", "resource_key": "manufacturing.bom", "label": "Bill of Materials (BOM)", "supports": list(_CRUD)},
    {"module_key": "manufacturing", "module_label": "Manufacturing", "resource_key": "manufacturing.work_order", "label": "Work Order", "supports": list(_CRUD)},
    {"module_key": "manufacturing", "module_label": "Manufacturing", "resource_key": "manufacturing.material_issue", "label": "Material Issue", "supports": list(_CRUD)},
    {"module_key": "manufacturing", "module_label": "Manufacturing", "resource_key": "manufacturing.production_entry", "label": "Production Entry", "supports": list(_CRUD)},
    # HRM (5)
    {"module_key": "hrm", "module_label": "HRM", "resource_key": "hrm.employees", "label": "Employees", "supports": list(_CRUD)},
    {"module_key": "hrm", "module_label": "HRM", "resource_key": "hrm.attendance", "label": "Attendance", "supports": list(_CRUD)},
    {"module_key": "hrm", "module_label": "HRM", "resource_key": "hrm.leave", "label": "Leave Requests & Approval", "supports": list(_CRUD)},
    {"module_key": "hrm", "module_label": "HRM", "resource_key": "hrm.payroll", "label": "Payroll & Salary Slips", "supports": list(_CRUD)},
    {"module_key": "hrm", "module_label": "HRM", "resource_key": "hrm.setup", "label": "HRM Setup (Dept/Desig/Holiday)", "supports": list(_CRUD)},
    # Accounts (6)
    {"module_key": "accounts", "module_label": "Accounts & Banking", "resource_key": "accounts.gl", "label": "General Ledger", "supports": list(_READ_ONLY)},
    {"module_key": "accounts", "module_label": "Accounts & Banking", "resource_key": "accounts.journal", "label": "Journal Entry", "supports": list(_CRUD)},
    {"module_key": "accounts", "module_label": "Accounts & Banking", "resource_key": "accounts.banking", "label": "Banking (Deposit / Credit)", "supports": list(_CRUD)},
    {"module_key": "accounts", "module_label": "Accounts & Banking", "resource_key": "accounts.coa", "label": "Chart of Accounts", "supports": list(_CRUD)},
    {"module_key": "accounts", "module_label": "Accounts & Banking", "resource_key": "accounts.reports", "label": "Financial Reports (TB/P&L/BS)", "supports": list(_READ_ONLY)},
    {"module_key": "accounts", "module_label": "Accounts & Banking", "resource_key": "accounts.setup", "label": "Accounts Setup & Periods", "supports": list(_CRUD)},
    # Reports (1)
    {"module_key": "reports", "module_label": "Reports", "resource_key": "reports.center", "label": "Reports Center (33 Reports)", "supports": list(_READ_ONLY)},
    # CRM & Customers (7)
    {"module_key": "crm", "module_label": "CRM & Customers", "resource_key": "crm.pipeline", "label": "CRM Pipeline Overview", "supports": list(_READ_ONLY)},
    {"module_key": "crm", "module_label": "CRM & Customers", "resource_key": "crm.leads", "label": "Leads", "supports": list(_CRUD)},
    {"module_key": "crm", "module_label": "CRM & Customers", "resource_key": "crm.opportunities", "label": "Opportunities", "supports": list(_CRUD)},
    {"module_key": "crm", "module_label": "CRM & Customers", "resource_key": "crm.quotations", "label": "Quotations", "supports": list(_CRUD)},
    {"module_key": "crm", "module_label": "CRM & Customers", "resource_key": "crm.activities", "label": "Activities & Follow-ups", "supports": list(_CRUD)},
    {"module_key": "crm", "module_label": "CRM & Customers", "resource_key": "crm.customers", "label": "Customers Master", "supports": list(_CRUD)},
    {"module_key": "crm", "module_label": "CRM & Customers", "resource_key": "crm.setup", "label": "CRM Setup (Stages/Sources/Reasons)", "supports": list(_CRUD)},
    # Supplier (1)
    {"module_key": "supplier", "module_label": "Supplier", "resource_key": "supplier.suppliers", "label": "Suppliers Master", "supports": list(_CRUD)},
    # Users (3)
    {"module_key": "users", "module_label": "Users", "resource_key": "users.members", "label": "Team Users", "supports": list(_CRUD)},
    {"module_key": "users", "module_label": "Users", "resource_key": "users.permissions", "label": "User Permissions", "supports": list(_CRUD)},
    {"module_key": "users", "module_label": "Users", "resource_key": "users.activity_log", "label": "Activity Log", "supports": list(_READ_ONLY)},
]

RESOURCE_BY_KEY = {r["resource_key"]: r for r in PERMISSION_RESOURCES}
_ACTION_LABELS = {"read": "Read", "create": "Create", "edit": "Edit", "delete": "Delete"}


# ============================================================================
# HELPERS: SCHEMA, NORMALIZATION, PRESETS
# ============================================================================
def ensure_permission_tables(cursor=None, force: bool = False) -> None:
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    if cursor is not None:
        for ddl in _PERMISSIONS_DDL:
            cursor.execute(ddl)
    else:
        with connection.cursor() as cur:
            for ddl in _PERMISSIONS_DDL:
                cur.execute(ddl)
    _TABLES_READY_DBS.add(db_key)


def _to_bool_int(val) -> int:
    return 1 if str(val).lower() in ("1", "true", "yes", "on") or val is True else 0


def normalize_permission_row(resource_key: str, raw: dict | None = None) -> dict:
    """Enforce `supports` limits and smart Read <-> Create/Edit/Delete coupling."""
    meta = RESOURCE_BY_KEY.get(resource_key)
    if not meta:
        return {"read": False, "create": False, "edit": False, "delete": False}
    supports = set(meta["supports"])
    src = raw or {}
    c_read = _to_bool_int(src.get("read", src.get("can_read", 0))) if "read" in supports else 0
    c_create = _to_bool_int(src.get("create", src.get("can_create", 0))) if "create" in supports else 0
    c_edit = _to_bool_int(src.get("edit", src.get("can_edit", 0))) if "edit" in supports else 0
    c_delete = _to_bool_int(src.get("delete", src.get("can_delete", 0))) if "delete" in supports else 0

    if c_create or c_edit or c_delete:
        c_read = 1
    if not c_read:
        c_create = c_edit = c_delete = 0

    return {
        "read": bool(c_read),
        "create": bool(c_create),
        "edit": bool(c_edit),
        "delete": bool(c_delete),
    }


def _build_full_access_map() -> dict[str, dict]:
    return {
        r["resource_key"]: {
            "read": True,
            "create": "create" in r["supports"],
            "edit": "edit" in r["supports"],
            "delete": "delete" in r["supports"],
        }
        for r in PERMISSION_RESOURCES
    }


def _build_empty_map() -> dict[str, dict]:
    return {
        r["resource_key"]: {"read": False, "create": False, "edit": False, "delete": False}
        for r in PERMISSION_RESOURCES
    }


def build_preset_map(preset_key: str) -> dict[str, dict]:
    """Generate a normalized 43-resource map for a named starter preset."""
    key = str(preset_key or "").strip().lower()
    if key == "full_access":
        return _build_full_access_map()

    out = _build_empty_map()
    if key == "clear_all":
        return out

    def grant(resource_key: str, r: bool = False, c: bool = False, e: bool = False, d: bool = False):
        if resource_key in RESOURCE_BY_KEY:
            out[resource_key] = normalize_permission_row(
                resource_key, {"read": r, "create": c, "edit": e, "delete": d}
            )

    def grant_module(module_key: str, r: bool = False, c: bool = False, e: bool = False, d: bool = False, exclude=()):
        excl = set(exclude)
        for res in PERMISSION_RESOURCES:
            if res["module_key"] == module_key and res["resource_key"] not in excl:
                grant(res["resource_key"], r, c, e, d)

    if key == "sales_executive":
        grant("dashboard.owner", r=True)
        grant_module("sales", r=True, c=True, e=True, d=False)
        grant_module("crm", r=True, c=True, e=True, d=False, exclude=("crm.setup",))
        grant("crm.setup", r=True)
        grant("inventory.items", r=True)
        grant("inventory.stock_moves", r=True)
        grant("reports.center", r=True)
    elif key == "purchase_store":
        grant("dashboard.owner", r=True)
        grant_module("purchase", r=True, c=True, e=True, d=False)
        grant_module("inventory", r=True, c=True, e=True, d=False)
        grant("supplier.suppliers", r=True, c=True, e=True, d=False)
        grant("reports.center", r=True)
    elif key == "accountant":
        grant("dashboard.owner", r=True)
        grant_module("accounts", r=True, c=True, e=True, d=False)
        grant("sales.invoice", r=True)
        grant("sales.payment", r=True, c=True, e=True)
        grant("sales.return", r=True)
        grant("purchase.invoice", r=True)
        grant("purchase.payment", r=True, c=True, e=True)
        grant("purchase.return", r=True)
        grant("crm.customers", r=True)
        grant("supplier.suppliers", r=True)
        grant("reports.center", r=True)
    elif key == "hr_manager":
        grant("dashboard.owner", r=True)
        grant_module("hrm", r=True, c=True, e=True, d=True)
        grant("reports.center", r=True)
    elif key == "crm_executive":
        grant("dashboard.owner", r=True)
        grant_module("crm", r=True, c=True, e=True, d=False, exclude=("crm.setup",))
        grant("crm.setup", r=True)
        grant("sales.order", r=True, c=True)
        grant("inventory.items", r=True)
        grant("reports.center", r=True)
    elif key == "read_only":
        for res in PERMISSION_RESOURCES:
            if res["module_key"] != "users":
                grant(res["resource_key"], r=True)
    else:
        raise ValueError(f"Unknown permission preset: {preset_key!r}")

    return out


PERMISSION_PRESETS = [
    {"key": "full_access", "label": "Full Access", "description": "All modules, tabs, and CRUD actions enabled."},
    {"key": "sales_executive", "label": "Sales Executive", "description": "Sales & CRM workflows, item lookup, dashboard & reports."},
    {"key": "purchase_store", "label": "Purchase & Store", "description": "Purchase, Inventory, Stock Moves, and Suppliers."},
    {"key": "accountant", "label": "Accountant", "description": "Full Accounts & Banking, invoicing/payment views & reports."},
    {"key": "hr_manager", "label": "HR Manager", "description": "Full HRM: Employees, Attendance, Leave, Payroll & Setup."},
    {"key": "crm_executive", "label": "CRM Executive", "description": "Pipeline, Leads, Opportunities, Quotations, Activities & Customers."},
    {"key": "read_only", "label": "Read-Only Viewer", "description": "View-only access across all business modules (no Create/Edit/Delete)."},
    {"key": "clear_all", "label": "Clear All", "description": "Revoke all permissions (default deny)."},
]

_PRESET_KEYS = {p["key"] for p in PERMISSION_PRESETS}


# ============================================================================
# EFFECTIVE PERMISSIONS LOADER & WRITER
# ============================================================================
def get_effective_permissions(user_id: int | None, role: str | None) -> dict:
    """
    Resolve effective permission map for `(user_id, role)` in the current tenant DB.
    - Owner: always full access (locked).
    - Admin with NO rows in `user_permission`: full access default.
    - Any user WITH rows in `user_permission`: obeys saved rows (default-deny for missing keys).
    - User with NO rows: default-deny (all False).
    """
    clean_role = str(role or "User").strip()
    if clean_role == "Owner":
        return {
            "user_id": user_id,
            "role": clean_role,
            "is_owner": True,
            "is_customized": False,
            "has_full_access": True,
            "permissions": _build_full_access_map(),
        }

    ensure_permission_tables()
    rows = []
    if user_id is not None:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT resource_key, can_read, can_create, can_edit, can_delete
                FROM user_permission
                WHERE user_id = %s
                """,
                [int(user_id)],
            )
            rows = cursor.fetchall()

    if not rows:
        if clean_role == "Admin":
            return {
                "user_id": user_id,
                "role": clean_role,
                "is_owner": False,
                "is_customized": False,
                "has_full_access": True,
                "permissions": _build_full_access_map(),
            }
        return {
            "user_id": user_id,
            "role": clean_role,
            "is_owner": False,
            "is_customized": False,
            "has_full_access": False,
            "permissions": _build_empty_map(),
        }

    perm_map = _build_empty_map()
    for res_key, c_read, c_create, c_edit, c_delete in rows:
        if res_key in RESOURCE_BY_KEY:
            perm_map[res_key] = normalize_permission_row(
                res_key,
                {
                    "can_read": c_read,
                    "can_create": c_create,
                    "can_edit": c_edit,
                    "can_delete": c_delete,
                },
            )

    full_map = _build_full_access_map()
    has_full = all(
        perm_map[k] == full_map[k] for k in full_map
    )

    return {
        "user_id": user_id,
        "role": clean_role,
        "is_owner": False,
        "is_customized": True,
        "has_full_access": has_full,
        "permissions": perm_map,
    }


def save_user_permissions(user_id: int, perm_map: dict, updated_by_user_id: int | None = None) -> dict:
    """Atomically replace all `user_permission` rows for `user_id` inside the current tenant DB."""
    ensure_permission_tables()
    uid = int(user_id)
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM user_permission WHERE user_id = %s", [uid])
            for res in PERMISSION_RESOURCES:
                rk = res["resource_key"]
                mk = res["module_key"]
                norm = normalize_permission_row(rk, perm_map.get(rk, {}))
                cursor.execute(
                    """
                    INSERT INTO user_permission
                        (user_id, module_key, resource_key, can_read, can_create, can_edit, can_delete, updated_by_user_id)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [
                        uid,
                        mk,
                        rk,
                        1 if norm["read"] else 0,
                        1 if norm["create"] else 0,
                        1 if norm["edit"] else 0,
                        1 if norm["delete"] else 0,
                        int(updated_by_user_id) if updated_by_user_id is not None else None,
                    ],
                )
    return get_effective_permissions(uid, "User")


def apply_preset_to_user(user_id: int, preset_key: str, updated_by_user_id: int | None = None) -> dict:
    if preset_key not in _PRESET_KEYS:
        raise ValueError(f"Unknown preset: {preset_key!r}")
    perm_map = build_preset_map(preset_key)
    return save_user_permissions(user_id, perm_map, updated_by_user_id=updated_by_user_id)


def has_permission(effective: dict, resource_key: str, action: str = "read") -> bool:
    if effective.get("is_owner"):
        return True
    perms = effective.get("permissions") or {}
    row = perms.get(resource_key)
    if not row:
        return False
    return bool(row.get(action, False))


# ============================================================================
# API ROUTE -> PERMISSION CHECK RESOLVER
# ============================================================================
# Each entry: (url_prefix, resource_key)
_ROUTE_RESOURCE_MAP = [
    # Sales
    ("/api/sales/orders/", "sales.order"),
    ("/api/sales/deliveries/", "sales.delivery"),
    ("/api/sales/invoices/", "sales.invoice"),
    ("/api/sales/payments/", "sales.payment"),
    ("/api/sales/returns/", "sales.return"),
    # Purchase
    ("/api/purchase/orders/", "purchase.order"),
    ("/api/purchase/receipts/", "purchase.receipt"),
    ("/api/purchase/invoices/", "purchase.invoice"),
    ("/api/purchase/payments/", "purchase.payment"),
    ("/api/purchase/returns/", "purchase.return"),
    # Inventory
    ("/api/inventory/items/", "inventory.items"),
    ("/api/inventory/adjustments/", "inventory.adjustment"),
    ("/api/inventory/disposals/", "inventory.disposal"),
    ("/api/inventory/transfers/", "inventory.transfer"),
    ("/api/inventory/stock-moves/", "inventory.stock_moves"),
    ("/api/inventory/stock-bins/", "inventory.stock_moves"),
    # Manufacturing
    ("/api/manufacturing/boms/", "manufacturing.bom"),
    ("/api/manufacturing/work-orders/", "manufacturing.work_order"),
    ("/api/manufacturing/material-issues/", "manufacturing.material_issue"),
    ("/api/manufacturing/production-entries/", "manufacturing.production_entry"),
    # HRM
    ("/api/hrm/employees/", "hrm.employees"),
    ("/api/hrm/attendance/", "hrm.attendance"),
    ("/api/hrm/leaves/", "hrm.leave"),
    ("/api/hrm/payroll/preview/", "hrm.payroll"),
    ("/api/hrm/salary-slips/", "hrm.payroll"),
    ("/api/hrm/departments/", "hrm.setup"),
    ("/api/hrm/designations/", "hrm.setup"),
    ("/api/hrm/holidays/", "hrm.setup"),
    # Accounts & Banking
    ("/api/accounts/settings/", "accounts.setup"),
    ("/api/accounts/fiscal-periods/", "accounts.setup"),
    ("/api/accounts/backfill-gl/", "accounts.setup"),
    ("/api/accounts/coa/", "accounts.coa"),
    ("/api/accounts/gl-entries/", "accounts.gl"),
    ("/api/accounts/journal-entries/", "accounts.journal"),
    ("/api/accounts/bank-accounts/", "accounts.banking"),
    ("/api/accounts/bank-transactions/", "accounts.banking"),
    ("/api/accounts/reports/", "accounts.reports"),
    # Reports Center
    ("/api/reports/", "reports.center"),
    # Dashboard
    ("/api/dashboard/", "dashboard.owner"),
    # CRM & Customers
    ("/api/crm/dashboard/", "crm.pipeline"),
    ("/api/crm/customer-history/", "crm.customers"),
    ("/api/crm/leads/", "crm.leads"),
    ("/api/crm/opportunities/", "crm.opportunities"),
    ("/api/crm/quotations/", "crm.quotations"),
    ("/api/crm/activities/", "crm.activities"),
    ("/api/crm/stages/", "crm.setup"),
    ("/api/crm/sources/", "crm.setup"),
    ("/api/crm/lost-reasons/", "crm.setup"),
    ("/api/customers/", "crm.customers"),
    # Suppliers
    ("/api/suppliers/", "supplier.suppliers"),
    # Users & Activity Log
    ("/api/company/permissions/", "users.permissions"),
    ("/api/company/users/", "users.members"),
    ("/api/activity-log/", "users.activity_log"),
]

# Shared master dropdown GET endpoints allowed for users working in dependent modules
_SHARED_LOOKUP_ALLOW = {
    "/api/inventory/items/": (
        ("sales.order", "create"), ("sales.order", "edit"),
        ("sales.delivery", "create"), ("sales.delivery", "edit"),
        ("sales.invoice", "create"), ("sales.invoice", "edit"),
        ("sales.return", "create"), ("sales.return", "edit"),
        ("purchase.order", "create"), ("purchase.order", "edit"),
        ("purchase.receipt", "create"), ("purchase.receipt", "edit"),
        ("purchase.invoice", "create"), ("purchase.invoice", "edit"),
        ("purchase.return", "create"), ("purchase.return", "edit"),
        ("inventory.adjustment", "read"), ("inventory.disposal", "read"),
        ("inventory.transfer", "read"), ("inventory.stock_moves", "read"),
        ("manufacturing.bom", "read"), ("manufacturing.work_order", "read"),
        ("manufacturing.material_issue", "read"), ("manufacturing.production_entry", "read"),
        ("crm.opportunities", "read"), ("crm.quotations", "read"),
    ),
    "/api/customers/": (
        ("sales.order", "read"), ("sales.delivery", "read"),
        ("sales.invoice", "read"), ("sales.payment", "read"), ("sales.return", "read"),
        ("crm.opportunities", "read"), ("crm.quotations", "read"),
        ("crm.activities", "read"), ("crm.pipeline", "read"),
    ),
    "/api/suppliers/": (
        ("purchase.order", "read"), ("purchase.receipt", "read"),
        ("purchase.invoice", "read"), ("purchase.payment", "read"), ("purchase.return", "read"),
    ),
    "/api/hrm/departments/": (
        ("hrm.employees", "read"), ("hrm.attendance", "read"),
        ("hrm.leave", "read"), ("hrm.payroll", "read"),
    ),
    "/api/hrm/designations/": (
        ("hrm.employees", "read"), ("hrm.payroll", "read"),
    ),
    "/api/hrm/holidays/": (
        ("hrm.attendance", "read"), ("hrm.leave", "read"), ("hrm.payroll", "read"),
    ),
    "/api/accounts/coa/": (
        ("accounts.gl", "read"), ("accounts.journal", "read"),
        ("accounts.banking", "read"), ("accounts.reports", "read"), ("accounts.setup", "read"),
    ),
    "/api/accounts/bank-accounts/": (
        ("accounts.setup", "read"), ("sales.payment", "read"), ("purchase.payment", "read"),
        ("hrm.payroll", "read"),
    ),
    "/api/accounts/settings/": (
        ("accounts.gl", "read"), ("accounts.journal", "read"), ("accounts.banking", "read"),
    ),
    "/api/crm/stages/": (
        ("crm.pipeline", "read"), ("crm.leads", "read"), ("crm.opportunities", "read"),
    ),
    "/api/crm/sources/": (
        ("crm.pipeline", "read"), ("crm.leads", "read"), ("crm.opportunities", "read"),
    ),
    "/api/crm/lost-reasons/": (
        ("crm.leads", "read"), ("crm.opportunities", "read"),
    ),
    "/api/company/users/": (
        ("users.permissions", "read"),
    ),
}

_EDIT_SUFFIXES = (
    "/amend/",
    "/mark-paid/",
    "/reconcile/",
    "/toggle-status/",
    "/decision/",
    "/stage/",
    "/status/",
    "/mark-lost/",
    "/complete/",
    "/backfill-gl/",
)


def resolve_request_permission(path: str, method: str) -> tuple[str | None, str]:
    """Return `(resource_key, action)` for an incoming API request, or `(None, '')` if exempt."""
    clean_path = str(path or "").split("?")[0]
    if (
        clean_path.startswith("/api/auth/")
        or clean_path in ("/api/company/permissions/me/", "/api/company/permissions/catalog/")
    ):
        return None, ""

    m = str(method or "GET").upper()

    # Special conversion endpoints create target records
    if clean_path.endswith("/convert-sales-order/"):
        return "sales.order", "create"
    if clean_path.endswith("/convert-customer/"):
        return "crm.customers", "create"
    if clean_path.endswith("/convert-opportunity/"):
        return "crm.opportunities", "create"

    resource_key = None
    for prefix, rk in _ROUTE_RESOURCE_MAP:
        if clean_path.startswith(prefix):
            resource_key = rk
            break

    if not resource_key:
        return None, ""

    if m in ("GET", "HEAD"):
        return resource_key, "read"
    if m == "DELETE":
        return resource_key, "delete"
    if m in ("PUT", "PATCH"):
        return resource_key, "edit"
    if m == "POST":
        if any(clean_path.endswith(sfx) for sfx in _EDIT_SUFFIXES):
            return resource_key, "edit"
        if clean_path.startswith("/api/company/permissions/") and clean_path.endswith("/preset/"):
            return "users.permissions", "edit"
        return resource_key, "create"
    return resource_key, "read"


def check_request_permission(path: str, method: str, auth_user: dict) -> tuple[bool, str]:
    """
    Validate whether `auth_user` may execute `(method, path)`.
    Returns `(allowed, error_message)`.
    """
    if not auth_user:
        return False, "Authentication required."
    if auth_user.get("role") == "Owner":
        return True, ""

    resource_key, action = resolve_request_permission(path, method)
    if not resource_key:
        return True, ""

    effective = get_effective_permissions(auth_user.get("id"), auth_user.get("role"))
    if has_permission(effective, resource_key, action):
        return True, ""

    # Allow list-level GET on shared master lookups if user has dependent access
    clean_path = str(path or "").split("?")[0]
    if str(method).upper() in ("GET", "HEAD") and clean_path in _SHARED_LOOKUP_ALLOW:
        for alt_rk, alt_action in _SHARED_LOOKUP_ALLOW[clean_path]:
            if has_permission(effective, alt_rk, alt_action):
                return True, ""

    res_label = (RESOURCE_BY_KEY.get(resource_key) or {}).get("label", resource_key)
    act_label = _ACTION_LABELS.get(action, action.title())
    return False, f"Permission denied: you do not have {act_label} access to {res_label}."


# ============================================================================
# HELPER: LOOKUP COMPANY USER IN MAIN DB
# ============================================================================
def _get_company_user(company_id: int, target_user_id: int) -> dict | None:
    with tenant_db.get_main_connection().cursor() as cursor:
        cursor.execute(
            """
            SELECT id, full_name, email, role, is_active
            FROM saas_user
            WHERE id = %s AND company_id = %s
            LIMIT 1
            """,
            [int(target_user_id), int(company_id)],
        )
        row = cursor.fetchone()
    if not row:
        return None
    return {
        "id": row[0],
        "full_name": row[1],
        "email": row[2],
        "role": row[3],
        "is_active": row[4],
    }


# ============================================================================
# DRF API VIEWS
# ============================================================================
@api_view(["GET"])
def permissions_catalog_view(request):
    """Return the complete 43-resource catalog and preset templates."""
    return Response({
        "resources": PERMISSION_RESOURCES,
        "presets": PERMISSION_PRESETS,
    })


@api_view(["GET"])
def my_permissions_view(request):
    """Return the logged-in user's effective permission matrix."""
    auth_user = getattr(request, "auth_user", None) or {}
    eff = get_effective_permissions(auth_user.get("id"), auth_user.get("role"))
    return Response(eff)


@api_view(["GET", "PUT"])
def user_permissions_detail_view(request, user_id: int):
    """Read or replace a team member's granular CRUD permission matrix."""
    auth_user = getattr(request, "auth_user", None) or {}
    auth_company = getattr(request, "auth_company", None) or {}
    company_id = auth_company.get("id")
    if not company_id:
        return Response({"error": "Company context missing."}, status=http_status.HTTP_400_BAD_REQUEST)

    target = _get_company_user(company_id, user_id)
    if not target:
        return Response({"error": "User not found in this company."}, status=http_status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        eff = get_effective_permissions(target["id"], target["role"])
        eff["user"] = target
        return Response(eff)

    # PUT: Update user's permission matrix
    if target["role"] == "Owner":
        return Response(
            {"error": "Owner always has full access and cannot be restricted."},
            status=http_status.HTTP_400_BAD_REQUEST,
        )

    incoming = (request.data or {}).get("permissions")
    if not isinstance(incoming, dict):
        return Response(
            {"error": "Invalid payload: 'permissions' object is required."},
            status=http_status.HTTP_400_BAD_REQUEST,
        )

    save_user_permissions(target["id"], incoming, updated_by_user_id=auth_user.get("id"))
    eff = get_effective_permissions(target["id"], target["role"])
    eff["user"] = target
    return Response(eff)


@api_view(["POST"])
def user_permissions_preset_view(request, user_id: int):
    """Apply a named starter preset to a team member."""
    auth_user = getattr(request, "auth_user", None) or {}
    auth_company = getattr(request, "auth_company", None) or {}
    company_id = auth_company.get("id")
    if not company_id:
        return Response({"error": "Company context missing."}, status=http_status.HTTP_400_BAD_REQUEST)

    target = _get_company_user(company_id, user_id)
    if not target:
        return Response({"error": "User not found in this company."}, status=http_status.HTTP_404_NOT_FOUND)

    if target["role"] == "Owner":
        return Response(
            {"error": "Owner always has full access and cannot be restricted."},
            status=http_status.HTTP_400_BAD_REQUEST,
        )

    preset_key = str((request.data or {}).get("preset") or "").strip().lower()
    if preset_key not in _PRESET_KEYS:
        return Response({"error": f"Unknown preset '{preset_key}'."}, status=http_status.HTTP_400_BAD_REQUEST)

    apply_preset_to_user(target["id"], preset_key, updated_by_user_id=auth_user.get("id"))
    eff = get_effective_permissions(target["id"], target["role"])
    eff["user"] = target
    eff["applied_preset"] = preset_key
    return Response(eff)
