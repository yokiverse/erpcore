"""
Central Main-Database Authentication, Company Sign-Up & Tenant Routing
(erp_core/backend/auth_saas.py)

Control-plane tables live ONLY in the main database (`erp_core` / `default`):
- saas_company : Registry of every company and its unique MySQL database name.
- saas_user    : Registry of every user across all companies (global unique email).
- saas_session : Hashed opaque Bearer tokens bound to (user_id, company_id, db_name).

Endpoints:
- POST /api/auth/signup/     (Public)  Create company + dedicated DB + Owner user + session
- POST /api/auth/login/      (Public)  Authenticate against main DB + issue session
- POST /api/auth/logout/     (Bearer)  Revoke current session token
- GET  /api/auth/me/         (Bearer)  Restore current user & company session
- GET/POST /api/company/users/ (Bearer) List or add users for the current company in main DB
"""

from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime, timedelta

from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.http import JsonResponse
from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

import db_migrate
import permissions_rbac
import tenant_db

_SAAS_DDL = [
    """
    CREATE TABLE IF NOT EXISTS saas_company (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        company_code VARCHAR(64) NOT NULL UNIQUE,
        company_name VARCHAR(255) NOT NULL,
        db_name VARCHAR(100) NOT NULL UNIQUE,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        status VARCHAR(32) NOT NULL DEFAULT 'Provisioning',
        created_by_email VARCHAR(150) DEFAULT '',
        error_message TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_sc_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS saas_user (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        company_id BIGINT NOT NULL,
        db_name VARCHAR(100) NOT NULL,
        full_name VARCHAR(150) NOT NULL,
        email VARCHAR(150) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(32) NOT NULL DEFAULT 'User',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        last_login_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_su_company (company_id),
        CONSTRAINT fk_su_company FOREIGN KEY (company_id)
            REFERENCES saas_company(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS saas_session (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        token_hash VARCHAR(64) NOT NULL UNIQUE,
        user_id BIGINT NOT NULL,
        company_id BIGINT NOT NULL,
        db_name VARCHAR(100) NOT NULL,
        expires_at DATETIME NOT NULL,
        revoked_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ss_user (user_id),
        INDEX idx_ss_expires (expires_at),
        CONSTRAINT fk_ss_user FOREIGN KEY (user_id)
            REFERENCES saas_user(id) ON DELETE CASCADE,
        CONSTRAINT fk_ss_company FOREIGN KEY (company_id)
            REFERENCES saas_company(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

_SESSION_TTL_DAYS = 7
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_SLUG_RE = re.compile(r"[^a-z0-9]+")
_MAIN_TABLES_READY = False

_PROTECTED_PREFIXES = (
    "/api/sales/",
    "/api/purchase/",
    "/api/inventory/",
    "/api/manufacturing/",
    "/api/hrm/",
    "/api/accounts/",
    "/api/reports/",
    "/api/dashboard/",
    "/api/activity-log/",
    "/api/crm/",
    "/api/customers/",
    "/api/suppliers/",
    "/api/company/",
)

_AUTH_OPTIONAL_PATHS = {
    "/api/auth/logout/",
    "/api/auth/me/",
}


def ensure_saas_tables(force: bool = False) -> None:
    global _MAIN_TABLES_READY
    if _MAIN_TABLES_READY and not force:
        return
    with tenant_db.get_main_connection().cursor() as cursor:
        for ddl in _SAAS_DDL:
            cursor.execute(ddl)
    _MAIN_TABLES_READY = True


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _slugify_company(company_name: str) -> str:
    slug = _SLUG_RE.sub("_", str(company_name or "").strip().lower()).strip("_")
    slug = slug[:40] or "company"
    return f"erp_{slug}"


def _next_unique_db_name(cursor, company_name: str) -> str:
    base = _slugify_company(company_name)
    candidate = base
    suffix = 2
    while True:
        cursor.execute("SELECT 1 FROM saas_company WHERE db_name = %s LIMIT 1", [candidate])
        if not cursor.fetchone():
            return tenant_db.validate_db_name(candidate)
        candidate = f"{base[:45]}_{suffix}"
        suffix += 1


def _next_company_code(cursor) -> str:
    cursor.execute("SELECT id FROM saas_company ORDER BY id DESC LIMIT 1 FOR UPDATE")
    row = cursor.fetchone()
    seq = (int(row[0]) + 1) if row else 1
    candidate = f"CMP-{seq:04d}"
    while True:
        cursor.execute("SELECT 1 FROM saas_company WHERE company_code = %s LIMIT 1", [candidate])
        if not cursor.fetchone():
            return candidate
        seq += 1
        candidate = f"CMP-{seq:04d}"


def _extract_bearer_token(request) -> str:
    header = request.META.get("HTTP_AUTHORIZATION", "") or ""
    if header.startswith("Bearer "):
        return header[7:].strip()
    return ""


def _create_session(cursor, *, user_id: int, company_id: int, db_name: str) -> str:
    raw_token = secrets.token_urlsafe(48)
    expires_at = (datetime.utcnow() + timedelta(days=_SESSION_TTL_DAYS)).strftime("%Y-%m-%d %H:%M:%S")
    cursor.execute(
        """
        INSERT INTO saas_session (token_hash, user_id, company_id, db_name, expires_at)
        VALUES (%s, %s, %s, %s, %s)
        """,
        [_hash_token(raw_token), user_id, company_id, db_name, expires_at],
    )
    return raw_token


def _resolve_session(raw_token: str) -> dict | None:
    if not raw_token:
        return None
    ensure_saas_tables()
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    with tenant_db.get_main_connection().cursor() as cursor:
        cursor.execute(
            """
            SELECT
                s.id, s.expires_at, s.revoked_at,
                u.id, u.full_name, u.email, u.role, u.is_active,
                c.id, c.company_code, c.company_name, c.db_name, c.currency, c.status
            FROM saas_session s
            INNER JOIN saas_user u ON u.id = s.user_id
            INNER JOIN saas_company c ON c.id = s.company_id
            WHERE s.token_hash = %s
            LIMIT 1
            """,
            [_hash_token(raw_token)],
        )
        row = cursor.fetchone()
    if not row:
        return None
    (
        sess_id, expires_at, revoked_at,
        user_id, full_name, email, role, is_active,
        company_id, company_code, company_name, db_name, currency, comp_status,
    ) = row
    exp_str = expires_at.strftime("%Y-%m-%d %H:%M:%S") if hasattr(expires_at, "strftime") else str(expires_at)
    if revoked_at is not None or exp_str < now_str:
        return None
    if not is_active or comp_status != "Active":
        return None
    return {
        "session_id": sess_id,
        "user": {
            "id": user_id,
            "full_name": full_name,
            "email": email,
            "role": role,
        },
        "company": {
            "id": company_id,
            "company_code": company_code,
            "company_name": company_name,
            "db_name": db_name,
            "currency": currency,
        },
    }


# ============================================================================
# TENANT AUTH MIDDLEWARE
# ============================================================================
class TenantAuthMiddleware:
    """
    Resolves Bearer session tokens from `erp_core`, authenticates protected API
    routes, and binds the current request to that company's dedicated database.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method == "OPTIONS":
            return self.get_response(request)

        path = request.path or ""
        needs_auth = any(path.startswith(p) for p in _PROTECTED_PREFIXES) or path in _AUTH_OPTIONAL_PATHS
        if not needs_auth:
            return self.get_response(request)

        token = _extract_bearer_token(request)
        resolved = _resolve_session(token) if token else None
        if not resolved:
            return JsonResponse({"error": "Authentication required. Please log in."}, status=401)

        request.auth_user = resolved["user"]
        request.auth_company = resolved["company"]
        request.auth_token_hash = _hash_token(token)

        tenant_db.set_current_tenant(resolved["company"]["db_name"])
        try:
            # Enforce granular RBAC permissions for every protected API request
            if any(path.startswith(p) for p in _PROTECTED_PREFIXES):
                allowed, err_msg = permissions_rbac.check_request_permission(
                    path, request.method, resolved["user"]
                )
                if not allowed:
                    return JsonResponse({"error": err_msg}, status=403)
            return self.get_response(request)
        finally:
            tenant_db.clear_current_tenant()


# ============================================================================
# PUBLIC AUTH ENDPOINTS
# ============================================================================
@api_view(["POST"])
def signup_view(request):
    """Create a new company, provision its isolated MySQL DB, and create the Owner user."""
    ensure_saas_tables()
    data = request.data or {}
    company_name = str(data.get("company_name") or "").strip()[:255]
    full_name = str(data.get("full_name") or "").strip()[:150]
    email = str(data.get("email") or "").strip().lower()[:150]
    password = str(data.get("password") or "")
    currency = str(data.get("currency") or "INR").strip().upper()[:16] or "INR"

    if not company_name:
        return Response({"error": "Company Name is required."}, status=http_status.HTTP_400_BAD_REQUEST)
    if not full_name:
        return Response({"error": "Full Name is required."}, status=http_status.HTTP_400_BAD_REQUEST)
    if not email or not _EMAIL_RE.match(email):
        return Response({"error": "Enter a valid email address."}, status=http_status.HTTP_400_BAD_REQUEST)
    if len(password) < 8:
        return Response({"error": "Password must be at least 8 characters long."}, status=http_status.HTTP_400_BAD_REQUEST)

    main_conn = tenant_db.get_main_connection()
    with transaction.atomic(using="default"):
        with main_conn.cursor() as cursor:
            cursor.execute("SELECT 1 FROM saas_user WHERE email = %s LIMIT 1", [email])
            if cursor.fetchone():
                return Response(
                    {"error": "An account with this email already exists. Please log in."},
                    status=http_status.HTTP_400_BAD_REQUEST,
                )
            company_code = _next_company_code(cursor)
            db_name = _next_unique_db_name(cursor, company_name)
            cursor.execute(
                """
                INSERT INTO saas_company (company_code, company_name, db_name, currency, status, created_by_email)
                VALUES (%s, %s, %s, %s, 'Provisioning', %s)
                """,
                [company_code, company_name, db_name, currency, email],
            )
            company_id = cursor.lastrowid

    # Provision the company's dedicated MySQL database outside the main-DB transaction
    try:
        db_migrate.setup_database(
            db_name=db_name,
            company_name=company_name,
            currency=currency,
            run_django_migrate=False,
            seed_defaults=True,
            verbosity=0,
        )
    except Exception as exc:
        with main_conn.cursor() as cursor:
            cursor.execute(
                "UPDATE saas_company SET status='Failed', error_message=%s WHERE id=%s",
                [str(exc)[:1000], company_id],
            )
        return Response(
            {"error": "Could not set up company workspace. Please try again."},
            status=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    pw_hash = make_password(password)
    with transaction.atomic(using="default"):
        with main_conn.cursor() as cursor:
            cursor.execute(
                "UPDATE saas_company SET status='Active', error_message='' WHERE id=%s",
                [company_id],
            )
            cursor.execute(
                """
                INSERT INTO saas_user (company_id, db_name, full_name, email, password_hash, role, is_active, last_login_at)
                VALUES (%s, %s, %s, %s, %s, 'Owner', 1, NOW())
                """,
                [company_id, db_name, full_name, email, pw_hash],
            )
            user_id = cursor.lastrowid
            token = _create_session(cursor, user_id=user_id, company_id=company_id, db_name=db_name)

    return Response(
        {
            "token": token,
            "user": {"id": user_id, "full_name": full_name, "email": email, "role": "Owner"},
            "company": {
                "id": company_id,
                "company_code": company_code,
                "company_name": company_name,
                "currency": currency,
            },
            "permissions": permissions_rbac.get_effective_permissions(user_id, "Owner"),
        },
        status=http_status.HTTP_201_CREATED,
    )


@api_view(["POST"])
def login_view(request):
    """Authenticate email & password against the main DB and issue a tenant-bound token."""
    ensure_saas_tables()
    data = request.data or {}
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    if not email or not password:
        return Response({"error": "Email and password are required."}, status=http_status.HTTP_400_BAD_REQUEST)

    main_conn = tenant_db.get_main_connection()
    with main_conn.cursor() as cursor:
        cursor.execute(
            """
            SELECT
                u.id, u.full_name, u.email, u.password_hash, u.role, u.is_active,
                c.id, c.company_code, c.company_name, c.db_name, c.currency, c.status
            FROM saas_user u
            INNER JOIN saas_company c ON c.id = u.company_id
            WHERE u.email = %s
            LIMIT 1
            """,
            [email],
        )
        row = cursor.fetchone()

    if not row:
        return Response({"error": "Invalid email or password."}, status=http_status.HTTP_401_UNAUTHORIZED)

    (
        user_id, full_name, user_email, pw_hash, role, is_active,
        company_id, company_code, company_name, db_name, currency, comp_status,
    ) = row

    if not check_password(password, pw_hash):
        return Response({"error": "Invalid email or password."}, status=http_status.HTTP_401_UNAUTHORIZED)
    if not is_active:
        return Response({"error": "This user account has been disabled."}, status=http_status.HTTP_403_FORBIDDEN)
    if comp_status != "Active":
        return Response({"error": "Company workspace is not active."}, status=http_status.HTTP_403_FORBIDDEN)

    with transaction.atomic(using="default"):
        with main_conn.cursor() as cursor:
            cursor.execute("UPDATE saas_user SET last_login_at = NOW() WHERE id = %s", [user_id])
            token = _create_session(cursor, user_id=user_id, company_id=company_id, db_name=db_name)

    tenant_db.set_current_tenant(db_name)
    try:
        effective_perms = permissions_rbac.get_effective_permissions(user_id, role)
    finally:
        tenant_db.clear_current_tenant()

    return Response({
        "token": token,
        "user": {"id": user_id, "full_name": full_name, "email": user_email, "role": role},
        "company": {
            "id": company_id,
            "company_code": company_code,
            "company_name": company_name,
            "currency": currency,
        },
        "permissions": effective_perms,
    })


@api_view(["POST"])
def logout_view(request):
    token_hash = getattr(request, "auth_token_hash", "")
    if token_hash:
        with tenant_db.get_main_connection().cursor() as cursor:
            cursor.execute(
                "UPDATE saas_session SET revoked_at = NOW() WHERE token_hash = %s",
                [token_hash],
            )
    return Response({"ok": True})


@api_view(["GET"])
def me_view(request):
    auth_user = getattr(request, "auth_user", None) or {}
    company = getattr(request, "auth_company", {})
    effective_perms = permissions_rbac.get_effective_permissions(
        auth_user.get("id"), auth_user.get("role")
    )
    return Response({
        "user": getattr(request, "auth_user", None),
        "company": {
            "id": company.get("id"),
            "company_code": company.get("company_code"),
            "company_name": company.get("company_name"),
            "currency": company.get("currency"),
        },
        "permissions": effective_perms,
    })


@api_view(["GET", "POST"])
def company_users_view(request):
    """List or create users belonging to the authenticated company inside the main DB."""
    ensure_saas_tables()
    auth_user = getattr(request, "auth_user", {})
    auth_company = getattr(request, "auth_company", {})
    company_id = auth_company.get("id")
    db_name = auth_company.get("db_name")
    main_conn = tenant_db.get_main_connection()

    if request.method == "GET":
        import pagination
        limit, offset = pagination.parse_pagination(request.query_params, allow_all=True)
        q = pagination.clean_search(request.query_params)
        clauses, args = ["company_id = %s"], [company_id]
        if q:
            like = pagination.make_like(q)
            clauses.append("(full_name LIKE %s OR email LIKE %s OR role LIKE %s)")
            args.extend([like, like, like])
        where_sql = pagination.build_where(clauses)
        with main_conn.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM saas_user {where_sql}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(
                f"""
                SELECT id, full_name, email, role, is_active, last_login_at, created_at
                FROM saas_user
                {where_sql}
                ORDER BY id ASC
                LIMIT %s OFFSET %s
                """,
                args + [limit, offset],
            )
            cols = [c[0] for c in cursor.description]
            results = []
            for r in cursor.fetchall():
                d = {}
                for k, v in zip(cols, r):
                    d[k] = v.isoformat() if hasattr(v, "isoformat") else v
                results.append(d)
        return Response(pagination.paginated_envelope(results, total, limit, offset))

    # POST: Allowed for Owner/Admin or users granted `users.members` Create via RBAC middleware
    allowed_create, err_create = permissions_rbac.check_request_permission(
        "/api/company/users/", "POST", auth_user
    )
    if not allowed_create:
        return Response(
            {"error": err_create},
            status=http_status.HTTP_403_FORBIDDEN,
        )

    data = request.data or {}
    full_name = str(data.get("full_name") or "").strip()[:150]
    email = str(data.get("email") or "").strip().lower()[:150]
    password = str(data.get("password") or "")
    role = str(data.get("role") or "User").strip()
    if role not in {"Admin", "User"}:
        role = "User"
    preset_key = str(data.get("preset") or "").strip().lower()

    if not full_name:
        return Response({"error": "Full Name is required."}, status=http_status.HTTP_400_BAD_REQUEST)
    if not email or not _EMAIL_RE.match(email):
        return Response({"error": "Enter a valid email address."}, status=http_status.HTTP_400_BAD_REQUEST)
    if len(password) < 8:
        return Response({"error": "Password must be at least 8 characters long."}, status=http_status.HTTP_400_BAD_REQUEST)

    with transaction.atomic(using="default"):
        with main_conn.cursor() as cursor:
            cursor.execute("SELECT 1 FROM saas_user WHERE email = %s LIMIT 1", [email])
            if cursor.fetchone():
                return Response(
                    {"error": "This email is already registered."},
                    status=http_status.HTTP_400_BAD_REQUEST,
                )
            cursor.execute(
                """
                INSERT INTO saas_user (company_id, db_name, full_name, email, password_hash, role, is_active)
                VALUES (%s, %s, %s, %s, %s, %s, 1)
                """,
                [company_id, db_name, full_name, email, make_password(password), role],
            )
            new_id = cursor.lastrowid

    # Apply initial permission preset inside the company's tenant DB
    applied_preset = None
    if preset_key and preset_key in permissions_rbac._PRESET_KEYS:
        permissions_rbac.apply_preset_to_user(
            new_id, preset_key, updated_by_user_id=auth_user.get("id")
        )
        applied_preset = preset_key
    elif role == "User":
        # Default new standard users to Read-Only Viewer if no explicit preset was passed
        permissions_rbac.apply_preset_to_user(
            new_id, "read_only", updated_by_user_id=auth_user.get("id")
        )
        applied_preset = "read_only"

    return Response(
        {
            "id": new_id,
            "full_name": full_name,
            "email": email,
            "role": role,
            "is_active": 1,
            "preset": applied_preset,
        },
        status=http_status.HTTP_201_CREATED,
    )
