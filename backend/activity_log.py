"""
System-Wide Immutable CRUD Activity & Audit Log Engine (erp_core/backend/activity_log.py)

Contains:
- `sys_activity_log` append-only MySQL InnoDB table (tenant-scoped via `tenant_db`).
- `ActivityAuditMiddleware` — automatically records every write request
  (POST / PUT / PATCH / DELETE) across ALL modules & tables with:
    * `user_id`, `user_name`, `user_email`, `user_role`
    * `ip_address` (X-Forwarded-For first hop, fallback REMOTE_ADDR)
    * `user_agent`
    * `module`, `table_name`, `action`, `record_id`
    * `http_method`, `endpoint`, `status_code`, `success`, `summary`
    * secret-redacted `payload_json` & `response_json`
- Reusable `log_event()` helper using `ContextVar` request metadata so internal
  cascading actions can record child audit rows with the same user & IP.
- Strictly read-only DRF API endpoints (NO update or delete endpoints).
"""

from __future__ import annotations

import json
import re
from contextvars import ContextVar
from decimal import Decimal

from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

import tenant_db
from tenant_db import connection, get_current_tenant_db

_TABLES_READY_DBS = set()
_ACTIVE_AUDIT_META: ContextVar[dict | None] = ContextVar("active_audit_meta", default=None)

_WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
_MAX_PAYLOAD_LEN = 16000
_MAX_RESP_LEN = 4000

_SECRET_KEYS = {
    "password",
    "confirm_password",
    "current_password",
    "new_password",
    "token",
    "access_token",
    "refresh_token",
    "authorization",
    "secret",
    "api_key",
}

