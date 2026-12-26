"""
Single-file HRM Backend Module (erp_core/backend/hrm.py)

Contains 8 tenant-scoped MySQL InnoDB tables (`_HRM_DDL` / `ensure_hrm_tables`):
  1. hrm_department
  2. hrm_designation
  3. hrm_holiday
  4. hrm_employee
  5. hrm_attendance         (UNIQUE employee_code + attendance_date)
  6. hrm_leave_request      (Approve auto-marks On Leave in hrm_attendance)
  7. hrm_salary_slip        (Revision-safe via revision_engine; auto-calculates from Attendance)
  8. hrm_salary_slip_details

All queries route through `tenant_db` so every company's HR records stay isolated.
"""

from __future__ import annotations

import calendar
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from rest_framework import status as http_status
from rest_framework.decorators import api_view
from rest_framework.response import Response

import revision_engine
import gl_engine
from tenant_db import connection, get_current_tenant_db, tenant_atomic

_HRM_DDL = [
    """
    CREATE TABLE IF NOT EXISTS hrm_department (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL UNIQUE,
        description VARCHAR(255) DEFAULT '',
        disabled TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS hrm_designation (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL UNIQUE,
        description VARCHAR(255) DEFAULT '',
        disabled TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS hrm_holiday (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        holiday_date DATE NOT NULL UNIQUE,
        title VARCHAR(150) NOT NULL,
        description VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS hrm_employee (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        employee_code VARCHAR(64) NOT NULL UNIQUE,
        full_name VARCHAR(150) NOT NULL,
        gender VARCHAR(32) DEFAULT 'Prefer not to say',
        date_of_birth DATE NULL,
        date_of_joining DATE NOT NULL,
        department VARCHAR(120) DEFAULT '',
        designation VARCHAR(120) DEFAULT '',
        reports_to VARCHAR(64) DEFAULT '',
        employment_type VARCHAR(40) NOT NULL DEFAULT 'Full-Time',
        status VARCHAR(32) NOT NULL DEFAULT 'Active',
        mobile VARCHAR(40) DEFAULT '',
        email VARCHAR(150) DEFAULT '',
        personal_email VARCHAR(150) DEFAULT '',
        address TEXT,
        emergency_contact_name VARCHAR(150) DEFAULT '',
        emergency_phone VARCHAR(40) DEFAULT '',
        salary_mode VARCHAR(32) DEFAULT 'Bank Transfer',
        bank_name VARCHAR(120) DEFAULT '',
        bank_account_no VARCHAR(80) DEFAULT '',
        basic_salary DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        hra_allowance DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        other_allowance DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        standard_deduction DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_emp_dept (department),
        INDEX idx_emp_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS hrm_attendance (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        employee_code VARCHAR(64) NOT NULL,
        employee_name VARCHAR(150) NOT NULL,
        attendance_date DATE NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'Present',
        check_in VARCHAR(16) DEFAULT '',
        check_out VARCHAR(16) DEFAULT '',
        working_hours DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
        leave_doc_no VARCHAR(64) DEFAULT '',
        remarks VARCHAR(255) DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_emp_att_date (employee_code, attendance_date),
        INDEX idx_att_date (attendance_date),
        INDEX idx_att_leave (leave_doc_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS hrm_leave_request (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        employee_code VARCHAR(64) NOT NULL,
        employee_name VARCHAR(150) NOT NULL,
        leave_type VARCHAR(48) NOT NULL DEFAULT 'Casual',
        from_date DATE NOT NULL,
        to_date DATE NOT NULL,
        total_days DECIMAL(6, 1) NOT NULL DEFAULT 1.0,
        reason TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Pending',
        decision_note VARCHAR(255) DEFAULT '',
        decided_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_lve_emp (employee_code),
        INDEX idx_lve_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS hrm_salary_slip (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        doc_no VARCHAR(64) NOT NULL UNIQUE,
        employee_code VARCHAR(64) NOT NULL,
        employee_name VARCHAR(150) NOT NULL,
        department VARCHAR(120) DEFAULT '',
        designation VARCHAR(120) DEFAULT '',
        payroll_month INT NOT NULL,
        payroll_year INT NOT NULL,
        working_days DECIMAL(6, 1) NOT NULL DEFAULT 0.0,
        present_days DECIMAL(6, 1) NOT NULL DEFAULT 0.0,
        half_days DECIMAL(6, 1) NOT NULL DEFAULT 0.0,
        paid_leave_days DECIMAL(6, 1) NOT NULL DEFAULT 0.0,
        unpaid_leave_days DECIMAL(6, 1) NOT NULL DEFAULT 0.0,
        absent_days DECIMAL(6, 1) NOT NULL DEFAULT 0.0,
        basic_salary DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        gross_earnings DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        total_deductions DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        net_pay DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        payment_date DATE NULL,
        payment_mode VARCHAR(32) DEFAULT 'Bank Transfer',
        remarks TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'Draft',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_pay_emp (employee_code),
        INDEX idx_pay_period (payroll_year, payroll_month)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS hrm_salary_slip_details (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        parent_id BIGINT NOT NULL,
        idx INT NOT NULL DEFAULT 1,
        component_type VARCHAR(24) NOT NULL DEFAULT 'Earning',
        component_name VARCHAR(120) NOT NULL,
        amount DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
        INDEX idx_ssd_parent (parent_id),
        CONSTRAINT fk_ssd_parent FOREIGN KEY (parent_id)
            REFERENCES hrm_salary_slip(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

DEFAULT_DEPARTMENTS = [
    ("Management", "Executive & leadership"),
    ("Sales", "Customer orders & revenue"),
    ("Purchase", "Procurement & suppliers"),
    ("Inventory", "Warehouse & stock control"),
    ("Manufacturing", "Production & assembly"),
    ("Accounts", "Finance & billing"),
]

_TWO_DP = Decimal("0.01")
_ONE_DP = Decimal("0.1")
_VALID_ATT_STATUSES = {"Present", "Absent", "Half Day", "Work From Home", "On Leave"}
_VALID_LEAVE_TYPES = {"Casual", "Sick", "Earned", "Unpaid", "Maternity/Paternity"}
_TABLES_READY_DBS = set()


def seed_default_departments(cursor) -> None:
    for name, desc in DEFAULT_DEPARTMENTS:
        cursor.execute(
            """
            INSERT INTO hrm_department (name, description)
            VALUES (%s, %s)
            ON DUPLICATE KEY UPDATE description = VALUES(description)
            """,
            [name, desc],
        )


def ensure_hrm_tables(force: bool = False) -> None:
    db_key = get_current_tenant_db()
    if db_key in _TABLES_READY_DBS and not force:
        return
    with connection.cursor() as cursor:
        for ddl in _HRM_DDL:
            cursor.execute(ddl)
        revision_engine.ensure_revision_columns(cursor, "hrm_salary_slip")
        seed_default_departments(cursor)
    _TABLES_READY_DBS.add(db_key)


# ============================================================================
# HELPERS
# ============================================================================
def _str(val, default: str = "", max_len: int | None = None) -> str:
    text = default if val is None else str(val).strip()
    return text[:max_len] if max_len else text


def _dec(val, default: str = "0.00", quant: Decimal = _TWO_DP) -> Decimal:
    if val is None or val == "":
        return Decimal(default).quantize(quant, rounding=ROUND_HALF_UP)
    try:
        return Decimal(str(val)).quantize(quant, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid numeric value: {val!r}") from exc


def _date_str(val, default_today: bool = False) -> str | None:
    if val is None or str(val).strip() == "":
        return date.today().isoformat() if default_today else None
    return str(val).strip()[:10]


def _parse_iso_date(val) -> date:
    s = str(val or "").strip()[:10]
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError(f"Invalid date: {val!r}. Expected YYYY-MM-DD.") from exc


def _calc_working_hours(check_in: str, check_out: str) -> Decimal:
    ci, co = _str(check_in), _str(check_out)
    if not ci or not co:
        return Decimal("0.00")
    try:
        t1 = datetime.strptime(ci[:5], "%H:%M")
        t2 = datetime.strptime(co[:5], "%H:%M")
        diff_min = (t2 - t1).total_seconds() / 60.0
        if diff_min <= 0:
            return Decimal("0.00")
        return Decimal(str(diff_min / 60.0)).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    except ValueError:
        return Decimal("0.00")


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


def _next_code(cursor, table: str, col: str, prefix: str, with_year: bool = False) -> str:
    if with_year:
        year = date.today().year
        pat = f"{prefix}-{year}-%"
        base_prefix = f"{prefix}-{year}-"
    else:
        pat = f"{prefix}-%"
        base_prefix = f"{prefix}-"
    extra = " AND revision_no = 0" if table == "hrm_salary_slip" else ""
    cursor.execute(
        f"SELECT {col} FROM {table} WHERE {col} LIKE %s{extra} ORDER BY id DESC LIMIT 1 FOR UPDATE",
        [pat],
    )
    row = cursor.fetchone()
    seq = 1
    if row:
        try:
            seq = int(str(row[0]).split("-")[-1]) + 1
        except (ValueError, IndexError):
            seq = 1
    return f"{base_prefix}{seq:04d}"


def _get_holiday_set(cursor, start_d: date, end_d: date) -> set[date]:
    cursor.execute(
        "SELECT holiday_date FROM hrm_holiday WHERE holiday_date BETWEEN %s AND %s",
        [start_d.isoformat(), end_d.isoformat()],
    )
    out = set()
    for (hd,) in cursor.fetchall():
        out.add(hd if isinstance(hd, date) else _parse_iso_date(hd))
    return out


def _count_billable_days(start_d: date, end_d: date, holidays: set[date]) -> list[date]:
    """Return non-Sunday, non-holiday dates in [start_d, end_d]."""
    days = []
    curr = start_d
    while curr <= end_d:
        if curr.weekday() != 6 and curr not in holidays:  # Sunday == 6
            days.append(curr)
        curr += timedelta(days=1)
    return days


def _wrap(fn, ok_status=http_status.HTTP_200_OK):
    try:
        return Response(fn(), status=ok_status)
    except LookupError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_404_NOT_FOUND)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=http_status.HTTP_400_BAD_REQUEST)
    except Exception as exc:
        return Response({"error": f"Database error: {exc}"}, status=http_status.HTTP_500_INTERNAL_SERVER_ERROR)


# ============================================================================
# 1. EMPLOYEES
# ============================================================================
def _create_employee(payload: dict) -> dict:
    ensure_hrm_tables()
    full_name = _str(payload.get("full_name"), "", 150)
    if not full_name:
        raise ValueError("Employee Full Name is required.")
    raw_code = _str(payload.get("employee_code"), "", 64)
    doj = _date_str(payload.get("date_of_joining"), default_today=True)
    with tenant_atomic():
        with connection.cursor() as cursor:
            if raw_code:
                cursor.execute("SELECT 1 FROM hrm_employee WHERE employee_code=%s LIMIT 1", [raw_code])
                if cursor.fetchone():
                    raise ValueError(f"Employee Code '{raw_code}' already exists.")
                emp_code = raw_code
            else:
                emp_code = _next_code(cursor, "hrm_employee", "employee_code", "EMP", with_year=False)
            cursor.execute(
                """
                INSERT INTO hrm_employee (
                    employee_code, full_name, gender, date_of_birth, date_of_joining,
                    department, designation, reports_to, employment_type, status,
                    mobile, email, personal_email, address, emergency_contact_name,
                    emergency_phone, salary_mode, bank_name, bank_account_no,
                    basic_salary, hra_allowance, other_allowance, standard_deduction,
                    currency, notes
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s
                )
                """,
                [
                    emp_code, full_name, _str(payload.get("gender"), "Prefer not to say", 32),
                    _date_str(payload.get("date_of_birth")), doj,
                    _str(payload.get("department"), "", 120), _str(payload.get("designation"), "", 120),
                    _str(payload.get("reports_to"), "", 64), _str(payload.get("employment_type"), "Full-Time", 40),
                    _str(payload.get("status"), "Active", 32), _str(payload.get("mobile"), "", 40),
                    _str(payload.get("email"), "", 150), _str(payload.get("personal_email"), "", 150),
                    _str(payload.get("address")), _str(payload.get("emergency_contact_name"), "", 150),
                    _str(payload.get("emergency_phone"), "", 40), _str(payload.get("salary_mode"), "Bank Transfer", 32),
                    _str(payload.get("bank_name"), "", 120), _str(payload.get("bank_account_no"), "", 80),
                    _dec(payload.get("basic_salary")), _dec(payload.get("hra_allowance")),
                    _dec(payload.get("other_allowance")), _dec(payload.get("standard_deduction")),
                    _str(payload.get("currency"), "INR", 16), _str(payload.get("notes")),
                ],
            )
            emp_id = cursor.lastrowid
    return {"id": emp_id, "employee_code": emp_code, "full_name": full_name}


def _update_employee(employee_code: str, payload: dict) -> dict:
    ensure_hrm_tables()
    full_name = _str(payload.get("full_name"), "", 150)
    if not full_name:
        raise ValueError("Employee Full Name is required.")
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id FROM hrm_employee WHERE employee_code=%s FOR UPDATE", [employee_code])
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Employee '{employee_code}' not found.")
            cursor.execute(
                """
                UPDATE hrm_employee SET
                    full_name=%s, gender=%s, date_of_birth=%s, date_of_joining=%s,
                    department=%s, designation=%s, reports_to=%s, employment_type=%s, status=%s,
                    mobile=%s, email=%s, personal_email=%s, address=%s,
                    emergency_contact_name=%s, emergency_phone=%s, salary_mode=%s,
                    bank_name=%s, bank_account_no=%s, basic_salary=%s, hra_allowance=%s,
                    other_allowance=%s, standard_deduction=%s, currency=%s, notes=%s
                WHERE id=%s
                """,
                [
                    full_name, _str(payload.get("gender"), "Prefer not to say", 32),
                    _date_str(payload.get("date_of_birth")), _date_str(payload.get("date_of_joining"), default_today=True),
                    _str(payload.get("department"), "", 120), _str(payload.get("designation"), "", 120),
                    _str(payload.get("reports_to"), "", 64), _str(payload.get("employment_type"), "Full-Time", 40),
                    _str(payload.get("status"), "Active", 32), _str(payload.get("mobile"), "", 40),
                    _str(payload.get("email"), "", 150), _str(payload.get("personal_email"), "", 150),
                    _str(payload.get("address")), _str(payload.get("emergency_contact_name"), "", 150),
                    _str(payload.get("emergency_phone"), "", 40), _str(payload.get("salary_mode"), "Bank Transfer", 32),
                    _str(payload.get("bank_name"), "", 120), _str(payload.get("bank_account_no"), "", 80),
                    _dec(payload.get("basic_salary")), _dec(payload.get("hra_allowance")),
                    _dec(payload.get("other_allowance")), _dec(payload.get("standard_deduction")),
                    _str(payload.get("currency"), "INR", 16), _str(payload.get("notes")),
                    row[0],
                ],
            )
    return {"id": row[0], "employee_code": employee_code, "full_name": full_name}


# ============================================================================
# 2. ATTENDANCE (SINGLE + BULK)
# ============================================================================
def _upsert_attendance(cursor, payload: dict) -> dict:
    emp_code = _str(payload.get("employee_code"), "", 64)
    if not emp_code:
        raise ValueError("Employee is required.")
    att_date = _parse_iso_date(payload.get("attendance_date")).isoformat()
    att_status = _str(payload.get("status"), "Present", 32)
    if att_status not in _VALID_ATT_STATUSES:
        raise ValueError(f"Invalid attendance status: {att_status!r}")
    cursor.execute("SELECT full_name FROM hrm_employee WHERE employee_code=%s LIMIT 1", [emp_code])
    erow = cursor.fetchone()
    emp_name = erow[0] if erow else _str(payload.get("employee_name"), emp_code, 150)
    ci = _str(payload.get("check_in"), "", 16)
    co = _str(payload.get("check_out"), "", 16)
    hours = _calc_working_hours(ci, co)
    remarks = _str(payload.get("remarks"), "", 255)
    cursor.execute(
        """
        INSERT INTO hrm_attendance (
            employee_code, employee_name, attendance_date, status,
            check_in, check_out, working_hours, remarks
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            employee_name = VALUES(employee_name),
            status = VALUES(status),
            check_in = VALUES(check_in),
            check_out = VALUES(check_out),
            working_hours = VALUES(working_hours),
            remarks = VALUES(remarks)
        """,
        [emp_code, emp_name, att_date, att_status, ci, co, hours, remarks],
    )
    return {"employee_code": emp_code, "attendance_date": att_date, "status": att_status, "working_hours": str(hours)}


# ============================================================================
# 3. LEAVE REQUESTS (APPROVE -> AUTO MARK ON LEAVE IN ATTENDANCE)
# ============================================================================
def _create_leave(payload: dict) -> dict:
    ensure_hrm_tables()
    emp_code = _str(payload.get("employee_code"), "", 64)
    if not emp_code:
        raise ValueError("Employee is required.")
    from_d = _parse_iso_date(payload.get("from_date"))
    to_d = _parse_iso_date(payload.get("to_date"))
    if to_d < from_d:
        raise ValueError("To Date cannot be earlier than From Date.")
    leave_type = _str(payload.get("leave_type"), "Casual", 48)
    if leave_type not in _VALID_LEAVE_TYPES:
        raise ValueError(f"Invalid leave type: {leave_type!r}")
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT full_name FROM hrm_employee WHERE employee_code=%s LIMIT 1", [emp_code])
            erow = cursor.fetchone()
            if not erow:
                raise ValueError(f"Employee '{emp_code}' not found.")
            holidays = _get_holiday_set(cursor, from_d, to_d)
            billable = _count_billable_days(from_d, to_d, holidays)
            total_days = Decimal(str(len(billable))).quantize(_ONE_DP)
            if total_days <= 0:
                raise ValueError("Selected date range contains only weekly offs or holidays.")
            doc_no = _next_code(cursor, "hrm_leave_request", "doc_no", "HRM-LVE", with_year=True)
            cursor.execute(
                """
                INSERT INTO hrm_leave_request (
                    doc_no, employee_code, employee_name, leave_type,
                    from_date, to_date, total_days, reason, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'Pending')
                """,
                [doc_no, emp_code, erow[0], leave_type, from_d.isoformat(), to_d.isoformat(), total_days, _str(payload.get("reason"))],
            )
            lve_id = cursor.lastrowid
    return {"id": lve_id, "doc_no": doc_no, "total_days": str(total_days), "status": "Pending"}


def _decide_leave(doc_no: str, action: str, note: str = "") -> dict:
    ensure_hrm_tables()
    norm = _str(action).capitalize()
    if norm not in {"Approve", "Reject", "Cancel"}:
        raise ValueError("Action must be Approve, Reject, or Cancel.")
    status_map = {"Approve": "Approved", "Reject": "Rejected", "Cancel": "Cancelled"}
    new_status = status_map[norm]

    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id, employee_code, employee_name, from_date, to_date, status FROM hrm_leave_request WHERE doc_no=%s FOR UPDATE",
                [doc_no],
            )
            row = cursor.fetchone()
            if not row:
                raise LookupError(f"Leave request '{doc_no}' not found.")
            lve_id, emp_code, emp_name, f_date, t_date, curr_status = row
            f_d = f_date if isinstance(f_date, date) else _parse_iso_date(f_date)
            t_d = t_date if isinstance(t_date, date) else _parse_iso_date(t_date)

            if norm == "Approve":
                holidays = _get_holiday_set(cursor, f_d, t_d)
                for d in _count_billable_days(f_d, t_d, holidays):
                    cursor.execute(
                        """
                        INSERT INTO hrm_attendance (
                            employee_code, employee_name, attendance_date, status, leave_doc_no, remarks
                        ) VALUES (%s, %s, %s, 'On Leave', %s, %s)
                        ON DUPLICATE KEY UPDATE
                            status = 'On Leave',
                            leave_doc_no = VALUES(leave_doc_no),
                            remarks = VALUES(remarks)
                        """,
                        [emp_code, emp_name, d.isoformat(), doc_no, f"Approved leave {doc_no}"],
                    )
            elif curr_status == "Approved" and norm in {"Reject", "Cancel"}:
                cursor.execute("DELETE FROM hrm_attendance WHERE leave_doc_no = %s", [doc_no])

            cursor.execute(
                "UPDATE hrm_leave_request SET status=%s, decision_note=%s, decided_at=NOW() WHERE id=%s",
                [new_status, _str(note, "", 255), lve_id],
            )
    return {"doc_no": doc_no, "status": new_status}


# ============================================================================
# 4. PAYROLL PREVIEW & SALARY SLIPS
# ============================================================================
def _compute_payroll_preview(cursor, employee_code: str, month: int, year: int) -> dict:
    if not (1 <= month <= 12):
        raise ValueError("Month must be between 1 and 12.")
    if not (2000 <= year <= 2100):
        raise ValueError("Invalid payroll year.")
    cursor.execute(
        """
        SELECT employee_code, full_name, department, designation, currency,
               basic_salary, hra_allowance, other_allowance, standard_deduction, salary_mode
        FROM hrm_employee WHERE employee_code=%s LIMIT 1
        """,
        [employee_code],
    )
    emp = cursor.fetchone()
    if not emp:
        raise LookupError(f"Employee '{employee_code}' not found.")
    (e_code, e_name, dept, desig, curr, basic, hra, other_alw, std_ded, sal_mode) = emp
    basic = _dec(basic)
    hra = _dec(hra)
    other_alw = _dec(other_alw)
    std_ded = _dec(std_ded)

    last_day = calendar.monthrange(year, month)[1]
    start_d = date(year, month, 1)
    end_d = date(year, month, last_day)
    holidays = _get_holiday_set(cursor, start_d, end_d)
    work_dates = _count_billable_days(start_d, end_d, holidays)
    working_days = Decimal(str(len(work_dates))).quantize(_ONE_DP)

    # Fetch attendance rows for the month
    cursor.execute(
        "SELECT attendance_date, status, leave_doc_no FROM hrm_attendance WHERE employee_code=%s AND attendance_date BETWEEN %s AND %s",
        [e_code, start_d.isoformat(), end_d.isoformat()],
    )
    att_rows = cursor.fetchall()
    leave_docs = {r[2] for r in att_rows if r[2]}
    leave_types = {}
    if leave_docs:
        ph = ",".join(["%s"] * len(leave_docs))
        cursor.execute(f"SELECT doc_no, leave_type FROM hrm_leave_request WHERE doc_no IN ({ph})", list(leave_docs))
        for doc_no, lt in cursor.fetchall():
            leave_types[doc_no] = lt

    present_days = Decimal("0.0")
    half_days = Decimal("0.0")
    paid_leave = Decimal("0.0")
    unpaid_leave = Decimal("0.0")
    absent_days = Decimal("0.0")

    for _, st, ldoc in att_rows:
        if st in {"Present", "Work From Home"}:
            present_days += Decimal("1.0")
        elif st == "Half Day":
            half_days += Decimal("1.0")
        elif st == "Absent":
            absent_days += Decimal("1.0")
        elif st == "On Leave":
            if leave_types.get(ldoc) == "Unpaid":
                unpaid_leave += Decimal("1.0")
            else:
                paid_leave += Decimal("1.0")

    gross = (basic + hra + other_alw).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    lwp_units = (absent_days + unpaid_leave + (half_days * Decimal("0.5"))).quantize(_ONE_DP)
    per_day = (gross / working_days) if working_days > 0 else Decimal("0.00")
    lwp_deduction = (per_day * lwp_units).quantize(_TWO_DP, rounding=ROUND_HALF_UP)

    components = [
        {"component_type": "Earning", "component_name": "Basic Salary", "amount": str(basic)},
    ]
    if hra > 0:
        components.append({"component_type": "Earning", "component_name": "HRA Allowance", "amount": str(hra)})
    if other_alw > 0:
        components.append({"component_type": "Earning", "component_name": "Other Allowance", "amount": str(other_alw)})
    if lwp_deduction > 0:
        components.append({"component_type": "Deduction", "component_name": "Loss of Pay (Absent / Unpaid Leave)", "amount": str(lwp_deduction)})
    if std_ded > 0:
        components.append({"component_type": "Deduction", "component_name": "Standard Deduction (PF / Tax)", "amount": str(std_ded)})

    total_ded = (lwp_deduction + std_ded).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    net_pay = max(Decimal("0.00"), (gross - total_ded).quantize(_TWO_DP, rounding=ROUND_HALF_UP))

    return {
        "employee_code": e_code,
        "employee_name": e_name,
        "department": dept or "",
        "designation": desig or "",
        "currency": curr or "INR",
        "payment_mode": sal_mode or "Bank Transfer",
        "payroll_month": month,
        "payroll_year": year,
        "working_days": str(working_days),
        "present_days": str(present_days),
        "half_days": str(half_days),
        "paid_leave_days": str(paid_leave),
        "unpaid_leave_days": str(unpaid_leave),
        "absent_days": str(absent_days),
        "basic_salary": str(basic),
        "gross_earnings": str(gross),
        "total_deductions": str(total_ded),
        "net_pay": str(net_pay),
        "components": components,
    }


def _create_salary_slip(payload: dict, forced_doc_no: str | None = None) -> dict:
    ensure_hrm_tables()
    emp_code = _str(payload.get("employee_code"), "", 64)
    if not emp_code:
        raise ValueError("Employee is required.")
    month = int(payload.get("payroll_month") or date.today().month)
    year = int(payload.get("payroll_year") or date.today().year)
    doc_status = _str(payload.get("status"), "Draft")
    if doc_status not in {"Draft", "Submitted", "Paid"}:
        doc_status = "Draft"

    with tenant_atomic():
        with connection.cursor() as cursor:
            preview = _compute_payroll_preview(cursor, emp_code, month, year)
            raw_comps = payload.get("components") or preview["components"]
            earnings = Decimal("0.00")
            deductions = Decimal("0.00")
            prepared = []
            for idx, c in enumerate(raw_comps, start=1):
                c_name = _str(c.get("component_name"), "", 120)
                if not c_name:
                    continue
                c_type = "Deduction" if _str(c.get("component_type")).lower() == "deduction" else "Earning"
                amt = _dec(c.get("amount"))
                if amt < 0:
                    raise ValueError(f"Row {idx}: Component amount cannot be negative.")
                if c_type == "Earning":
                    earnings += amt
                else:
                    deductions += amt
                prepared.append((idx, c_type, c_name, amt))
            net_pay = max(Decimal("0.00"), (earnings - deductions).quantize(_TWO_DP, rounding=ROUND_HALF_UP))
            doc_no = forced_doc_no or _next_code(cursor, "hrm_salary_slip", "doc_no", "HRM-PAY", with_year=True)
            cursor.execute(
                """
                INSERT INTO hrm_salary_slip (
                    doc_no, employee_code, employee_name, department, designation,
                    payroll_month, payroll_year, working_days, present_days, half_days,
                    paid_leave_days, unpaid_leave_days, absent_days, basic_salary,
                    gross_earnings, total_deductions, net_pay, currency,
                    payment_date, payment_mode, remarks, status
                ) VALUES (
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                )
                """,
                [
                    doc_no, preview["employee_code"], preview["employee_name"],
                    preview["department"], preview["designation"], month, year,
                    _dec(preview["working_days"], "0", _ONE_DP),
                    _dec(preview["present_days"], "0", _ONE_DP),
                    _dec(preview["half_days"], "0", _ONE_DP),
                    _dec(preview["paid_leave_days"], "0", _ONE_DP),
                    _dec(preview["unpaid_leave_days"], "0", _ONE_DP),
                    _dec(preview["absent_days"], "0", _ONE_DP),
                    _dec(preview["basic_salary"]), earnings, deductions, net_pay,
                    preview["currency"], _date_str(payload.get("payment_date")),
                    _str(payload.get("payment_mode"), preview["payment_mode"], 32),
                    _str(payload.get("remarks")), doc_status,
                ],
            )
            parent_id = cursor.lastrowid
            if prepared:
                cursor.executemany(
                    """
                    INSERT INTO hrm_salary_slip_details (parent_id, idx, component_type, component_name, amount)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    [(parent_id, *p) for p in prepared],
                )
            p_mode = _str(payload.get("payment_mode"), preview["payment_mode"], 32)
            p_date = _date_str(payload.get("payment_date"), default_today=True)
            if doc_status in ("Submitted", "Paid"):
                gl_engine.post_salary_slip_gl(
                    cursor,
                    doc_no=doc_no,
                    posting_date=p_date,
                    employee_code=preview["employee_code"],
                    employee_name=preview["employee_name"],
                    gross_earnings=earnings,
                    total_deductions=deductions,
                    net_pay=net_pay,
                    remarks=_str(payload.get("remarks")),
                )
            if doc_status == "Paid":
                gl_engine.post_salary_paid_gl(
                    cursor,
                    doc_no=doc_no,
                    payment_date=p_date,
                    employee_code=preview["employee_code"],
                    employee_name=preview["employee_name"],
                    net_pay=net_pay,
                    payment_mode=p_mode,
                    bank_account_code=_str(payload.get("bank_account_code"), "", 64),
                    currency=preview["currency"],
                    remarks=_str(payload.get("remarks")),
                )
    return {"id": parent_id, "doc_no": doc_no, "net_pay": str(net_pay), "status": doc_status}


def _update_salary_slip(doc_no: str, payload: dict) -> dict:
    ensure_hrm_tables()
    with tenant_atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT id, status FROM hrm_salary_slip WHERE doc_no=%s FOR UPDATE", [doc_no])
            row = cursor.fetchone()
            if not row:
                raise LookupError("Salary Slip not found.")
            if row[1] != "Draft":
                raise ValueError(f"'{doc_no}' is {row[1]} and cannot be edited directly.")
            cursor.execute("DELETE FROM hrm_salary_slip WHERE id=%s", [row[0]])
    return _create_salary_slip(payload, forced_doc_no=doc_no)


def _amend_salary_slip(old_doc_no: str, payload: dict) -> dict:
    ensure_hrm_tables()
    reason = _str(payload.get("cancel_reason") or payload.get("reason"), "", 255)

    def _on_cancel(cursor, old_row):
        gl_engine.reverse_voucher_gl_entries(cursor, "Salary Slip", old_row["doc_no"], reason)
        gl_engine.reverse_voucher_gl_entries(cursor, "Salary Payment", old_row["doc_no"], reason)
        gl_engine.cancel_synced_bank_transactions(cursor, "Salary Slip", old_row["doc_no"], reason)

    return revision_engine.revise_submitted_record(
        "hrm_salary_slip", old_doc_no, payload, _create_salary_slip,
        reason=reason, on_cancel_hook=_on_cancel,
    )


# ============================================================================
# 5. DRF API VIEWS
# ============================================================================
@api_view(["GET", "POST"])
def employees_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_employee(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_hrm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        st = pagination.clean_status(p)
        if st:
            clauses.append("status = %s"); args.append(st)
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(employee_code LIKE %s OR full_name LIKE %s OR department LIKE %s OR designation LIKE %s)")
            args.extend([like, like, like, like])
        where_sql = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM hrm_employee {where_sql}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(f"SELECT * FROM hrm_employee {where_sql} ORDER BY id DESC LIMIT %s OFFSET %s", args + [limit, offset])
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)

@api_view(["GET", "PUT"])
def employee_detail_view(request, employee_code: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_employee(employee_code, request.data or {}))
    def _get():
        ensure_hrm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM hrm_employee WHERE employee_code=%s LIMIT 1", [employee_code])
            rows = _rows_to_dicts(cursor)
            if not rows: raise LookupError("Employee not found.")
            emp = rows[0]
            cursor.execute("SELECT * FROM hrm_attendance WHERE employee_code=%s ORDER BY attendance_date DESC LIMIT 15", [employee_code])
            emp["recent_attendance"] = _rows_to_dicts(cursor)
            cursor.execute("SELECT * FROM hrm_leave_request WHERE employee_code=%s ORDER BY id DESC LIMIT 10", [employee_code])
            emp["recent_leaves"] = _rows_to_dicts(cursor)
            return emp
    return _wrap(_get)


@api_view(["GET", "POST"])
def attendance_view(request):
    if request.method == "POST":
        def _post():
            ensure_hrm_tables()
            with tenant_atomic():
                with connection.cursor() as cursor:
                    return _upsert_attendance(cursor, request.data or {})
        return _wrap(_post, http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_hrm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, params = [], []
        if p.get("employee_code"):
            clauses.append("employee_code = %s"); params.append(p["employee_code"])
        if p.get("attendance_date"):
            clauses.append("attendance_date = %s"); params.append(p["attendance_date"])
        if p.get("status"):
            clauses.append("status = %s"); params.append(p["status"])
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(employee_code LIKE %s OR employee_name LIKE %s)")
            params.extend([like, like])
        where = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM hrm_attendance {where}", params)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(
                f"SELECT * FROM hrm_attendance {where} ORDER BY attendance_date DESC, employee_code ASC, id DESC LIMIT %s OFFSET %s",
                params + [limit, offset],
            )
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)

