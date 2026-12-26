"""
Single-File Database Migration & Company Provisioning Engine (erp_core/backend/db_migrate.py)

One file to run everywhere:
- Local development & production updates on the default DB (`erp_core`)
- Dynamic company creation (creates a brand-new MySQL DB, runs Django's
  built-in migrations, creates/updates all ERP tables & columns, and seeds
  idempotent starter data).

Usage (from `erp_core/backend/`):
    python db_migrate.py
    python db_migrate.py --db erp_acme --company "Acme Corp" --currency INR

Programmatic usage (e.g. inside a Company Creation API/service):
    import db_migrate
    result = db_migrate.setup_database(
        db_name="erp_acme",
        company_name="Acme Corp",
        currency="INR",
    )
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from copy import deepcopy
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "server.settings")

_DB_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")

# ============================================================================
# 1. CORE PLATFORM TABLES (SCHEMA TRACKING, COMPANY PROFILE, WAREHOUSES)
# ============================================================================
_CORE_DDL = [
    """
    CREATE TABLE IF NOT EXISTS erp_schema_migrations (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        migration_key VARCHAR(120) NOT NULL UNIQUE,
        description VARCHAR(255) NOT NULL DEFAULT '',
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS company_profile (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        company_name VARCHAR(255) NOT NULL,
        db_name VARCHAR(100) NOT NULL UNIQUE,
        currency VARCHAR(16) NOT NULL DEFAULT 'INR',
        default_warehouse VARCHAR(100) NOT NULL DEFAULT 'WH-MAIN',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
    """
    CREATE TABLE IF NOT EXISTS warehouse_master (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        warehouse_code VARCHAR(100) NOT NULL UNIQUE,
        warehouse_name VARCHAR(255) NOT NULL,
        warehouse_type VARCHAR(64) NOT NULL DEFAULT 'Store',
        is_default TINYINT(1) NOT NULL DEFAULT 0,
        disabled TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    """,
]

DEFAULT_WAREHOUSES = [
    ("WH-MAIN", "Main Warehouse - Chennai", "Primary Stock", 1),
    ("WH-PACK", "Packaging Store", "Consumables", 0),
    ("WH-TRANSIT", "Dispatch / Transit Bay", "Outbound", 0),
    ("WH-RETURN", "Returns Inspection Store", "Quarantine", 0),
]


# ============================================================================
# 2. HELPERS
# ============================================================================
def validate_db_name(db_name: str) -> str:
    clean = str(db_name or "").strip()
    if not _DB_NAME_RE.match(clean):
        raise ValueError(
            f"Invalid database name {db_name!r}. Use letters, digits, and underscores only (max 63 chars)."
        )
    return clean


def _ensure_django_ready() -> None:
    import django
    from django.apps import apps

    if not apps.ready:
        django.setup()


def create_database(db_name: str, db_config: dict | None = None) -> str:
    """Create the MySQL database if it does not already exist."""
    _ensure_django_ready()
    import pymysql
    from django.conf import settings

    target_db = validate_db_name(db_name)
    cfg = db_config or settings.DATABASES["default"]

    conn = pymysql.connect(
        host=cfg.get("HOST") or "127.0.0.1",
        port=int(cfg.get("PORT") or 3306),
        user=cfg.get("USER") or "root",
        password=cfg.get("PASSWORD") or "",
        charset="utf8mb4",
        autocommit=True,
    )
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS `{target_db}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
    finally:
        conn.close()

    return target_db


def _ensure_column(cursor, table_name: str, col_name: str, col_def: str) -> None:
    cursor.execute(
        """
        SELECT 1
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND COLUMN_NAME = %s
        LIMIT 1
        """,
        [table_name, col_name],
    )
    if not cursor.fetchone():
        cursor.execute(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")


def _record_migration(cursor, key: str, description: str) -> None:
    cursor.execute(
        """
        INSERT INTO erp_schema_migrations (migration_key, description)
        VALUES (%s, %s)
        ON DUPLICATE KEY UPDATE description = VALUES(description)
        """,
        [key, description],
    )


def _apply_erp_schema(cursor, *, include_saas_main: bool = False) -> list[str]:
    """Create/upgrade all ERP tables and columns on the given cursor's database."""
    import accounts
    import activity_log
    import customer
    import gl_engine
    import hrm
    import inventory
    import manufacturing
    import permissions_rbac
    import purchase
    import revision_engine
    import sales
    import stock_moves
    import supplier

    applied: list[str] = []

    # Step A: Core platform tables
    for ddl in _CORE_DDL:
        cursor.execute(ddl)
    _record_migration(cursor, "0001_core_tables", "Schema tracking, company profile, and warehouse master")
    applied.append("0001_core_tables")

    # Step B: Sales tables (10 tables)
    for ddl in sales._SALES_TABLE_DDL:
        cursor.execute(ddl)
    for master_table in sales._ALLOWED_TABLES.keys():
        revision_engine.ensure_revision_columns(cursor, master_table)
    _ensure_column(cursor, "sales_order_details", "qty_received", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
    _ensure_column(cursor, "sales_delivery_details", "sales_order_detail_id", "BIGINT NULL")
    _ensure_column(cursor, "sales_delivery_details", "qty_invoiced", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
    _ensure_column(cursor, "sales_invoice", "reference_delivery_no", "VARCHAR(64) DEFAULT ''")
    _ensure_column(cursor, "sales_invoice_details", "sales_delivery_detail_id", "BIGINT NULL")
    _ensure_column(cursor, "sales_invoice_details", "qty_returned", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
    _ensure_column(cursor, "sales_return_details", "sales_invoice_detail_id", "BIGINT NULL")
    _record_migration(cursor, "0002_sales_module", "Sales Order, Delivery, Invoice, Payment, Return + revision/qty columns")
    applied.append("0002_sales_module")

    # Step C: Purchase tables (10 tables)
    for ddl in purchase._PURCHASE_TABLE_DDL:
        cursor.execute(ddl)
    for master_table in purchase._ALLOWED_TABLES.keys():
        revision_engine.ensure_revision_columns(cursor, master_table)
    _ensure_column(cursor, "purchase_order_details", "qty_received", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
    _ensure_column(cursor, "purchase_receipt_details", "purchase_order_detail_id", "BIGINT NULL")
    _ensure_column(cursor, "purchase_receipt_details", "qty_invoiced", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
    _ensure_column(cursor, "purchase_invoice", "reference_receipt_no", "VARCHAR(64) DEFAULT ''")
    _ensure_column(cursor, "purchase_invoice_details", "purchase_receipt_detail_id", "BIGINT NULL")
    _ensure_column(cursor, "purchase_invoice_details", "qty_returned", "DECIMAL(18, 4) NOT NULL DEFAULT 0.0000")
    _ensure_column(cursor, "purchase_return_details", "purchase_invoice_detail_id", "BIGINT NULL")
    _record_migration(cursor, "0003_purchase_module", "Purchase Order, Receipt, Invoice, Payment, Return + revision/qty columns")
    applied.append("0003_purchase_module")

    # Step D: Unified Stock Moves & Bin Cache (2 tables)
    for ddl in stock_moves._STOCK_DDL:
        cursor.execute(ddl)
    _record_migration(cursor, "0004_stock_moves_engine", "Append-only stock_moves ledger and real-time stock_bin cache")
    applied.append("0004_stock_moves_engine")

    # Step E: Inventory tables (7 tables)
    for ddl in inventory._INVENTORY_DDL:
        cursor.execute(ddl)
    for master_table in inventory._ALLOWED_DOC_TABLES.keys():
        revision_engine.ensure_revision_columns(cursor, master_table)
    _record_migration(cursor, "0005_inventory_module", "Item master, Adjustment, Disposal, Transfer + revision columns")
    applied.append("0005_inventory_module")

    # Step F: Customer tables (2 tables)
    for ddl in customer._CUSTOMER_DDL:
        cursor.execute(ddl)
    _record_migration(cursor, "0007_customer_module", "Customer master and customer_contact_details")
    applied.append("0007_customer_module")

    # Step G: Supplier tables (2 tables)
    for ddl in supplier._SUPPLIER_DDL:
        cursor.execute(ddl)
    _record_migration(cursor, "0008_supplier_module", "Supplier master and supplier_contact_details")
    applied.append("0008_supplier_module")

    # Step H: Manufacturing tables (8 tables)
    for ddl in manufacturing._MFG_DDL:
        cursor.execute(ddl)
    for master_table in manufacturing._ALLOWED_TABLES.keys():
        revision_engine.ensure_revision_columns(cursor, master_table)
    _record_migration(cursor, "0010_manufacturing_module", "BOM, Work Order, Material Issue, Production Entry + revision columns")
    applied.append("0010_manufacturing_module")

    # Step H2: HRM tables (8 tables)
    for ddl in hrm._HRM_DDL:
        cursor.execute(ddl)
    revision_engine.ensure_revision_columns(cursor, "hrm_salary_slip")
    hrm.seed_default_departments(cursor)
    _record_migration(cursor, "0011_hrm_module", "Employees, Attendance, Leave, Payroll, Departments, Designations, Holidays")
    applied.append("0011_hrm_module")

    # Step H3: Accounts, GL Engine & Banking tables (8 tables)
    for ddl in gl_engine._GL_DDL:
        cursor.execute(ddl)
    gl_engine._seed_defaults(cursor)
    for ddl in accounts._ACCOUNTS_DDL:
        cursor.execute(ddl)
    revision_engine.ensure_revision_columns(cursor, "acc_journal_entry")
    revision_engine.ensure_revision_columns(cursor, "acc_bank_transaction")
    accounts.seed_default_bank_accounts(cursor)
    _record_migration(cursor, "0012_accounts_banking_module", "Chart of Accounts, Fiscal Periods, Accounts Setup, GL Entries, Journal Entry, Bank Accounts & Transactions")
    applied.append("0012_accounts_banking_module")

    # Step H4: CRM tables inside Customer module (9 tables)
    for ddl in customer._CRM_DDL:
        cursor.execute(ddl)
    revision_engine.ensure_revision_columns(cursor, "crm_quotation")
    customer.seed_crm_defaults(cursor)
    _record_migration(cursor, "0013_crm_module", "Leads, Opportunities, Quotations, Activities, Sales Stages, Lead Sources, Lost Reasons")
    applied.append("0013_crm_module")

    # Step H5: System-Wide Immutable Activity & Audit Log (1 table)
    for ddl in activity_log._ACTIVITY_DDL:
        cursor.execute(ddl)
    _record_migration(cursor, "0014_activity_log_module", "Append-only CRUD activity log with user_id, IP address, table, and redacted payload")
    applied.append("0014_activity_log_module")

    # Step H6: Granular Per-User CRUD Permissions (1 table)
    for ddl in permissions_rbac._PERMISSIONS_DDL:
        cursor.execute(ddl)
    _record_migration(cursor, "0015_user_permissions_module", "Per-user CRUD permission matrix across all modules and tabs")
    applied.append("0015_user_permissions_module")

    # Step I: SaaS control-plane tables (main database ONLY)
    if include_saas_main:
        import auth_saas
        for ddl in auth_saas._SAAS_DDL:
            cursor.execute(ddl)
        _record_migration(cursor, "0009_saas_main_db", "Central company, user, and session tables")
        applied.append("0009_saas_main_db")

    return applied


def seed_default_data(
    cursor,
    *,
    db_name: str,
    company_name: str | None = None,
    currency: str = "INR",
    default_warehouse: str = "WH-MAIN",
) -> None:
    """Insert idempotent starter master data for a new or existing company database."""
    resolved_company = (company_name or db_name).strip()[:255]
    resolved_currency = (currency or "INR").strip().upper()[:16]

    cursor.execute(
        """
        INSERT INTO company_profile (company_name, db_name, currency, default_warehouse)
        VALUES (%s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            company_name = VALUES(company_name),
            currency = VALUES(currency),
            default_warehouse = VALUES(default_warehouse)
        """,
        [resolved_company, db_name, resolved_currency, default_warehouse],
    )

    for code, name, wh_type, is_default in DEFAULT_WAREHOUSES:
        cursor.execute(
            """
            INSERT INTO warehouse_master (warehouse_code, warehouse_name, warehouse_type, is_default)
            VALUES (%s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                warehouse_name = VALUES(warehouse_name),
                warehouse_type = VALUES(warehouse_type)
            """,
            [code, name, wh_type, is_default],
        )

    _record_migration(cursor, "0006_default_seed_data", "Seeded company profile and default warehouses")


# ============================================================================
# 3. SINGLE PUBLIC ENTRYPOINT (DEFAULT DB OR DYNAMIC COMPANY DB)
# ============================================================================
def setup_database(
    db_name: str | None = None,
    *,
    company_name: str | None = None,
    currency: str = "INR",
    run_django_migrate: bool = True,
    seed_defaults: bool = True,
    verbosity: int = 1,
) -> dict:
    """
    Create (if missing) and fully migrate a MySQL ERP database in a single call.

    - Pass no arguments to update the default configured database (`erp_core`).
    - Pass `db_name` (and optional `company_name`) to dynamically provision a new
      company database with Django auth/admin tables, all ERP tables, and seed data.
    """
    _ensure_django_ready()
    from django.conf import settings
    from django.core.management import call_command
    from django.db import connections

    default_cfg = settings.DATABASES["default"]
    target_db = validate_db_name(db_name or default_cfg.get("NAME") or "erp_core")
    is_default = target_db == default_cfg.get("NAME")
    alias = "default" if is_default else f"provision_{target_db}"

    # 1. Create MySQL database if it doesn't exist
    create_database(target_db, default_cfg)

    # 2. Register temporary alias when provisioning a non-default company DB
    added_alias = False
    if not is_default and alias not in connections.databases:
        temp_cfg = deepcopy(default_cfg)
        temp_cfg["NAME"] = target_db
        connections.databases[alias] = temp_cfg
        added_alias = True

    try:
        # 3. Run Django built-in migrations (auth, admin, sessions, contenttypes, ...)
        if run_django_migrate:
            call_command("migrate", database=alias, interactive=False, verbosity=verbosity)

        # 4. Create/upgrade all ERP tables & seed defaults inside the target database
        conn = connections[alias]
        with conn.cursor() as cursor:
            migrations = _apply_erp_schema(cursor, include_saas_main=is_default)
            if seed_defaults:
                seed_default_data(
                    cursor,
                    db_name=target_db,
                    company_name=company_name,
                    currency=currency,
                )
                migrations.append("0006_default_seed_data")

            cursor.execute("SHOW TABLES")
            tables = [row[0] for row in cursor.fetchall()]

        return {
            "ok": True,
            "db_name": target_db,
            "company_name": company_name or target_db,
            "currency": currency,
            "django_migrate_ran": run_django_migrate,
            "seeded_defaults": seed_defaults,
            "migrations_applied": migrations,
            "table_count": len(tables),
            "tables": tables,
        }
    finally:
        if added_alias:
            try:
                connections[alias].close()
            finally:
                connections.databases.pop(alias, None)


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Single-command ERP database creator, Django migrator, schema updater, and seeder."
    )
    parser.add_argument("--db", default=None, help="Target MySQL database name (defaults to DB_NAME / erp_core).")
    parser.add_argument("--company", default=None, help="Company name to store in company_profile.")
    parser.add_argument("--currency", default="INR", help="Default currency code (default: INR).")
    parser.add_argument("--skip-django-migrate", action="store_true", help="Skip Django built-in migrate.")
    parser.add_argument("--skip-seed", action="store_true", help="Skip seeding default company/warehouse rows.")
    parser.add_argument("--quiet", action="store_true", help="Reduce Django migrate output.")
    return parser.parse_args()


def main() -> int:
    args = _parse_args()
    result = setup_database(
        db_name=args.db,
        company_name=args.company,
        currency=args.currency,
        run_django_migrate=not args.skip_django_migrate,
        seed_defaults=not args.skip_seed,
        verbosity=0 if args.quiet else 1,
    )
    print(f"DB_MIGRATE_OK | db={result['db_name']} | tables={result['table_count']}")
    print("Migrations:", ", ".join(result["migrations_applied"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
