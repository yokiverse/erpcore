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


def _list_customers(params=None) -> dict:
    import pagination
    ensure_customer_tables()
    limit, offset = pagination.parse_pagination(params, allow_all=True)
    clauses, args = [], []
    q = pagination.clean_search(params)
    if q:
        like = pagination.make_like(q)
        clauses.append("(c.customer_code LIKE %s OR c.customer_name LIKE %s)")
        args.extend([like, like])
    st = pagination.clean_status(params)
    if st == "Active":
        clauses.append("c.disabled = 0 AND c.is_frozen = 0")
    elif st == "Disabled":
        clauses.append("c.disabled = 1")
    elif st == "Frozen":
        clauses.append("c.is_frozen = 1")
    where_sql = pagination.build_where(clauses)
    with connection.cursor() as cursor:
        cursor.execute(f"SELECT COUNT(*) FROM customer c {where_sql}", args)
        total = int((cursor.fetchone() or [0])[0] or 0)
        cursor.execute(
            f"""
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
            {where_sql}
            ORDER BY c.id DESC
            LIMIT %s OFFSET %s
            """,
            args + [limit, offset],
        )
        rows = _rows_to_dicts(cursor)
    return pagination.paginated_envelope(rows, total, limit, offset)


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
    return _wrap(lambda: _list_customers(request.query_params))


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


# ============================================================================
# CRM MODULE — 9 TENANT TABLES (Leads, Opportunities, Quotations, Activities, Setup)
# ============================================================================
from datetime import date as _crm_date  # noqa: E402
import revision_engine as _revision_engine  # noqa: E402

_FOUR_DP = Decimal("0.0001")
_HUNDRED = Decimal("100")
_CRM_READY_DBS = set()