@api_view(["POST"])
def attendance_bulk_view(request):
    def _bulk():
        ensure_hrm_tables()
        records = (request.data or {}).get("records") or []
        if not records:
            raise ValueError("Provide at least one attendance entry.")
        saved = []
        with tenant_atomic():
            with connection.cursor() as cursor:
                for rec in records:
                    saved.append(_upsert_attendance(cursor, rec))
        return {"saved_count": len(saved), "results": saved}
    return _wrap(_bulk, http_status.HTTP_201_CREATED)

@api_view(["PUT", "DELETE"])
def attendance_detail_view(request, att_id: int):
    if request.method == "DELETE":
        def _del():
            ensure_hrm_tables()
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("DELETE FROM hrm_attendance WHERE id=%s", [att_id])
            return {"ok": True}
        return _wrap(_del)
    def _upd():
        ensure_hrm_tables()
        d = request.data or {}
        st = _str(d.get("status"), "Present", 32)
        if st not in _VALID_ATT_STATUSES:
            raise ValueError(f"Invalid status: {st!r}")
        ci, co = _str(d.get("check_in"), "", 16), _str(d.get("check_out"), "", 16)
        hrs = _calc_working_hours(ci, co)
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE hrm_attendance SET status=%s, check_in=%s, check_out=%s, working_hours=%s, remarks=%s WHERE id=%s",
                    [st, ci, co, hrs, _str(d.get("remarks"), "", 255), att_id],
                )
        return {"id": att_id, "status": st, "working_hours": str(hrs)}
    return _wrap(_upd)