_ACTIVITY_DDL = [
    """
    CREATE TABLE IF NOT EXISTS sys_activity_log (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT NULL,
        user_name VARCHAR(150) DEFAULT '',
        user_email VARCHAR(150) DEFAULT '',
        user_role VARCHAR(48) DEFAULT '',
        ip_address VARCHAR(64) DEFAULT '',
        user_agent VARCHAR(255) DEFAULT '',
        module VARCHAR(48) NOT NULL DEFAULT 'System',
        table_name VARCHAR(80) NOT NULL DEFAULT '',
        action VARCHAR(32) NOT NULL DEFAULT 'UPDATE',
        record_id VARCHAR(100) DEFAULT '',
        http_method VARCHAR(10) NOT NULL DEFAULT 'POST',
        endpoint VARCHAR(255) NOT NULL DEFAULT '',
        status_code INT NOT NULL DEFAULT 200,
        success TINYINT(1) NOT NULL DEFAULT 1,
        summary VARCHAR(255) DEFAULT '',
        payload_json TEXT,
        response_json TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_al_created (created_at),
        INDEX idx_al_user (user_id, created_at),
        INDEX idx_al_table_rec (table_name, record_id),
        INDEX idx_al_mod_action (module, action),
        INDEX idx_al_ip (ip_address)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

# Complete URL prefix -> (Module, Primary MySQL Table, Human Label)
_ROUTE_TABLE_MAP = [
    # Sales
    ("/api/sales/orders/", "Sales", "sales_order", "Sales Order"),
    ("/api/sales/deliveries/", "Sales", "sales_delivery", "Sales Delivery"),
    ("/api/sales/invoices/", "Sales", "sales_invoice", "Sales Invoice"),
    ("/api/sales/payments/", "Sales", "sales_payment", "Sales Payment"),
    ("/api/sales/returns/", "Sales", "sales_return", "Sales Return"),
    # Purchase
    ("/api/purchase/orders/", "Purchase", "purchase_order", "Purchase Order"),
    ("/api/purchase/receipts/", "Purchase", "purchase_receipt", "Purchase Receipt"),
    ("/api/purchase/invoices/", "Purchase", "purchase_invoice", "Purchase Invoice"),
    ("/api/purchase/payments/", "Purchase", "purchase_payment", "Purchase Payment"),
    ("/api/purchase/returns/", "Purchase", "purchase_return", "Purchase Return"),
    # Inventory
    ("/api/inventory/items/", "Inventory", "inventory_item", "Item"),
    ("/api/inventory/adjustments/", "Inventory", "inventory_adjustment", "Stock Adjustment"),
    ("/api/inventory/disposals/", "Inventory", "inventory_disposal", "Stock Disposal"),
    ("/api/inventory/transfers/", "Inventory", "inventory_transfer", "Stock Transfer"),
    # Manufacturing
    ("/api/manufacturing/boms/", "Manufacturing", "mfg_bom", "BOM"),
    ("/api/manufacturing/work-orders/", "Manufacturing", "mfg_work_order", "Work Order"),
    ("/api/manufacturing/material-issues/", "Manufacturing", "mfg_material_issue", "Material Issue"),
    ("/api/manufacturing/production-entries/", "Manufacturing", "mfg_production_entry", "Production Entry"),
    # HRM
    ("/api/hrm/employees/", "HRM", "hrm_employee", "Employee"),
    ("/api/hrm/attendance/", "HRM", "hrm_attendance", "Attendance"),
    ("/api/hrm/leaves/", "HRM", "hrm_leave_request", "Leave Request"),
    ("/api/hrm/salary-slips/", "HRM", "hrm_salary_slip", "Salary Slip"),
    ("/api/hrm/departments/", "HRM", "hrm_department", "Department"),
    ("/api/hrm/designations/", "HRM", "hrm_designation", "Designation"),
    ("/api/hrm/holidays/", "HRM", "hrm_holiday", "Holiday"),
    # Accounts & Banking
    ("/api/accounts/settings/", "Accounts", "acc_settings", "Accounts Setup"),
    ("/api/accounts/fiscal-periods/", "Accounts", "acc_fiscal_period", "Fiscal Period"),
    ("/api/accounts/coa/", "Accounts", "acc_account", "GL Account"),
    ("/api/accounts/journal-entries/", "Accounts", "acc_journal_entry", "Journal Entry"),
    ("/api/accounts/bank-accounts/", "Accounts", "acc_bank_account", "Bank Account"),
    ("/api/accounts/bank-transactions/", "Accounts", "acc_bank_transaction", "Bank Transaction"),
    ("/api/accounts/backfill-gl/", "Accounts", "acc_gl_entries", "General Ledger Backfill"),
    # CRM & Customers
    ("/api/crm/leads/", "CRM", "crm_lead", "Lead"),
    ("/api/crm/opportunities/", "CRM", "crm_opportunity", "Opportunity"),
    ("/api/crm/quotations/", "CRM", "crm_quotation", "Quotation"),
    ("/api/crm/activities/", "CRM", "crm_activity", "CRM Activity"),
    ("/api/crm/stages/", "CRM", "crm_sales_stage", "Sales Stage"),
    ("/api/crm/sources/", "CRM", "crm_lead_source", "Lead Source"),
    ("/api/crm/lost-reasons/", "CRM", "crm_lost_reason", "Lost Reason"),
    ("/api/customers/", "Customer", "customer", "Customer"),
    # Suppliers
    ("/api/suppliers/", "Supplier", "supplier", "Supplier"),
    # Users & Auth
    ("/api/company/permissions/", "Users", "user_permission", "User Permissions"),
    ("/api/company/users/", "Users", "saas_user", "User"),
    ("/api/auth/signup/", "Auth", "saas_company", "Company Signup"),
    ("/api/auth/login/", "Auth", "saas_session", "User Login"),
    ("/api/auth/logout/", "Auth", "saas_session", "User Logout"),
]

_RECORD_ID_KEYS = (
    "doc_no",
    "sales_order_no",
    "item_code",
    "customer_code",
    "supplier_code",
    "employee_code",
    "bank_code",
    "account_code",
    "id",
)


def ensure_activity_log_tables(cursor=None, force: bool = False) -> None:
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    if cursor is not None:
        for ddl in _ACTIVITY_DDL:
            cursor.execute(ddl)
    else:
        with connection.cursor() as cur:
            for ddl in _ACTIVITY_DDL:
                cur.execute(ddl)
    _TABLES_READY_DBS.add(db_key)


def get_client_ip(request) -> str:
    """Extract real client IP (handles X-Forwarded-For proxy headers safely)."""
    xff = str(request.META.get("HTTP_X_FORWARDED_FOR") or "").strip()
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first[:64]
    real_ip = str(request.META.get("HTTP_X_REAL_IP") or "").strip()
    if real_ip:
        return real_ip[:64]
    return str(request.META.get("REMOTE_ADDR") or "").strip()[:64]


def redact_secrets(value):
    """Recursively mask passwords, tokens, and secrets before persisting audit JSON."""
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            key_l = str(k).lower().strip()
            if key_l in _SECRET_KEYS or "password" in key_l or key_l.endswith("_token"):
                out[k] = "***REDACTED***"
            else:
                out[k] = redact_secrets(v)
        return out
    if isinstance(value, list):
        return [redact_secrets(x) for x in value[:100]]
    if isinstance(value, Decimal):
        return str(value)
    return value


def _safe_json(obj, max_len: int) -> str:
    if obj is None:
        return ""
    try:
        txt = json.dumps(redact_secrets(obj), ensure_ascii=False, default=str)
    except Exception:
        return ""
    return txt[:max_len]


def classify_request(path: str, method: str, payload: dict | None = None, resp_data: dict | None = None) -> tuple[str, str, str, str, str]:
    """Return (module, table_name, action, record_id, label)."""
    clean_path = str(path or "").split("?")[0]
    module, table_name, label = "System", "", clean_path
    matched_prefix = ""
    for prefix, mod, tbl, lbl in _ROUTE_TABLE_MAP:
        if clean_path.startswith(prefix):
            module, table_name, label = mod, tbl, lbl
            matched_prefix = prefix
            break

    # Action inference
    m = method.upper()
    if clean_path.startswith("/api/auth/login/"):
        action = "LOGIN"
    elif clean_path.startswith("/api/auth/logout/"):
        action = "LOGOUT"
    elif clean_path.startswith("/api/auth/signup/"):
        action = "SIGNUP"
    elif clean_path.endswith("/amend/"):
        action = "AMEND"
    elif clean_path.endswith("/mark-paid/"):
        action = "MARK_PAID"
    elif clean_path.endswith("/reconcile/"):
        action = "RECONCILE"
    elif clean_path.endswith("/toggle-status/"):
        action = "TOGGLE_STATUS"
    elif clean_path.endswith("/decision/"):
        dec = str((payload or {}).get("decision") or "").upper()
        action = "APPROVE" if "APPROV" in dec else ("REJECT" if "REJECT" in dec else "DECISION")
    elif clean_path.endswith("/convert-sales-order/") or clean_path.endswith("/convert-customer/") or clean_path.endswith("/convert-opportunity/"):
        action = "CONVERT"
    elif clean_path.endswith("/mark-lost/"):
        action = "MARK_LOST"
    elif clean_path.endswith("/complete/"):
        action = "COMPLETE"
    elif clean_path.endswith("/backfill-gl/"):
        action = "BACKFILL"
    elif clean_path.endswith("/stage/"):
        action = "STAGE_MOVE"
    elif clean_path.endswith("/status/"):
        action = "STATUS"
    elif m == "DELETE":
        action = "DELETE"
    elif m in ("PUT", "PATCH"):
        action = "UPDATE"
    else:
        action = "CREATE"

    # Record ID inference (response JSON first, then URL tail)
    record_id = ""
    if isinstance(resp_data, dict):
        for k in _RECORD_ID_KEYS:
            val = resp_data.get(k)
            if val is not None and str(val).strip() != "":
                record_id = str(val).strip()[:100]
                break
    if not record_id and matched_prefix:
        tail = clean_path[len(matched_prefix):].strip("/")
        tail = re.sub(r"/(amend|mark-paid|reconcile|toggle-status|decision|convert-sales-order|convert-customer|convert-opportunity|mark-lost|complete|stage|status)$", "", tail)
        if tail and tail != "bulk":
            record_id = tail[:100]

    return module, table_name, action, record_id, label


def get_current_request_meta() -> dict:
    return dict(_ACTIVE_AUDIT_META.get() or {})


def log_event(
    *,
    module: str,
    table_name: str,
    action: str,
    record_id: str = "",
    summary: str = "",
    http_method: str = "INTERNAL",
    endpoint: str = "",
    status_code: int = 200,
    success: bool = True,
    payload=None,
    response=None,
    user: dict | None = None,
    ip_address: str = "",
    user_agent: str = "",
    cursor=None,
) -> None:
    """Append an immutable audit record to `sys_activity_log` (fail-soft)."""
    try:
        meta = get_current_request_meta()
        u = user if user is not None else meta
        ip = ip_address or meta.get("ip_address") or ""
        ua = user_agent or meta.get("user_agent") or ""
        vals = [
            u.get("id") or u.get("user_id") or None,
            str(u.get("full_name") or u.get("user_name") or "")[:150],
            str(u.get("email") or u.get("user_email") or "")[:150],
            str(u.get("role") or u.get("user_role") or "")[:48],
            str(ip)[:64],
            str(ua)[:255],
            str(module or "System")[:48],
            str(table_name or "")[:80],
            str(action or "UPDATE")[:32],
            str(record_id or "")[:100],
            str(http_method or "POST")[:10],
            str(endpoint or "")[:255],
            int(status_code or 200),
            1 if success else 0,
            str(summary or "")[:255],
            _safe_json(payload, _MAX_PAYLOAD_LEN),
            _safe_json(response, _MAX_RESP_LEN),
        ]
        sql = """
            INSERT INTO sys_activity_log (
                user_id, user_name, user_email, user_role,
                ip_address, user_agent, module, table_name, action,
                record_id, http_method, endpoint, status_code, success,
                summary, payload_json, response_json
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """
        if cursor is not None:
            ensure_activity_log_tables(cursor)
            cursor.execute(sql, vals)
        else:
            ensure_activity_log_tables()
            with connection.cursor() as cur:
                cur.execute(sql, vals)
    except Exception:
        # Never block a business transaction because of audit logging
        pass


# ============================================================================
# AUTOMATIC AUDIT MIDDLEWARE
# ============================================================================
class ActivityAuditMiddleware:
    """
    Sits immediately after `TenantAuthMiddleware` so `request.auth_user` and
    `tenant_db` are active for all protected routes. Also records Login /
    Signup / Logout events into the corresponding company database.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        method = str(getattr(request, "method", "GET")).upper()
        path = str(getattr(request, "path", "") or "")
        ip = get_client_ip(request)
        ua = str(request.META.get("HTTP_USER_AGENT") or "")[:255]

        # Read request JSON body safely for write operations before view consumes it
        parsed_body = None
        if method in _WRITE_METHODS and path.startswith("/api/"):
            try:
                raw = request.body
                if raw:
                    parsed_body = json.loads(raw.decode("utf-8", errors="ignore"))
            except Exception:
                parsed_body = None

        auth_user = getattr(request, "auth_user", None) or {}
        token = _ACTIVE_AUDIT_META.set({
            "user_id": auth_user.get("id"),
            "user_name": auth_user.get("full_name") or "",
            "user_email": auth_user.get("email") or "",
            "user_role": auth_user.get("role") or "",
            "ip_address": ip,
            "user_agent": ua,
        })
        try:
            response = self.get_response(request)
        finally:
            _ACTIVE_AUDIT_META.reset(token)

        if method not in _WRITE_METHODS or not path.startswith("/api/"):
            return response

        # Parse JSON response safely
        resp_data = None
        try:
            ctype = str(response.get("Content-Type", ""))
            if "application/json" in ctype and getattr(response, "content", None):
                resp_data = json.loads(response.content.decode("utf-8", errors="ignore"))
        except Exception:
            resp_data = None

        status_code = int(getattr(response, "status_code", 200))
        success = 200 <= status_code < 400
        module, table_name, action, record_id, label = classify_request(path, method, parsed_body, resp_data)

        # Resolve user & tenant DB for public Auth routes (login / signup)
        resolved_user = getattr(request, "auth_user", None) or {}
        switched_tenant = None
        if not resolved_user and isinstance(resp_data, dict):
            if isinstance(resp_data.get("user"), dict):
                resolved_user = resp_data["user"]
            if isinstance(resp_data.get("company"), dict) and resp_data["company"].get("db_name"):
                try:
                    switched_tenant = tenant_db.set_current_tenant(resp_data["company"]["db_name"])
                except Exception:
                    switched_tenant = None

        # Failed login: record attempted email without leaking password
        if action == "LOGIN" and not resolved_user and isinstance(parsed_body, dict):
            resolved_user = {"email": str(parsed_body.get("email") or "")[:150]}

        err_hint = ""
        if not success and isinstance(resp_data, dict) and resp_data.get("error"):
            err_hint = f" — {str(resp_data['error'])[:80]}"
        summary = f"{action.replace('_', ' ').title()} {label}" + (f" {record_id}" if record_id else "") + err_hint

        try:
            log_event(
                module=module,
                table_name=table_name,
                action=action,
                record_id=record_id,
                summary=summary,
                http_method=method,
                endpoint=path,
                status_code=status_code,
                success=success,
                payload=parsed_body,
                response=resp_data,
                user=resolved_user,
                ip_address=ip,
                user_agent=ua,
            )
        finally:
            if switched_tenant is not None:
                tenant_db.clear_current_tenant()

        return response


# ============================================================================
# READ-ONLY DRF API VIEWS (Strictly Immutable — No Edit or Delete)
# ============================================================================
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


@api_view(["GET"])
def activity_log_list_view(request):
    try:
        ensure_activity_log_tables()
        p = request.query_params
        cl, pa = [], []
        if p.get("module") and p.get("module") != "All":
            cl.append("module=%s"); pa.append(p["module"])
        if p.get("table_name") and p.get("table_name") != "All":
            cl.append("table_name=%s"); pa.append(p["table_name"])
        if p.get("action") and p.get("action") != "All":
            cl.append("action=%s"); pa.append(p["action"])
        if p.get("user_id"):
            cl.append("user_id=%s"); pa.append(int(p["user_id"]))
        if p.get("ip_address"):
            cl.append("ip_address LIKE %s"); pa.append(f"%{p['ip_address']}%")
        if p.get("success") in ("0", "1"):
            cl.append("success=%s"); pa.append(int(p["success"]))
        if p.get("from_date"):
            cl.append("DATE(created_at) >= %s"); pa.append(p["from_date"])
        if p.get("to_date"):
            cl.append("DATE(created_at) <= %s"); pa.append(p["to_date"])
        if p.get("search"):
            s = f"%{p['search']}%"
            cl.append("(record_id LIKE %s OR summary LIKE %s OR user_email LIKE %s OR user_name LIKE %s OR table_name LIKE %s)")
            pa.extend([s, s, s, s, s])

        import pagination
        where = f"WHERE {' AND '.join(cl)}" if cl else ""
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM sys_activity_log {where}", pa)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(
                f"""
                SELECT id, user_id, user_name, user_email, user_role, ip_address,
                       module, table_name, action, record_id, http_method, endpoint,
                       status_code, success, summary, created_at
                FROM sys_activity_log
                {where}
                ORDER BY id DESC
                LIMIT %s OFFSET %s
                """,
                pa + [limit, offset],
            )
            rows = _rows_to_dicts(cursor)
        return Response(pagination.paginated_envelope(rows, total, limit, offset))
    except Exception as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["GET"])