_CRM_DDL = [
    """
    CREATE TABLE IF NOT EXISTS crm_sales_stage (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        stage_name VARCHAR(80) NOT NULL UNIQUE,
        default_probability DECIMAL(5, 2) NOT NULL DEFAULT 10.00,
        sort_order INT NOT NULL DEFAULT 1,
        is_won TINYINT(1) NOT NULL DEFAULT 0,
        is_lost TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_lead_source (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(80) NOT NULL UNIQUE,
        description VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_lost_reason (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL UNIQUE,
        description VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_lead (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        lead_name VARCHAR(150) NOT NULL,
        company_name VARCHAR(200) DEFAULT '',
        salutation VARCHAR(24) DEFAULT '',
        email VARCHAR(150) DEFAULT '',
        phone VARCHAR(40) DEFAULT '',
        mobile VARCHAR(40) DEFAULT '',
        whatsapp_no VARCHAR(40) DEFAULT '',
        website VARCHAR(255) DEFAULT '',
        job_title VARCHAR(120) DEFAULT '',
        source VARCHAR(80) DEFAULT '',
        industry VARCHAR(100) DEFAULT '',
        market_segment VARCHAR(100) DEFAULT '',
        territory VARCHAR(100) DEFAULT 'India',
        request_type VARCHAR(64) DEFAULT 'Product Enquiry',
        no_of_employees VARCHAR(32) DEFAULT '',
        lead_owner VARCHAR(120) DEFAULT '',
        qualification_status VARCHAR(32) NOT NULL DEFAULT 'In Process',
        status VARCHAR(32) NOT NULL DEFAULT 'Lead',
        address TEXT,
        city VARCHAR(80) DEFAULT '',
        state VARCHAR(80) DEFAULT '',
        country VARCHAR(80) DEFAULT 'India',
        next_followup_date DATE NULL,
        converted_customer_code VARCHAR(64) DEFAULT '',
        lost_reason VARCHAR(150) DEFAULT '',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_lead_status (status),
        INDEX idx_lead_owner (lead_owner),
        INDEX idx_lead_followup (next_followup_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_opportunity (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        title VARCHAR(200) NOT NULL,
        opportunity_from VARCHAR(24) NOT NULL DEFAULT 'Lead',
        party_code VARCHAR(64) NOT NULL,
        party_name VARCHAR(255) NOT NULL,
        contact_name VARCHAR(150) DEFAULT '',
        contact_email VARCHAR(150) DEFAULT '',
        contact_mobile VARCHAR(40) DEFAULT '',
        opportunity_type VARCHAR(48) NOT NULL DEFAULT 'Sales',
        sales_stage VARCHAR(80) NOT NULL DEFAULT 'Qualification',
        probability DECIMAL(5, 2) NOT NULL DEFAULT 15.00,
        expected_closing DATE NULL,
        transaction_date DATE NOT NULL,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        estimated_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        source VARCHAR(80) DEFAULT '',
        campaign VARCHAR(120) DEFAULT '',
        territory VARCHAR(100) DEFAULT 'India',
        owner VARCHAR(120) DEFAULT '',
        status VARCHAR(32) NOT NULL DEFAULT 'Open',
        lost_reason VARCHAR(150) DEFAULT '',
        lost_notes TEXT,
        converted_customer_code VARCHAR(64) DEFAULT '',
        converted_sales_order_no VARCHAR(64) DEFAULT '',
        remarks TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_opp_stage (sales_stage),
        INDEX idx_opp_status (status),
        INDEX idx_opp_party (opportunity_from, party_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_opportunity_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        item_name VARCHAR(255) DEFAULT '',
        description TEXT,
        qty DECIMAL(18, 4) NOT NULL DEFAULT 1.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_oppd_parent (parent_id),
        CONSTRAINT fk_oppd_parent FOREIGN KEY (parent_id)
            REFERENCES crm_opportunity(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_quotation (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        quotation_to VARCHAR(24) NOT NULL DEFAULT 'Customer',
        party_code VARCHAR(64) NOT NULL,
        party_name VARCHAR(255) NOT NULL,
        opportunity_no VARCHAR(64) DEFAULT '',
        contact_name VARCHAR(150) DEFAULT '',
        contact_email VARCHAR(150) DEFAULT '',
        contact_mobile VARCHAR(40) DEFAULT '',
        billing_address TEXT,
        shipping_address TEXT,
        transaction_date DATE NOT NULL,
        valid_till DATE NULL,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        price_list VARCHAR(100) DEFAULT 'Standard Selling',
        payment_terms VARCHAR(100) DEFAULT 'Net 30',
        owner VARCHAR(120) DEFAULT '',
        apply_discount_on VARCHAR(32) NOT NULL DEFAULT 'Grand Total',
        additional_discount_pct DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        additional_discount_amt DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_qty DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
        net_subtotal DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        tax_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        rounding_adjustment DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        grand_total DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        terms TEXT,
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        converted_sales_order_no VARCHAR(64) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_qtn_party (quotation_to, party_code),
        INDEX idx_qtn_opp (opportunity_no),
        INDEX idx_qtn_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_quotation_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        item_code VARCHAR(100) NOT NULL,
        description TEXT,
        qty DECIMAL(18, 4) NOT NULL DEFAULT 1.0000,
        uom VARCHAR(32) DEFAULT 'Nos',
        rate DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        discount_pct DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        tax_rate DECIMAL(7, 2) NOT NULL DEFAULT 0.00,
        line_net DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_tax DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        line_amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_qtnd_parent (parent_id),
        CONSTRAINT fk_qtnd_parent FOREIGN KEY (parent_id)
            REFERENCES crm_quotation(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS crm_activity (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        activity_type VARCHAR(32) NOT NULL DEFAULT 'Call',
        reference_type VARCHAR(32) NOT NULL,
        reference_no VARCHAR(64) NOT NULL,
        reference_name VARCHAR(255) DEFAULT '',
        subject VARCHAR(200) NOT NULL,
        description TEXT,
        due_date DATE NULL,
        due_time VARCHAR(16) DEFAULT '',
        owner VARCHAR(120) DEFAULT '',
        priority VARCHAR(16) NOT NULL DEFAULT 'Medium',
        status VARCHAR(24) NOT NULL DEFAULT 'Open',
        outcome VARCHAR(255) DEFAULT '',
        completed_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_act_ref (reference_type, reference_no),
        INDEX idx_act_due (due_date, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

DEFAULT_SALES_STAGES = [
    ("Qualification", 15, 1, 0, 0),
    ("Needs Analysis", 30, 2, 0, 0),
    ("Proposal / Quote", 60, 3, 0, 0),
    ("Negotiation", 80, 4, 0, 0),
    ("Closed Won", 100, 5, 1, 0),
    ("Closed Lost", 0, 6, 0, 1),
]

DEFAULT_LEAD_SOURCES = [
    ("Website", "Inbound website enquiry"),
    ("Walk-In", "Direct walk-in visitor"),
    ("Referral", "Customer or partner referral"),
    ("Cold Call", "Outbound sales call"),
    ("Social Media", "Social channel lead"),
    ("Exhibition", "Trade show or event"),
    ("Partner", "Channel partner lead"),
    ("Email Campaign", "Marketing email campaign"),
]

DEFAULT_LOST_REASONS = [
    ("Price Too High", "Pricing above prospect budget"),
    ("Went to Competitor", "Selected another vendor"),
    ("No Budget", "Budget frozen or unavailable"),
    ("Delayed Project", "Purchase timeline postponed"),
    ("Feature Gap", "Missing required specification"),
    ("Unresponsive", "No response after follow-ups"),
]


def seed_crm_defaults(cursor) -> None:
    for stage_name, prob, order, is_won, is_lost in DEFAULT_SALES_STAGES:
        cursor.execute(
            """
            INSERT IGNORE INTO crm_sales_stage (stage_name, default_probability, sort_order, is_won, is_lost)
            VALUES (%s, %s, %s, %s, %s)
            """,
            [stage_name, prob, order, is_won, is_lost],
        )
    for name, desc in DEFAULT_LEAD_SOURCES:
        cursor.execute(
            "INSERT IGNORE INTO crm_lead_source (name, description) VALUES (%s, %s)",
            [name, desc],
        )
    for name, desc in DEFAULT_LOST_REASONS:
        cursor.execute(
            "INSERT IGNORE INTO crm_lost_reason (name, description) VALUES (%s, %s)",
            [name, desc],
        )


def ensure_crm_tables(force: bool = False) -> None:
    ensure_customer_tables(force=force)
    db_key = get_current_tenant_db()
    if db_key in _CRM_READY_DBS and not force:
        return
    with connection.cursor() as cursor:
        for ddl in _CRM_DDL:
            cursor.execute(ddl)
        _revision_engine.ensure_revision_columns(cursor, "crm_quotation")
        seed_crm_defaults(cursor)
    _CRM_READY_DBS.add(db_key)


def _crm_date_str(val, *, default_today: bool = False) -> str | None:
    raw = str(val or "").strip()
    if not raw:
        return _crm_date.today().isoformat() if default_today else None
    return raw[:10]


def _crm_dec(val, default: str = "0.00", quant: Decimal = _TWO_DP) -> Decimal:
    if val is None or str(val).strip() == "":
        return Decimal(default).quantize(quant, rounding=ROUND_HALF_UP)
    try:
        return Decimal(str(val)).quantize(quant, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric value: {val!r}") from exc


def _crm_next_doc_no(cursor, table_name: str, prefix_code: str) -> str:
    prefix = f"{prefix_code}-{_crm_date.today().year}-"
    cursor.execute(
        f"SELECT doc_no FROM {table_name} WHERE doc_no LIKE %s ORDER BY id DESC LIMIT 100",
        [f"{prefix}%"],
    )
    max_seq = 0
    for (existing,) in cursor.fetchall():
        base = _revision_engine.get_base_doc_no(existing)
        if base.startswith(prefix):
            tail = base[len(prefix):]
            if tail.isdigit():
                max_seq = max(max_seq, int(tail))
    return f"{prefix}{max_seq + 1:04d}"


def _calc_quote_totals(net_sub: Decimal, tax_tot: Decimal, apply_on: str, disc_pct: Decimal, disc_amt: Decimal):
    pre_round = net_sub + tax_tot
    base = net_sub if apply_on == "Net Total" else pre_round
    if disc_amt > 0:
        eff_disc = disc_amt
    elif disc_pct > 0:
        eff_disc = (base * disc_pct / _HUNDRED).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    else:
        eff_disc = Decimal("0.00")
    raw = max(Decimal("0.00"), pre_round - eff_disc)
    gt = raw.quantize(Decimal("1"), rounding=ROUND_HALF_UP).quantize(_TWO_DP)
    adj = (gt - raw).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    return gt, adj


def _convert_lead_to_customer_on_cursor(cursor, lead_doc_no: str) -> dict:
    """Convert a Lead into a Customer + primary contact inside caller's active tx."""
    cursor.execute("SELECT * FROM crm_lead WHERE doc_no=%s FOR UPDATE", [lead_doc_no])
    row = cursor.fetchone()
    if not row:
        raise LookupError(f"Lead '{lead_doc_no}' not found.")
    cols = [c[0] for c in cursor.description]
    lead = dict(zip(cols, row))

    existing_cust = _str(lead.get("converted_customer_code"))
    if existing_cust:
        return {"customer_code": existing_cust, "already_converted": True}

    cust_name = _str(lead.get("company_name")) or _str(lead.get("lead_name"))
    cust_type = "Company" if _str(lead.get("company_name")) else "Individual"
    cust_code = _next_customer_code(cursor)
    full_addr = ", ".join(p for p in [
        _str(lead.get("address")), _str(lead.get("city")),
        _str(lead.get("state")), _str(lead.get("country")),
    ] if p)

    cursor.execute(
        """
        INSERT INTO customer (
            customer_code, customer_name, customer_type, customer_group,
            territory, currency, price_list, payment_terms, credit_limit,
            receivable_account, website, billing_address, shipping_address, notes
        ) VALUES (%s, %s, %s, 'Commercial', %s, 'INR', 'Standard Selling', 'Net 30', 0.00, '1200', %s, %s, %s, %s)
        """,
        [
            cust_code, cust_name, cust_type,
            _str(lead.get("territory"), "India", 100),
            _str(lead.get("website"), "", 255),
            full_addr, full_addr,
            _str(lead.get("notes")),
        ],
    )
    cust_id = cursor.lastrowid
    cursor.execute(
        """
        INSERT INTO customer_contact_details (
            parent_id, idx, contact_name, designation, department, phone, mobile, email, is_primary, notes
        ) VALUES (%s, 1, %s, %s, '', %s, %s, %s, 1, %s)
        """,
        [
            cust_id,
            _str(lead.get("lead_name"), cust_name, 150),
            _str(lead.get("job_title"), "", 100),
            _str(lead.get("phone"), "", 40),
            _str(lead.get("mobile"), "", 40),
            _str(lead.get("email"), "", 150),
            f"Converted from {lead_doc_no}",
        ],
    )
    cursor.execute(
        "UPDATE crm_lead SET status='Converted', qualification_status='Qualified', converted_customer_code=%s WHERE id=%s",
        [cust_code, lead["id"]],
    )
    # Link any open opportunities & quotations referencing this lead
    cursor.execute(
        "UPDATE crm_opportunity SET converted_customer_code=%s WHERE opportunity_from='Lead' AND party_code=%s",
        [cust_code, lead_doc_no],
    )
    return {"customer_code": cust_code, "customer_name": cust_name, "already_converted": False}


# ============================================================================
# CRM LEAD HANDLERS
# ============================================================================
def _create_lead(payload: dict) -> dict:
    ensure_crm_tables()
    lead_name = _str(payload.get("lead_name"), "", 150)
    if not lead_name:
        raise ValueError("Lead Name is required.")
    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = _crm_next_doc_no(cursor, "crm_lead", "CRM-LEAD")
            cursor.execute(
                """
                INSERT INTO crm_lead (
                    doc_no, lead_name, company_name, salutation, email, phone, mobile,
                    whatsapp_no, website, job_title, source, industry, market_segment,
                    territory, request_type, no_of_employees, lead_owner,
                    qualification_status, status, address, city, state, country,
                    next_followup_date, notes
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, lead_name,
                    _str(payload.get("company_name"), "", 200),
                    _str(payload.get("salutation"), "", 24),
                    _str(payload.get("email"), "", 150),
                    _str(payload.get("phone"), "", 40),
                    _str(payload.get("mobile"), "", 40),
                    _str(payload.get("whatsapp_no"), "", 40),
                    _str(payload.get("website"), "", 255),
                    _str(payload.get("job_title"), "", 120),
                    _str(payload.get("source"), "", 80),
                    _str(payload.get("industry"), "", 100),
                    _str(payload.get("market_segment"), "", 100),
                    _str(payload.get("territory"), "India", 100),
                    _str(payload.get("request_type"), "Product Enquiry", 64),
                    _str(payload.get("no_of_employees"), "", 32),
                    _str(payload.get("lead_owner"), "", 120),
                    _str(payload.get("qualification_status"), "In Process", 32),
                    _str(payload.get("status"), "Lead", 32),
                    _str(payload.get("address")),
                    _str(payload.get("city"), "", 80),
                    _str(payload.get("state"), "", 80),
                    _str(payload.get("country"), "India", 80),
                    _crm_date_str(payload.get("next_followup_date")),
                    _str(payload.get("notes")),
                ],
            )
    return {"doc_no": doc_no, "lead_name": lead_name}


def _update_lead(doc_no: str, payload: dict) -> dict:
    ensure_crm_tables()
    lead_name = _str(payload.get("lead_name"), "", 150)
    if not lead_name:
        raise ValueError("Lead Name is required.")
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM crm_lead WHERE doc_no=%s FOR UPDATE", [doc_no])
            if not cursor.fetchone():
                raise LookupError(f"Lead '{doc_no}' not found.")
            cursor.execute(
                """
                UPDATE crm_lead SET
                    lead_name=%s, company_name=%s, salutation=%s, email=%s, phone=%s,
                    mobile=%s, whatsapp_no=%s, website=%s, job_title=%s, source=%s,
                    industry=%s, market_segment=%s, territory=%s, request_type=%s,
                    no_of_employees=%s, lead_owner=%s, qualification_status=%s, status=%s,
                    address=%s, city=%s, state=%s, country=%s, next_followup_date=%s, notes=%s
                WHERE doc_no=%s
                """,
                [
                    lead_name,
                    _str(payload.get("company_name"), "", 200),
                    _str(payload.get("salutation"), "", 24),
                    _str(payload.get("email"), "", 150),
                    _str(payload.get("phone"), "", 40),
                    _str(payload.get("mobile"), "", 40),
                    _str(payload.get("whatsapp_no"), "", 40),
                    _str(payload.get("website"), "", 255),
                    _str(payload.get("job_title"), "", 120),
                    _str(payload.get("source"), "", 80),
                    _str(payload.get("industry"), "", 100),
                    _str(payload.get("market_segment"), "", 100),
                    _str(payload.get("territory"), "India", 100),
                    _str(payload.get("request_type"), "Product Enquiry", 64),
                    _str(payload.get("no_of_employees"), "", 32),
                    _str(payload.get("lead_owner"), "", 120),
                    _str(payload.get("qualification_status"), "In Process", 32),
                    _str(payload.get("status"), "Lead", 32),
                    _str(payload.get("address")),
                    _str(payload.get("city"), "", 80),
                    _str(payload.get("state"), "", 80),
                    _str(payload.get("country"), "India", 80),
                    _crm_date_str(payload.get("next_followup_date")),
                    _str(payload.get("notes")),
                    doc_no,
                ],
            )
    return {"doc_no": doc_no, "updated": True}


# ============================================================================
# CRM OPPORTUNITY HANDLERS
# ============================================================================
def _stage_probability(cursor, stage_name: str, fallback: Decimal = Decimal("15.00")) -> Decimal:
    cursor.execute("SELECT default_probability FROM crm_sales_stage WHERE stage_name=%s LIMIT 1", [stage_name])
    row = cursor.fetchone()
    return _crm_dec(row[0]) if row else fallback


def _prepare_opp_items(raw_items: list) -> tuple[list[tuple], Decimal]:
    prepared = []
    total = Decimal("0.00")
    for idx, it in enumerate(raw_items or [], start=1):
        code = _str(it.get("item_code") or it.get("itemCode"), "", 100)
        if not code:
            continue
        qty = _crm_dec(it.get("qty", 1), "1", _FOUR_DP)
        rate = _crm_dec(it.get("rate", 0))
        amt = (qty * rate).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        total += amt
        prepared.append((
            len(prepared) + 1, code,
            _str(it.get("item_name") or it.get("itemName"), code, 255),
            _str(it.get("description")),
            qty, _str(it.get("uom"), "Nos", 32), rate, amt,
        ))
    return prepared, total.quantize(_TWO_DP)


def _create_opportunity(payload: dict) -> dict:
    ensure_crm_tables()
    title = _str(payload.get("title"), "", 200)
    party_code = _str(payload.get("party_code"), "", 64)
    party_name = _str(payload.get("party_name"), party_code, 255)
    if not title or not party_code:
        raise ValueError("Opportunity Title and Party (Lead or Customer) are required.")
    items, items_total = _prepare_opp_items(payload.get("items") or [])
    est_amt = _crm_dec(payload.get("estimated_amount"), "0.00")
    if items_total > 0 and est_amt == 0:
        est_amt = items_total

    stage = _str(payload.get("sales_stage"), "Qualification", 80)
    opp_from = _str(payload.get("opportunity_from"), "Lead", 24)
    with tenant_atomic():
        with connection.cursor() as cursor:
            prob = _crm_dec(payload.get("probability")) if payload.get("probability") not in (None, "") else _stage_probability(cursor, stage)
            doc_no = _crm_next_doc_no(cursor, "crm_opportunity", "CRM-OPP")
            cursor.execute(
                """
                INSERT INTO crm_opportunity (
                    doc_no, title, opportunity_from, party_code, party_name,
                    contact_name, contact_email, contact_mobile, opportunity_type,
                    sales_stage, probability, expected_closing, transaction_date,
                    currency, estimated_amount, source, campaign, territory,
                    owner, status, remarks
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'Open', %s
                )
                """,
                [
                    doc_no, title, opp_from, party_code, party_name,
                    _str(payload.get("contact_name"), "", 150),
                    _str(payload.get("contact_email"), "", 150),
                    _str(payload.get("contact_mobile"), "", 40),
                    _str(payload.get("opportunity_type"), "Sales", 48),
                    stage, prob, _crm_date_str(payload.get("expected_closing")),
                    _crm_date_str(payload.get("transaction_date"), default_today=True),
                    _str(payload.get("currency"), "INR", 16), est_amt,
                    _str(payload.get("source"), "", 80),
                    _str(payload.get("campaign"), "", 120),
                    _str(payload.get("territory"), "India", 100),
                    _str(payload.get("owner"), "", 120),
                    _str(payload.get("remarks")),
                ],
            )
            parent_id = cursor.lastrowid
            if items:
                cursor.executemany(
                    """
                    INSERT INTO crm_opportunity_details (
                        parent_id, idx, item_code, item_name, description, qty, uom, rate, amount
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *it) for it in items],
                )
            if opp_from == "Lead":
                cursor.execute(
                    "UPDATE crm_lead SET status='Opportunity' WHERE doc_no=%s AND status IN ('Lead', 'Open', 'Replied')",
                    [party_code],
                )
    return {"doc_no": doc_no, "title": title, "estimated_amount": str(est_amt)}