@api_view(["GET", "POST"])
def leaves_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_leave(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_hrm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        st = pagination.clean_status(p)
        if st:
            clauses.append("status = %s"); args.append(st)
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(doc_no LIKE %s OR employee_code LIKE %s OR employee_name LIKE %s OR leave_type LIKE %s)")
            args.extend([like, like, like, like])
        where = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM hrm_leave_request {where}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(f"SELECT * FROM hrm_leave_request {where} ORDER BY id DESC LIMIT %s OFFSET %s", args + [limit, offset])
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)

@api_view(["GET"])
def leave_detail_view(request, doc_no: str):
    def _get():
        ensure_hrm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM hrm_leave_request WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows: raise LookupError("Leave request not found.")
            return rows[0]
    return _wrap(_get)

@api_view(["POST"])
def leave_decision_view(request, doc_no: str):
    data = request.data or {}
    return _wrap(lambda: _decide_leave(doc_no, data.get("action", ""), data.get("note", "")))


@api_view(["GET"])
def payroll_preview_view(request):
    def _prev():
        ensure_hrm_tables()
        emp_code = _str(request.query_params.get("employee_code"))
        if not emp_code:
            raise ValueError("employee_code is required.")
        month = int(request.query_params.get("month") or date.today().month)
        year = int(request.query_params.get("year") or date.today().year)
        with connection.cursor() as cursor:
            return _compute_payroll_preview(cursor, emp_code, month, year)
    return _wrap(_prev)

