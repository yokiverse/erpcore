"""
Single-file Customer Backend Module (erp_core/backend/customer.py)

Contains:
- Idempotent MySQL InnoDB DDL (`_CUSTOMER_DDL` / `ensure_customer_tables`):
    1. customer
    2. customer_contact_details (multiple contacts per customer, single primary enforced)
- Auto-code generation (`CUST-0001`, ...) when `customer_code` is blank.
- Atomic create / update handlers with strict single-primary contact normalization.
- DRF API endpoints:
    GET/POST /api/customers/
    GET/PUT  /api/customers/<path:customer_code>/
"""

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from tenant_db import connection, get_current_tenant_db, tenant_atomic
from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

_CUSTOMER_DDL = [
    """
    CREATE TABLE IF NOT EXISTS customer (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        customer_code VARCHAR(64) NOT NULL UNIQUE,
        customer_name VARCHAR(255) NOT NULL,
        customer_type VARCHAR(32) NOT NULL DEFAULT 'Company',
        customer_group VARCHAR(100) NOT NULL DEFAULT 'Commercial',
        territory VARCHAR(100) DEFAULT 'India',
        tax_id VARCHAR(64) DEFAULT '',
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        price_list VARCHAR(100) DEFAULT 'Standard Selling',
        payment_terms VARCHAR(100) DEFAULT 'Net 30',
        credit_limit DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        receivable_account VARCHAR(64) DEFAULT '1200',
        website VARCHAR(255) DEFAULT '',
        billing_address TEXT,
        shipping_address TEXT,
        notes TEXT,
        is_frozen TINYINT(1) NOT NULL DEFAULT 0,
        disabled TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_cust_name (customer_name),
        INDEX idx_cust_group (customer_group)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS customer_contact_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        contact_name VARCHAR(150) NOT NULL,
        designation VARCHAR(100) DEFAULT '',
        department VARCHAR(100) DEFAULT '',
        phone VARCHAR(40) DEFAULT '',
        mobile VARCHAR(40) DEFAULT '',
        email VARCHAR(150) DEFAULT '',
        is_primary TINYINT(1) NOT NULL DEFAULT 0,
        notes VARCHAR(255) DEFAULT '',
        INDEX idx_ccd_parent (parent_id),
        INDEX idx_ccd_primary (parent_id, is_primary),
        CONSTRAINT fk_ccd_parent FOREIGN KEY (parent_id)
            REFERENCES customer(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

_TWO_DP = Decimal("0.01")
_TABLES_READY_DBS = set()


def ensure_customer_tables(force: bool = False) -> None:
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    with connection.cursor() as cursor:
        for ddl in _CUSTOMER_DDL:
            cursor.execute(ddl)
    _TABLES_READY_DBS.add(db_key)


def _str(val, default: str = "", max_len: int | None = None) -> str:
    text = default if val is None else str(val).strip()
    return text[:max_len] if max_len else text


def _dec(val, default: str = "0.00") -> Decimal:
    if val is None or val == "":
        return Decimal(default).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    try:
        return Decimal(str(val)).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric value: {val!r}") from exc


def _bool(val) -> int:
    return 1 if val is True or str(val).lower() in {"1", "true", "yes", "on"} else 0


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


def _next_customer_code(cursor) -> str:
    cursor.execute(
        "SELECT customer_code FROM customer WHERE customer_code LIKE 'CUST-%' ORDER BY id DESC LIMIT 1 FOR UPDATE"
    )
    row = cursor.fetchone()
    seq = 1
    if row:
        try:
            seq = int(str(row[0]).split("-")[-1]) + 1
        except (ValueError, IndexError):
            seq = 1
    candidate = f"CUST-{seq:04d}"
    while True:
        cursor.execute("SELECT 1 FROM customer WHERE customer_code = %s LIMIT 1", [candidate])
        if not cursor.fetchone():
            return candidate
        seq += 1
        candidate = f"CUST-{seq:04d}"


def _normalize_contacts(raw_contacts: list | None) -> list[tuple]:
    """
    Clean contact rows and enforce strictly ONE `is_primary = 1`:
    - Ignores blank rows without a contact_name.
    - If multiple rows have is_primary truthy, keeps ONLY the last checked one.
    - If rows exist and none is marked primary, automatically marks row 1 as primary.
    """
    cleaned = []
    last_primary_pos = -1

    for row in (raw_contacts or []):
        name = _str(row.get("contact_name") or row.get("contactName"), "", 150)
        if not name:
            continue
        is_prim = _bool(row.get("is_primary") if "is_primary" in row else row.get("isPrimary"))
        if is_prim:
            last_primary_pos = len(cleaned)
        cleaned.append({
            "contact_name": name,
            "designation": _str(row.get("designation"), "", 100),
            "department": _str(row.get("department"), "", 100),
            "phone": _str(row.get("phone"), "", 40),
            "mobile": _str(row.get("mobile"), "", 40),
            "email": _str(row.get("email"), "", 150),
            "notes": _str(row.get("notes"), "", 255),
        })

    if not cleaned:
        return []

    if last_primary_pos < 0:
        last_primary_pos = 0

    return [
        (
            idx,
            c["contact_name"],
            c["designation"],
            c["department"],
            c["phone"],
            c["mobile"],
            c["email"],
            1 if (idx - 1) == last_primary_pos else 0,
            c["notes"],
        )
        for idx, c in enumerate(cleaned, start=1)
    ]


def _extract_primary_summary(contacts: list[tuple]) -> dict:
    for c in contacts:
        if c[7] == 1:
            return {
                "primary_contact_name": c[1],
                "primary_phone": c[4],
                "primary_mobile": c[5],
                "primary_email": c[6],
            }
    return {
        "primary_contact_name": "",
        "primary_phone": "",
        "primary_mobile": "",
        "primary_email": "",
    }


def _create_customer(payload: dict) -> dict:
    ensure_customer_tables()
    customer_name = _str(payload.get("customer_name") or payload.get("customerName"), "", 255)
    if not customer_name:
        raise ValueError("Customer Name is required.")

    raw_code = _str(payload.get("customer_code") or payload.get("customerCode"), "", 64)
    contacts = _normalize_contacts(payload.get("contacts"))

    with tenant_atomic():
        with connection.cursor() as cursor:
            if raw_code:
                cursor.execute("SELECT 1 FROM customer WHERE customer_code = %s LIMIT 1", [raw_code])
                if cursor.fetchone():
                    raise ValueError(f"Customer Code '{raw_code}' already exists.")
                customer_code = raw_code
            else:
                customer_code = _next_customer_code(cursor)

            cursor.execute(
                """
                INSERT INTO customer (
                    customer_code, customer_name, customer_type, customer_group, territory,
                    tax_id, currency, price_list, payment_terms, credit_limit,
                    receivable_account, website, billing_address, shipping_address,
                    notes, is_frozen, disabled
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [
                    customer_code,
                    customer_name,
                    _str(payload.get("customer_type"), "Company", 32),
                    _str(payload.get("customer_group"), "Commercial", 100),
                    _str(payload.get("territory"), "India", 100),
                    _str(payload.get("tax_id"), "", 64),
                    _str(payload.get("currency"), "INR", 16),
                    _str(payload.get("price_list"), "Standard Selling", 100),
                    _str(payload.get("payment_terms"), "Net 30", 100),
                    _dec(payload.get("credit_limit")),
                    _str(payload.get("receivable_account"), "1200", 64),
                    _str(payload.get("website"), "", 255),
                    _str(payload.get("billing_address")),
                    _str(payload.get("shipping_address")),
                    _str(payload.get("notes")),
                    _bool(payload.get("is_frozen", False)),
                    _bool(payload.get("disabled", False)),
                ],
            )
            parent_id = cursor.lastrowid
            if contacts:
                cursor.executemany(
                    """
                    INSERT INTO customer_contact_details (
                        parent_id, idx, contact_name, designation, department,
                        phone, mobile, email, is_primary, notes
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *c) for c in contacts],
                )

    return {
        "id": parent_id,
        "customer_code": customer_code,
        "customer_name": customer_name,
        "currency": _str(payload.get("currency"), "INR", 16),
        "payment_terms": _str(payload.get("payment_terms"), "Net 30", 100),
        "billing_address": _str(payload.get("billing_address")),
        "shipping_address": _str(payload.get("shipping_address")),
        "contacts_count": len(contacts),
        **_extract_primary_summary(contacts),
    }


def _update_customer(customer_code: str, payload: dict) -> dict:
    ensure_customer_tables()
    customer_name = _str(payload.get("customer_name") or payload.get("customerName"), "", 255)
    if not customer_name:
        raise ValueError("Customer Name is required.")

    contacts = _normalize_contacts(payload.get("contacts"))

    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id FROM customer WHERE customer_code = %s FOR UPDATE",
                [customer_code],
            )
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Customer '{customer_code}' not found.")
            parent_id = row[0]

            cursor.execute(
                """
                UPDATE customer SET
                    customer_name=%s, customer_type=%s, customer_group=%s, territory=%s,
                    tax_id=%s, currency=%s, price_list=%s, payment_terms=%s, credit_limit=%s,
                    receivable_account=%s, website=%s, billing_address=%s, shipping_address=%s,
                    notes=%s, is_frozen=%s, disabled=%s
                WHERE id=%s
                """,
                [
                    customer_name,
                    _str(payload.get("customer_type"), "Company", 32),
                    _str(payload.get("customer_group"), "Commercial", 100),
                    _str(payload.get("territory"), "India", 100),
                    _str(payload.get("tax_id"), "", 64),
                    _str(payload.get("currency"), "INR", 16),
                    _str(payload.get("price_list"), "Standard Selling", 100),
                    _str(payload.get("payment_terms"), "Net 30", 100),
                    _dec(payload.get("credit_limit")),
                    _str(payload.get("receivable_account"), "1200", 64),
                    _str(payload.get("website"), "", 255),
                    _str(payload.get("billing_address")),
                    _str(payload.get("shipping_address")),
                    _str(payload.get("notes")),
                    _bool(payload.get("is_frozen", False)),
                    _bool(payload.get("disabled", False)),
                    parent_id,
                ],
            )
            cursor.execute("DELETE FROM customer_contact_details WHERE parent_id = %s", [parent_id])
            if contacts:
                cursor.executemany(
                    """
                    INSERT INTO customer_contact_details (
                        parent_id, idx, contact_name, designation, department,
                        phone, mobile, email, is_primary, notes
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *c) for c in contacts],
                )

    return {
        "id": parent_id,
        "customer_code": customer_code,
        "customer_name": customer_name,
        "contacts_count": len(contacts),
        **_extract_primary_summary(contacts),
    }