def activity_log_summary_view(request):
    try:
        ensure_activity_log_tables()
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    COUNT(*) AS total_events,
                    SUM(CASE WHEN action IN ('CREATE','SIGNUP') THEN 1 ELSE 0 END) AS creates,
                    SUM(CASE WHEN action IN ('UPDATE','AMEND','APPROVE','REJECT','MARK_PAID','RECONCILE','CONVERT','STAGE_MOVE','STATUS','COMPLETE','TOGGLE_STATUS') THEN 1 ELSE 0 END) AS updates,
                    SUM(CASE WHEN action='DELETE' THEN 1 ELSE 0 END) AS deletes,
                    SUM(CASE WHEN success=0 THEN 1 ELSE 0 END) AS failed,
                    COUNT(DISTINCT user_id) AS unique_users,
                    COUNT(DISTINCT NULLIF(ip_address,'')) AS unique_ips
                FROM sys_activity_log
                """
            )
            r = cursor.fetchone() or (0, 0, 0, 0, 0, 0, 0)
            cursor.execute("SELECT DISTINCT module FROM sys_activity_log ORDER BY module ASC")
            modules = [x[0] for x in cursor.fetchall() if x[0]]
            cursor.execute("SELECT DISTINCT table_name FROM sys_activity_log WHERE table_name != '' ORDER BY table_name ASC")
            tables = [x[0] for x in cursor.fetchall() if x[0]]
            cursor.execute("SELECT DISTINCT action FROM sys_activity_log ORDER BY action ASC")
            actions = [x[0] for x in cursor.fetchall() if x[0]]
        return Response({
            "total_events": int(r[0] or 0),
            "creates": int(r[1] or 0),
            "updates": int(r[2] or 0),
            "deletes": int(r[3] or 0),
            "failed": int(r[4] or 0),
            "unique_users": int(r[5] or 0),
            "unique_ips": int(r[6] or 0),
            "modules": modules,
            "tables": tables,
            "actions": actions,
        })
    except Exception as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


@api_view(["GET"])
def activity_log_detail_view(request, log_id: int):
    try:
        ensure_activity_log_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM sys_activity_log WHERE id=%s LIMIT 1", [log_id])
            rows = _rows_to_dicts(cursor)
            if not rows:
                return Response({"error": "Activity log entry not found."}, status=http_status.HTTP_404_NOT_FOUND)
            return Response(rows[0])
    except Exception as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)