@api_view(["GET", "POST"])
def salary_slips_view(request):
    if request.method == "POST":
        return _wrap(lambda: _create_salary_slip(request.data or {}), http_status.HTTP_201_CREATED)
    def _list():
        import pagination
        ensure_hrm_tables()
        p = request.query_params
        limit, offset = pagination.parse_pagination(p, allow_all=True)
        clauses, args = [], []
        st = pagination.clean_status(p)
        if st:
            clauses.append("status = %s"); args.append(st)
        q = pagination.clean_search(p)
        if q:
            like = pagination.make_like(q)
            clauses.append("(doc_no LIKE %s OR employee_code LIKE %s OR employee_name LIKE %s)")
            args.extend([like, like, like])
        where = pagination.build_where(clauses)
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT COUNT(*) FROM hrm_salary_slip {where}", args)
            total = int((cursor.fetchone() or [0])[0] or 0)
            cursor.execute(f"SELECT * FROM hrm_salary_slip {where} ORDER BY id DESC LIMIT %s OFFSET %s", args + [limit, offset])
            rows = _rows_to_dicts(cursor)
        return pagination.paginated_envelope(rows, total, limit, offset)
    return _wrap(_list)

@api_view(["GET", "PUT"])
def salary_slip_detail_view(request, doc_no: str):
    if request.method == "PUT":
        return _wrap(lambda: _update_salary_slip(doc_no, request.data or {}))
    def _get():
        ensure_hrm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM hrm_salary_slip WHERE doc_no=%s LIMIT 1", [doc_no])
            rows = _rows_to_dicts(cursor)
            if not rows: raise LookupError("Salary Slip not found.")
            doc = rows[0]
            cursor.execute("SELECT * FROM hrm_salary_slip_details WHERE parent_id=%s ORDER BY idx ASC", [doc["id"]])
            doc["components"] = _rows_to_dicts(cursor)
        doc["revision_chain"] = revision_engine.fetch_revision_chain("hrm_salary_slip", doc_no)
        return doc
    return _wrap(_get)