def _update_opportunity(doc_no: str, payload: dict) -> dict:
    ensure_crm_tables()
    title = _str(payload.get("title"), "", 200)
    if not title:
        raise ValueError("Opportunity Title is required.")
    items, items_total = _prepare_opp_items(payload.get("items") or [])
    est_amt = _crm_dec(payload.get("estimated_amount"), "0.00")
    if items_total > 0 and est_amt == 0:
        est_amt = items_total
    stage = _str(payload.get("sales_stage"), "Qualification", 80)

    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM crm_opportunity WHERE doc_no=%s FOR UPDATE", [doc_no])
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Opportunity '{doc_no}' not found.")
            prob = _crm_dec(payload.get("probability")) if payload.get("probability") not in (None, "") else _stage_probability(cursor, stage)
            cursor.execute(
                """
                UPDATE crm_opportunity SET
                    title=%s, opportunity_from=%s, party_code=%s, party_name=%s,
                    contact_name=%s, contact_email=%s, contact_mobile=%s,
                    opportunity_type=%s, sales_stage=%s, probability=%s,
                    expected_closing=%s, currency=%s, estimated_amount=%s,
                    source=%s, campaign=%s, territory=%s, owner=%s, status=%s, remarks=%s
                WHERE id=%s
                """,
                [
                    title, _str(payload.get("opportunity_from"), "Lead", 24),
                    _str(payload.get("party_code"), "", 64),
                    _str(payload.get("party_name"), "", 255),
                    _str(payload.get("contact_name"), "", 150),
                    _str(payload.get("contact_email"), "", 150),
                    _str(payload.get("contact_mobile"), "", 40),
                    _str(payload.get("opportunity_type"), "Sales", 48),
                    stage, prob, _crm_date_str(payload.get("expected_closing")),
                    _str(payload.get("currency"), "INR", 16), est_amt,
                    _str(payload.get("source"), "", 80),
                    _str(payload.get("campaign"), "", 120),
                    _str(payload.get("territory"), "India", 100),
                    _str(payload.get("owner"), "", 120),
                    _str(payload.get("status"), "Open", 32),
                    _str(payload.get("remarks")),
                    row[0],
                ],
            )
            cursor.execute("DELETE FROM crm_opportunity_details WHERE parent_id=%s", [row[0]])
            if items:
                cursor.executemany(
                    """
                    INSERT INTO crm_opportunity_details (
                        parent_id, idx, item_code, item_name, description, qty, uom, rate, amount
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    [(row[0], *it) for it in items],
                )
    return {"doc_no": doc_no, "updated": True}


# ============================================================================
# CRM QUOTATION HANDLERS (revision-safe via revision_engine)
# ============================================================================
def _prepare_quote_items(raw_items: list):
    prepared = []
    tot_qty = Decimal("0.0000")
    net_sub = Decimal("0.00")
    tax_tot = Decimal("0.00")
    for it in raw_items or []:
        code = _str(it.get("item_code") or it.get("itemCode"), "", 100)
        if not code:
            continue
        qty = _crm_dec(it.get("qty", 1), "1", _FOUR_DP)
        rate = _crm_dec(it.get("rate", 0))
        disc = _crm_dec(it.get("discount_pct", it.get("discountPct", 0)))
        tax = _crm_dec(it.get("tax_rate", it.get("taxRate", 0)))
        l_net = (qty * rate * (Decimal("1") - disc / _HUNDRED)).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        l_tax = (l_net * tax / _HUNDRED).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        l_amt = (l_net + l_tax).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
        tot_qty += qty
        net_sub += l_net
        tax_tot += l_tax
        prepared.append((
            len(prepared) + 1, code, _str(it.get("description")),
            qty, _str(it.get("uom"), "Nos", 32), rate, disc, tax, l_net, l_tax, l_amt,
        ))
    if not prepared:
        raise ValueError("Add at least one item to save a Quotation.")
    return prepared, tot_qty.quantize(_FOUR_DP), net_sub.quantize(_TWO_DP), tax_tot.quantize(_TWO_DP)


def _create_quotation(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_crm_tables()
    party_code = _str(payload.get("party_code"), "", 64)
    party_name = _str(payload.get("party_name"), party_code, 255)
    if not party_code:
        raise ValueError("Customer or Lead is required.")
    items, tot_qty, net_sub, tax_tot = _prepare_quote_items(payload.get("items") or [])
    apply_on = _str(payload.get("apply_discount_on"), "Grand Total", 32)
    disc_pct = _crm_dec(payload.get("additional_discount_pct", 0))
    disc_amt = _crm_dec(payload.get("additional_discount_amt", 0))
    gt, adj = _calc_quote_totals(net_sub, tax_tot, apply_on, disc_pct, disc_amt)
    status = _str(payload.get("status"), "Draft", 32)
    opp_no = _str(payload.get("opportunity_no"), "", 64)
    q_to = _str(payload.get("quotation_to"), "Customer", 24)

    with tenant_atomic():
        with connection.cursor() as cursor:
            doc_no = forced_doc_no or _crm_next_doc_no(cursor, "crm_quotation", "CRM-QTN")
            base_no = _revision_engine.get_base_doc_no(doc_no)
            rev_no = _revision_engine.get_revision_no(doc_no)
            cursor.execute(
                """
                INSERT INTO crm_quotation (
                    doc_no, base_doc_no, revision_no, quotation_to, party_code, party_name,
                    opportunity_no, contact_name, contact_email, contact_mobile,
                    billing_address, shipping_address, transaction_date, valid_till,
                    currency, price_list, payment_terms, owner,
                    apply_discount_on, additional_discount_pct, additional_discount_amt,
                    total_qty, net_subtotal, tax_total, rounding_adjustment, grand_total,
                    terms, remarks, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, base_no, rev_no, q_to, party_code, party_name, opp_no,
                    _str(payload.get("contact_name"), "", 150),
                    _str(payload.get("contact_email"), "", 150),
                    _str(payload.get("contact_mobile"), "", 40),
                    _str(payload.get("billing_address")), _str(payload.get("shipping_address")),
                    _crm_date_str(payload.get("transaction_date"), default_today=True),
                    _crm_date_str(payload.get("valid_till")),
                    _str(payload.get("currency"), "INR", 16),
                    _str(payload.get("price_list"), "Standard Selling", 100),
                    _str(payload.get("payment_terms"), "Net 30", 100),
                    _str(payload.get("owner"), "", 120),
                    apply_on, disc_pct, disc_amt, tot_qty, net_sub, tax_tot, adj, gt,
                    _str(payload.get("terms")), _str(payload.get("remarks")), status,
                ],
            )
            parent_id = cursor.lastrowid
            cursor.executemany(
                """
                INSERT INTO crm_quotation_details (
                    parent_id, idx, item_code, description, qty, uom, rate,
                    discount_pct, tax_rate, line_net, line_tax, line_amount
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                [(parent_id, *it) for it in items],
            )
            if opp_no:
                cursor.execute(
                    "UPDATE crm_opportunity SET status='Quotation', sales_stage='Proposal / Quote' WHERE doc_no=%s AND status='Open'",
                    [opp_no],
                )
            if q_to == "Lead":
                cursor.execute(
                    "UPDATE crm_lead SET status='Quotation' WHERE doc_no=%s AND status IN ('Lead', 'Open', 'Replied', 'Opportunity')",
                    [party_code],
                )
    return {"doc_no": doc_no, "grand_total": str(gt), "status": status}


def _update_quotation(doc_no: str, payload: dict) -> dict:
    ensure_crm_tables()
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, status FROM crm_quotation WHERE doc_no=%s FOR UPDATE", [doc_no])
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Quotation '{doc_no}' not found.")
            if row[1] != "Draft":
                raise ValueError("Only Draft quotations can be edited directly. Use Revise for sent/accepted quotes.")
            cursor.execute("DELETE FROM crm_quotation WHERE id=%s", [row[0]])
    return _create_quotation(payload, forced_doc_no=doc_no)


# ============================================================================
# CRM DRF API VIEWS
# ============================================================================
@api_view(["GET"])
def crm_dashboard_view(request):
    def _dash():
        ensure_crm_tables()
        today_str = _crm_date.today().isoformat()
        with connection.cursor() as cursor:
            cursor.execute("SELECT COUNT(*) FROM crm_lead WHERE status IN ('Lead', 'Open', 'Replied', 'Opportunity', 'Quotation')")
            open_leads = int(cursor.fetchone()[0] or 0)
            cursor.execute("SELECT COUNT(*) FROM crm_lead WHERE status='Converted'")
            converted_leads = int(cursor.fetchone()[0] or 0)
            cursor.execute("SELECT COUNT(*) FROM crm_lead")
            total_leads = int(cursor.fetchone()[0] or 0)

            cursor.execute(
                "SELECT COUNT(*), COALESCE(SUM(estimated_amount), 0), COALESCE(SUM(estimated_amount * probability / 100), 0) FROM crm_opportunity WHERE status IN ('Open', 'Quotation')"
            )
            opp_row = cursor.fetchone()
            active_opps = int(opp_row[0] or 0)
            pipeline_val = _crm_dec(opp_row[1])
            weighted_val = _crm_dec(opp_row[2])

            cursor.execute("SELECT COUNT(*) FROM crm_quotation WHERE status IN ('Sent', 'Accepted')")
            open_quotes = int(cursor.fetchone()[0] or 0)

            cursor.execute("SELECT COUNT(*) FROM crm_activity WHERE status='Open' AND due_date < %s", [today_str])
            overdue_activities = int(cursor.fetchone()[0] or 0)

            cursor.execute(
                """
                SELECT s.stage_name, s.default_probability, s.sort_order,
                       COUNT(o.id) AS deal_count, COALESCE(SUM(o.estimated_amount), 0) AS stage_value
                FROM crm_sales_stage s
                LEFT JOIN crm_opportunity o ON o.sales_stage = s.stage_name AND o.status IN ('Open', 'Quotation')
                WHERE s.is_lost = 0
                GROUP BY s.stage_name, s.default_probability, s.sort_order
                ORDER BY s.sort_order ASC
                """
            )
            funnel = _rows_to_dicts(cursor)

            cursor.execute(
                """
                SELECT * FROM crm_activity
                WHERE status='Open'
                ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC, id DESC
                LIMIT 10
                """
            )
            upcoming = _rows_to_dicts(cursor)

            cursor.execute("SELECT COUNT(*) FROM customer WHERE disabled=0")
            total_customers = int(cursor.fetchone()[0] or 0)

        conv_rate = round((converted_leads / total_leads) * 100, 1) if total_leads else 0.0
        return {
            "open_leads": open_leads,
            "total_leads": total_leads,
            "conversion_rate": conv_rate,
            "active_opportunities": active_opps,
            "pipeline_value": str(pipeline_val),
            "weighted_value": str(weighted_val),
            "open_quotations": open_quotes,
            "overdue_activities": overdue_activities,
            "total_customers": total_customers,
            "funnel": funnel,
            "upcoming_activities": upcoming,
        }
    return _wrap(_dash)


@api_view(["GET", "POST"])
def crm_leads_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_lead(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_crm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        st = pagination.clean_status(p)
        if st:
            clauses.append("status = %s"); args.append(st)
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(doc_no LIKE %s OR lead_name LIKE %s OR company_name LIKE %s OR email LIKE %s OR mobile LIKE %s)")
            args.extend([like, like, like, like, like])
        where_sql = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM crm_lead {where_sql}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(f"SELECT * FROM crm_lead {where_sql} ORDER BY id DESC LIMIT %s OFFSET %s", args + [limit, offset])
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)


@api_view(["GET", "PUT"])
def crm_lead_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_lead(doc_no, request.data or {}))
    def _get():
        ensure_crm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM crm_lead WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Lead '{doc_no}' not found.")
            doc = rows[0]
            cursor.execute("SELECT * FROM crm_activity WHERE reference_type='Lead' AND reference_no=%s ORDER BY id DESC", [doc_no])
            doc["activities"] = _rows_to_dicts(cursor)
            cursor.execute("SELECT doc_no, title, sales_stage, estimated_amount, status FROM crm_opportunity WHERE opportunity_from='Lead' AND party_code=%s ORDER BY id DESC", [doc_no])
            doc["opportunities"] = _rows_to_dicts(cursor)
            cursor.execute("SELECT doc_no, grand_total, valid_till, status FROM crm_quotation WHERE quotation_to='Lead' AND party_code=%s ORDER BY id DESC", [doc_no])
            doc["quotations"] = _rows_to_dicts(cursor)
            return doc
    return _wrap(_get)


@api_view(["POST"])
def crm_lead_convert_customer_view(request, doc_no: str):
    def _conv():
        ensure_crm_tables()
        with tenant_atomic():
            with connection.cursor() as cursor:
                return _convert_lead_to_customer_on_cursor(cursor, doc_no)
    return _wrap(_conv, http_status.HTTP_201_CREATED)


@api_view(["POST"])
def crm_lead_convert_opportunity_view(request, doc_no: str):
    def _conv():
        ensure_crm_tables()
        d = request.data or {}
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM crm_lead WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Lead '{doc_no}' not found.")
            lead = rows[0]
        title = _str(d.get("title"), f"{lead['company_name'] or lead['lead_name']} — Opportunity", 200)
        return _create_opportunity({
            "title": title,
            "opportunity_from": "Lead",
            "party_code": doc_no,
            "party_name": lead["company_name"] or lead["lead_name"],
            "contact_name": lead["lead_name"],
            "contact_email": lead["email"],
            "contact_mobile": lead["mobile"] or lead["phone"],
            "source": lead["source"],
            "territory": lead["territory"],
            "owner": lead["lead_owner"],
            "sales_stage": _str(d.get("sales_stage"), "Qualification", 80),
            "estimated_amount": d.get("estimated_amount", 0),
        })
    return _wrap(_conv, http_status.HTTP_201_CREATED)


@api_view(["POST"])
def crm_lead_mark_lost_view(request, doc_no: str):
    def _lost():
        ensure_crm_tables()
        reason = _str((request.data or {}).get("lost_reason"), "Unresponsive", 150)
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("UPDATE crm_lead SET status='Lost', lost_reason=%s WHERE doc_no=%s", [reason, doc_no])
        return {"doc_no": doc_no, "status": "Lost", "lost_reason": reason}
    return _wrap(_lost)


@api_view(["GET", "POST"])
def crm_opportunities_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_opportunity(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_crm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        st = pagination.clean_status(p)
        if st:
            clauses.append("status = %s"); args.append(st)
        if p.get("sales_stage") and p.get("sales_stage") != "All":
            clauses.append("sales_stage = %s"); args.append(p.get("sales_stage"))
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(doc_no LIKE %s OR title LIKE %s OR party_name LIKE %s)")
            args.extend([like, like, like])
        where_sql = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM crm_opportunity {where_sql}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(f"SELECT * FROM crm_opportunity {where_sql} ORDER BY id DESC LIMIT %s OFFSET %s", args + [limit, offset])
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)


@api_view(["GET", "PUT"])
def crm_opportunity_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_opportunity(doc_no, request.data or {}))
    def _get():
        ensure_crm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM crm_opportunity WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Opportunity '{doc_no}' not found.")
            doc = rows[0]
            cursor.execute("SELECT * FROM crm_opportunity_details WHERE parent_id=%s ORDER BY idx ASC", [doc["id"]])
            doc["items"] = _rows_to_dicts(cursor)
            cursor.execute("SELECT * FROM crm_activity WHERE reference_type='Opportunity' AND reference_no=%s ORDER BY id DESC", [doc_no])
            doc["activities"] = _rows_to_dicts(cursor)
            cursor.execute("SELECT doc_no, grand_total, valid_till, status FROM crm_quotation WHERE opportunity_no=%s ORDER BY id DESC", [doc_no])
            doc["quotations"] = _rows_to_dicts(cursor)
            return doc
    return _wrap(_get)


@api_view(["POST"])
def crm_opportunity_stage_view(request, doc_no: str):
    def _move():
        ensure_crm_tables()
        stage = _str((request.data or {}).get("sales_stage"), "", 80)
        if not stage:
            raise ValueError("Sales Stage is required.")
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT default_probability, is_won, is_lost FROM crm_sales_stage WHERE stage_name=%s LIMIT 1", [stage])
                sr = cursor.fetchone()
                prob = _crm_dec(sr[0]) if sr else Decimal("50.00")
                new_status = "Converted" if (sr and int(sr[1]) == 1) else ("Lost" if (sr and int(sr[2]) == 1) else "Open")
                cursor.execute(
                    "UPDATE crm_opportunity SET sales_stage=%s, probability=%s, status=%s WHERE doc_no=%s",
                    [stage, prob, new_status, doc_no],
                )
        return {"doc_no": doc_no, "sales_stage": stage, "probability": str(prob), "status": new_status}
    return _wrap(_move)


@api_view(["POST"])
def crm_opportunity_mark_lost_view(request, doc_no: str):
    def _lost():
        ensure_crm_tables()
        d = request.data or {}
        reason = _str(d.get("lost_reason"), "Price Too High", 150)
        notes = _str(d.get("lost_notes"))
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE crm_opportunity SET status='Lost', sales_stage='Closed Lost', probability=0, lost_reason=%s, lost_notes=%s WHERE doc_no=%s",
                    [reason, notes, doc_no],
                )
        return {"doc_no": doc_no, "status": "Lost", "lost_reason": reason}
    return _wrap(_lost)


@api_view(["POST"])
def crm_opportunity_convert_customer_view(request, doc_no: str):
    def _conv():
        ensure_crm_tables()
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT opportunity_from, party_code, converted_customer_code FROM crm_opportunity WHERE doc_no=%s FOR UPDATE", [doc_no])
                row = cursor.fetchone()
                if not row:
                    raise LookupError(f"Opportunity '{doc_no}' not found.")
                if row[2]:
                    return {"customer_code": row[2], "already_converted": True}
                if row[0] == "Customer":
                    return {"customer_code": row[1], "already_converted": True}
                return _convert_lead_to_customer_on_cursor(cursor, row[1])
    return _wrap(_conv, http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def crm_quotations_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_quotation(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_crm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        st = pagination.clean_status(p)
        if st:
            clauses.append("status = %s"); args.append(st)
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(doc_no LIKE %s OR party_name LIKE %s)")
            args.extend([like, like])
        where_sql = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM crm_quotation {where_sql}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(f"SELECT * FROM crm_quotation {where_sql} ORDER BY id DESC LIMIT %s OFFSET %s", args + [limit, offset])
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)


@api_view(["GET", "PUT"])
def crm_quotation_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_quotation(doc_no, request.data or {}))
    def _get():
        ensure_crm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM crm_quotation WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows:
                raise LookupError(f"Quotation '{doc_no}' not found.")
            doc = rows[0]
            cursor.execute("SELECT * FROM crm_quotation_details WHERE parent_id=%s ORDER BY idx ASC", [doc["id"]])
            doc["items"] = _rows_to_dicts(cursor)
            cursor.execute("SELECT * FROM crm_activity WHERE reference_type='Quotation' AND reference_no=%s ORDER BY id DESC", [doc_no])
            doc["activities"] = _rows_to_dicts(cursor)
        doc["revision_chain"] = _revision_engine.fetch_revision_chain("crm_quotation", doc_no)
        return doc
    return _wrap(_get)


@api_view(["POST"])
def crm_quotation_amend_view(request, doc_no: str):
    def _amend():
        ensure_crm_tables()
        reason = _str((request.data or {}).get("cancel_reason"), "Revised quotation", 255)
        return _revision_engine.revise_submitted_record("crm_quotation", doc_no, request.data or {}, _create_quotation, reason=reason)
    return _wrap(_amend, http_status.HTTP_201_CREATED)


@api_view(["POST"])
def crm_quotation_status_view(request, doc_no: str):
    def _st():
        ensure_crm_tables()
        new_st = _str((request.data or {}).get("status"), "Sent", 32)
        if new_st not in {"Draft", "Sent", "Accepted", "Lost", "Expired", "Cancelled"}:
            raise ValueError(f"Invalid status: {new_st!r}")
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("UPDATE crm_quotation SET status=%s WHERE doc_no=%s", [new_st, doc_no])
        return {"doc_no": doc_no, "status": new_st}
    return _wrap(_st)


@api_view(["POST"])
def crm_quotation_convert_so_view(request, doc_no: str):
    def _convert():
        ensure_crm_tables()
        import sales
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT * FROM crm_quotation WHERE doc_no=%s FOR UPDATE", [doc_no])
                row = cursor.fetchone()
                if not row:
                    raise LookupError(f"Quotation '{doc_no}' not found.")
                cols = [c[0] for c in cursor.description]
                q = dict(zip(cols, row))
                if q.get("converted_sales_order_no"):
                    return {"sales_order_no": q["converted_sales_order_no"], "already_converted": True}
                cursor.execute("SELECT * FROM crm_quotation_details WHERE parent_id=%s ORDER BY idx ASC", [q["id"]])
                q_items = _rows_to_dicts(cursor)

                if q["quotation_to"] == "Lead":
                    conv = _convert_lead_to_customer_on_cursor(cursor, q["party_code"])
                    cust_code = conv["customer_code"]
                    cust_name = conv.get("customer_name") or q["party_name"]
                else:
                    cust_code = q["party_code"]
                    cust_name = q["party_name"]

        so_res = sales._create_sales_order({
            "customer_code": cust_code,
            "customer_name": cust_name,
            "transaction_date": _crm_date.today().isoformat(),
            "currency": q["currency"],
            "price_list": q["price_list"],
            "payment_terms": q["payment_terms"],
            "contact_person": q["contact_name"],
            "billing_address": q["billing_address"],
            "shipping_address": q["shipping_address"],
            "terms": q["terms"],
            "remarks": f"Created from Quotation {doc_no}" + (f"\n{q['remarks']}" if q.get("remarks") else ""),
            "apply_discount_on": q["apply_discount_on"],
            "additional_discount_pct": str(q["additional_discount_pct"]),
            "additional_discount_amt": str(q["additional_discount_amt"]),
            "status": "Draft",
            "items": [
                {
                    "item_code": it["item_code"],
                    "description": it["description"],
                    "qty": it["qty"],
                    "uom": it["uom"],
                    "rate": it["rate"],
                    "discount_pct": it["discount_pct"],
                    "tax_rate": it["tax_rate"],
                }
                for it in q_items
            ],
        })
        so_no = so_res["doc_no"]
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE crm_quotation SET status='Ordered', converted_sales_order_no=%s WHERE doc_no=%s",
                    [so_no, doc_no],
                )
                if q.get("opportunity_no"):
                    cursor.execute(
                        "UPDATE crm_opportunity SET status='Converted', sales_stage='Closed Won', probability=100, converted_customer_code=%s, converted_sales_order_no=%s WHERE doc_no=%s",
                        [cust_code, so_no, q["opportunity_no"]],
                    )
        return {"quotation_no": doc_no, "customer_code": cust_code, "sales_order_no": so_no}
    return _wrap(_convert, http_status.HTTP_201_CREATED)


@api_view(["GET", "POST"])
def crm_activities_view(request):
    if request.method == "POST":
        def _add():
            ensure_crm_tables()
            d = request.data or {}
            subj = _str(d.get("subject"), "", 200)
            ref_type = _str(d.get("reference_type"), "", 32)
            ref_no = _str(d.get("reference_no"), "", 64)
            if not subj or not ref_type or not ref_no:
                raise ValueError("Subject, Reference Type, and Reference Document are required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    due = _crm_date_str(d.get("due_date"))
                    cursor.execute(
                        """
                        INSERT INTO crm_activity (
                            activity_type, reference_type, reference_no, reference_name,
                            subject, description, due_date, due_time, owner, priority, status
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'Open')
                        """,
                        [
                            _str(d.get("activity_type"), "Call", 32), ref_type, ref_no,
                            _str(d.get("reference_name"), "", 255), subj, _str(d.get("description")),
                            due, _str(d.get("due_time"), "", 16), _str(d.get("owner"), "", 120),
                            _str(d.get("priority"), "Medium", 16),
                        ],
                    )
                    act_id = cursor.lastrowid
                    if ref_type == "Lead" and due:
                        cursor.execute("UPDATE crm_lead SET next_followup_date=%s WHERE doc_no=%s", [due, ref_no])
                    return {"id": act_id, "subject": subj}
        return _wrap(_add, http_status.HTTP_201_CREATED)

    def _list():
        import pagination
        ensure_crm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, params = [], []
        if p.get("reference_type"):
            clauses.append("reference_type=%s"); params.append(p["reference_type"])
        if p.get("reference_no"):
            clauses.append("reference_no=%s"); params.append(p["reference_no"])
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(subject LIKE %s OR reference_no LIKE %s OR reference_name LIKE %s)")
            params.extend([like, like, like])
        filt = p.get("filter")
        today_str = _crm_date.today().isoformat()
        if filt == "overdue":
            clauses.append("status='Open' AND due_date < %s"); params.append(today_str)
        elif filt == "today":
            clauses.append("status='Open' AND due_date = %s"); params.append(today_str)
        elif filt == "upcoming":
            clauses.append("status='Open' AND due_date > %s"); params.append(today_str)
        elif filt == "completed":
            clauses.append("status='Completed'")
        where = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM crm_activity {where}", params)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(
                f"SELECT * FROM crm_activity {where} ORDER BY CASE WHEN status='Open' THEN 0 ELSE 1 END, due_date ASC, id DESC LIMIT %s OFFSET %s",
                params + [limit, offset],
            )
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)


@api_view(["PUT", "DELETE"])
def crm_activity_detail_view(request, activity_id: int):
    if request.method == "DELETE":
        def _del():
            ensure_crm_tables()
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("DELETE FROM crm_activity WHERE id=%s", [activity_id])
            return {"ok": True}
        return _wrap(_del)
    def _upd():
        ensure_crm_tables()
        d = request.data or {}
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE crm_activity SET subject=%s, description=%s, due_date=%s, due_time=%s, owner=%s, priority=%s, outcome=%s WHERE id=%s",
                    [
                        _str(d.get("subject"), "", 200), _str(d.get("description")),
                        _crm_date_str(d.get("due_date")), _str(d.get("due_time"), "", 16),
                        _str(d.get("owner"), "", 120), _str(d.get("priority"), "Medium", 16),
                        _str(d.get("outcome"), "", 255), activity_id,
                    ],
                )
        return {"id": activity_id, "updated": True}
    return _wrap(_upd)


@api_view(["POST"])
def crm_activity_complete_view(request, activity_id: int):
    def _done():
        ensure_crm_tables()
        outcome = _str((request.data or {}).get("outcome"), "Completed", 255)
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE crm_activity SET status='Completed', outcome=%s, completed_at=CURRENT_TIMESTAMP WHERE id=%s",
                    [outcome, activity_id],
                )
        return {"id": activity_id, "status": "Completed"}
    return _wrap(_done)


@api_view(["GET"])
def crm_customer_history_view(request, customer_code: str):
    def _hist():
        ensure_crm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT doc_no, lead_name, status, source FROM crm_lead WHERE converted_customer_code=%s ORDER BY id DESC", [customer_code])
            leads = _rows_to_dicts(cursor)
            cursor.execute("SELECT doc_no, title, sales_stage, estimated_amount, status FROM crm_opportunity WHERE (opportunity_from='Customer' AND party_code=%s) OR converted_customer_code=%s ORDER BY id DESC", [customer_code, customer_code])
            opps = _rows_to_dicts(cursor)
            cursor.execute("SELECT doc_no, grand_total, valid_till, status, converted_sales_order_no FROM crm_quotation WHERE quotation_to='Customer' AND party_code=%s ORDER BY id DESC", [customer_code])
            quotes = _rows_to_dicts(cursor)
            cursor.execute("SELECT * FROM crm_activity WHERE reference_type='Customer' AND reference_no=%s ORDER BY id DESC LIMIT 20", [customer_code])
            acts = _rows_to_dicts(cursor)
            return {"leads": leads, "opportunities": opps, "quotations": quotes, "activities": acts}
    return _wrap(_hist)


@api_view(["GET", "POST"])
def crm_stages_view(request):
    if request.method == "POST":
        def _add():
            ensure_crm_tables()
            d = request.data or {}
            name = _str(d.get("stage_name"), "", 80)
            if not name:
                raise ValueError("Stage Name is required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "INSERT INTO crm_sales_stage (stage_name, default_probability, sort_order, is_won, is_lost) VALUES (%s, %s, %s, %s, %s)",
                        [name, _crm_dec(d.get("default_probability", 10)), int(d.get("sort_order") or 10), _bool(d.get("is_won")), _bool(d.get("is_lost"))],
                    )
                    return {"id": cursor.lastrowid, "stage_name": name}
        return _wrap(_add, http_status.HTTP_201_CREATED)
    def _list():
        ensure_crm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM crm_sales_stage ORDER BY sort_order ASC, id ASC")
            return {"results": _rows_to_dicts(cursor)}
    return _wrap(_list)


@api_view(["DELETE"])
def crm_stage_delete_view(request, stage_id: int):
    def _del():
        ensure_crm_tables()
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("DELETE FROM crm_sales_stage WHERE id=%s", [stage_id])
        return {"ok": True}
    return _wrap(_del)


@api_view(["GET", "POST"])
def crm_sources_view(request):
    if request.method == "POST":
        def _add():
            ensure_crm_tables()
            d = request.data or {}
            name = _str(d.get("name"), "", 80)
            if not name:
                raise ValueError("Source Name is required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("INSERT INTO crm_lead_source (name, description) VALUES (%s, %s)", [name, _str(d.get("description"), "", 255)])
                    return {"id": cursor.lastrowid, "name": name}
        return _wrap(_add, http_status.HTTP_201_CREATED)
    def _list():
        ensure_crm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM crm_lead_source ORDER BY name ASC")
            return {"results": _rows_to_dicts(cursor)}
    return _wrap(_list)


@api_view(["DELETE"])
def crm_source_delete_view(request, source_id: int):
    def _del():
        ensure_crm_tables()
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("DELETE FROM crm_lead_source WHERE id=%s", [source_id])
        return {"ok": True}
    return _wrap(_del)


@api_view(["GET", "POST"])
def crm_lost_reasons_view(request):
    if request.method == "POST":
        def _add():
            ensure_crm_tables()
            d = request.data or {}
            name = _str(d.get("name"), "", 120)
            if not name:
                raise ValueError("Lost Reason is required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("INSERT INTO crm_lost_reason (name, description) VALUES (%s, %s)", [name, _str(d.get("description"), "", 255)])
                    return {"id": cursor.lastrowid, "name": name}
        return _wrap(_add, http_status.HTTP_201_CREATED)
    def _list():
        ensure_crm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM crm_lost_reason ORDER BY name ASC")
            return {"results": _rows_to_dicts(cursor)}
    return _wrap(_list)


@api_view(["DELETE"])
def crm_lost_reason_delete_view(request, reason_id: int):
    def _del():
        ensure_crm_tables()
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("DELETE FROM crm_lost_reason WHERE id=%s", [reason_id])
        return {"ok": True}
    return _wrap(_del)