def _list_customers() -> list[dict]:
    ensure_customer_tables()
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT
                c.*,
                COALESCE(pc.contact_name, '') AS primary_contact_name,
                COALESCE(pc.phone, '') AS primary_phone,
                COALESCE(pc.mobile, '') AS primary_mobile,
                COALESCE(pc.email, '') AS primary_email,
                (SELECT COUNT(*) FROM customer_contact_details d WHERE d.parent_id = c.id) AS contacts_count
            FROM customer c
            LEFT JOIN customer_contact_details pc
                ON pc.parent_id = c.id AND pc.is_primary = 1
            ORDER BY c.id DESC
            """
        )
        return _rows_to_dicts(cursor)


def _get_customer(customer_code: str) -> dict | None:
    ensure_customer_tables()
    with connection.cursor() as cursor:
        cursor.execute("SELECT * FROM customer WHERE customer_code = %s LIMIT 1", [customer_code])
        rows = _rows_to_dicts(cursor)
        if not rows:
            return None
        doc = rows[0]
        cursor.execute(
            """
            SELECT id, idx, contact_name, designation, department,
                   phone, mobile, email, is_primary, notes
            FROM customer_contact_details
            WHERE parent_id = %s
            ORDER BY is_primary DESC, idx ASC
            """,
            [doc["id"]],
        )
        doc["contacts"] = _rows_to_dicts(cursor)
        primary = next((x for x in doc["contacts"] if x.get("is_primary")), None)
        doc["primary_contact_name"] = primary["contact_name"] if primary else ""
        doc["primary_mobile"] = primary["mobile"] if primary else ""
        doc["primary_email"] = primary["email"] if primary else ""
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
def customers_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_customer(request.data or {}), http_status.HTTP_201_CREATED)
    return _wrap(lambda: {"results": _list_customers()})


@api_view(["GET", "PUT"])
def customer_detail_view(request, customer_code: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_customer(customer_code, request.data or {}))

    def _get():
        doc = _get_customer(customer_code)
        if not doc:
            raise LookupError(f"Customer '{customer_code}' not found.")
        return doc

    return _wrap(_get)