@api_view(["POST"])
def salary_slip_amend_view(request, doc_no: str):
    return _wrap(lambda: _amend_salary_slip(doc_no, request.data or {}), http_status.HTTP_201_CREATED)

@api_view(["POST"])
def salary_slip_mark_paid_view(request, doc_no: str):
    def _pay():
        ensure_hrm_tables()
        d = request.data or {}
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT id, status, employee_code, employee_name, gross_earnings,
                           total_deductions, net_pay, currency, remarks
                    FROM hrm_salary_slip WHERE doc_no=%s FOR UPDATE
                    """,
                    [doc_no],
                )
                row = cursor.fetchone()
                if not row: raise LookupError("Salary Slip not found.")
                if row[1] == "Cancelled": raise ValueError("Cannot mark a cancelled slip as Paid.")
                if row[1] == "Paid": raise ValueError("Salary Slip is already marked Paid.")
                p_date = _date_str(d.get("payment_date"), default_today=True)
                p_mode = _str(d.get("payment_mode"), "Bank Transfer", 32)
                bank_acc = _str(d.get("bank_account_code"), "", 64)
                cursor.execute("UPDATE hrm_salary_slip SET status='Paid', payment_date=%s, payment_mode=%s WHERE id=%s", [p_date, p_mode, row[0]])
                if row[1] == "Draft":
                    gl_engine.post_salary_slip_gl(
                        cursor, doc_no=doc_no, posting_date=p_date,
                        employee_code=row[2], employee_name=row[3],
                        gross_earnings=row[4], total_deductions=row[5], net_pay=row[6],
                        remarks=row[8] or "",
                    )
                gl_engine.post_salary_paid_gl(
                    cursor, doc_no=doc_no, payment_date=p_date,
                    employee_code=row[2], employee_name=row[3],
                    net_pay=row[6], payment_mode=p_mode,
                    bank_account_code=bank_acc, currency=row[7] or "INR",
                    remarks=row[8] or "",
                )
        return {"doc_no": doc_no, "status": "Paid", "payment_date": p_date}
    return _wrap(_pay)


@api_view(["GET", "POST"])
def departments_view(request):
    if request.method == "POST":
        def _add():
            ensure_hrm_tables()
            name = _str((request.data or {}).get("name"), "", 120)
            if not name: raise ValueError("Department name is required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("INSERT INTO hrm_department (name, description) VALUES (%s, %s)", [name, _str((request.data or {}).get("description"), "", 255)])
                    return {"id": cursor.lastrowid, "name": name}
        return _wrap(_add, http_status.HTTP_201_CREATED)
    def _list():
        ensure_hrm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM hrm_department ORDER BY name ASC")
            return {"results": _rows_to_dicts(cursor)}
    return _wrap(_list)

@api_view(["GET", "POST"])
def designations_view(request):
    if request.method == "POST":
        def _add():
            ensure_hrm_tables()
            name = _str((request.data or {}).get("name"), "", 120)
            if not name: raise ValueError("Designation name is required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute("INSERT INTO hrm_designation (name, description) VALUES (%s, %s)", [name, _str((request.data or {}).get("description"), "", 255)])
                    return {"id": cursor.lastrowid, "name": name}
        return _wrap(_add, http_status.HTTP_201_CREATED)
    def _list():
        ensure_hrm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM hrm_designation ORDER BY name ASC")
            return {"results": _rows_to_dicts(cursor)}
    return _wrap(_list)

@api_view(["GET", "POST"])
def holidays_view(request):
    if request.method == "POST":
        def _add():
            ensure_hrm_tables()
            d = request.data or {}
            h_date = _parse_iso_date(d.get("holiday_date")).isoformat()
            title = _str(d.get("title"), "", 150)
            if not title: raise ValueError("Holiday title is required.")
            with tenant_atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "INSERT INTO hrm_holiday (holiday_date, title, description) VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE title=VALUES(title), description=VALUES(description)",
                        [h_date, title, _str(d.get("description"), "", 255)],
                    )
                    return {"holiday_date": h_date, "title": title}
        return _wrap(_add, http_status.HTTP_201_CREATED)
    def _list():
        ensure_hrm_tables()
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM hrm_holiday ORDER BY holiday_date ASC")
            return {"results": _rows_to_dicts(cursor)}
    return _wrap(_list)

@api_view(["DELETE"])
def holiday_delete_view(request, holiday_id: int):
    def _del():
        ensure_hrm_tables()
        with tenant_atomic():
            with connection.cursor() as cursor:
                cursor.execute("DELETE FROM hrm_holiday WHERE id=%s", [holiday_id])
        return {"ok": True}
    return _wrap(_del)
