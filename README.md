> ## ⚠️ Copyright & Legal Notice — Do Not Clone or Reuse
>
> **Copyright (c) 2026 yokiverse. All Rights Reserved.**
>
> This code is made publicly visible for **educational review and portfolio demonstration only**. No license is granted to copy, modify, distribute, or use this code in any software or commercial project.
>
> **Unauthorized cloning, reproduction, redistribution, sublicensing, or commercial/private deployment of this repository (in whole or in part) is strictly prohibited without prior written permission from the copyright holder.**

---

# ERP Core (Yokiverse)

An independent, bespoke, multi-tenant **Enterprise Resource Planning (ERP)** platform and **strict double-entry accounting engine** built from the ground up with Python, Django REST Framework, React, Vite, and MySQL InnoDB.

---

## ✨ Key Architectural Principles

- **Strict Double-Entry Bookkeeping**: Every financial transaction satisfies `∑ Debits = ∑ Credits` using exact `Decimal` math inside atomic database transactions (`transaction.atomic`).
- **Immutable Audit & Ledger Trails**: General Ledger entries (`gl_entries`), Stock Moves, and the system-wide Activity Log are strictly append-only. Corrections use reversing entries or linked document revisions (`/1`, `/2`, `/3`) rather than destructive row edits.
- **Database-Per-Tenant SaaS Isolation**: Centralized control plane (`saas_company`, `saas_user`, `saas_session`) dynamically provisions and routes each company to its own isolated MySQL InnoDB database (`tenant_db.py` + `TenantAuthMiddleware`).
- **Single-File Module Architecture**: Each business domain maps cleanly to a dedicated backend service module (e.g., `sales.py`, `purchase.py`, `accounts.py`) and a matching frontend hub with uniform `tab_forms/`, `create_forms/`, and `view_forms/` subfolders.
- **Granular RBAC & Security**: 43-resource CRUD permission matrix across all 11 modules enforced on both backend middleware (`HTTP 403 Forbidden`) and frontend UI controls.
- **Dual UI Mode**: Built-in **Classic** and **Modern** ERP interface themes supporting `System` / `Light` / `Dark` modes, `Comfortable` / `Compact` density, and 5 brand accent palettes.

---

## 🧩 Implemented Modules

| Module | Route | Highlights |
| :--- | :--- | :--- |
| **Executive Dashboard** | `/dashboard` | Period presets, clickable action alerts, 6 KPI cards, Revenue vs. Expense trend SVG chart, Gross→Net P&L waterfall, Expense donut, AR/AP aging, Bank & Cash liquidity, GST/Tax & stock health, Top 5 Customers/Items, and recent activity feed. |
| **Accounts, GL & Banking** | `/accounts` | Hierarchical Chart of Accounts, immutable General Ledger, Journal Entries, Bank Deposit/Credit ledger synced with payments & payroll, closed-period guards, Trial Balance, P&L, Balance Sheet, and idempotent GL backfill tool. |
| **Sales** | `/sales` | End-to-end flow: **Sales Order → Delivery → Invoice → Payment → Return** with draft editing, Cancel & Revise (`/1`, `/2`, `/3`), partial/line-level quantity tracking (`qty_received`, `qty_invoiced`, `qty_returned`), stock hooks, and automatic GL/Bank posting. |
| **Purchase** | `/purchase` | Full procure-to-pay mirroring Sales: **Purchase Order → Receipt/Delivery → Invoice → Payment → Return** with revision safeguards, line quantity tracking, perpetual inventory hooks, and GL/Bank integration. |
| **Inventory & Stock Moves** | `/inventory` | Item Master, Adjustments, Disposals, Transfers, and append-only Stock Moves ledger powering live item lookups and quick-create modals across Sales & Purchase. |
| **Manufacturing** | `/manufacturing` | Bill of Materials (BOM), Work Orders, Material Issue, and Production Entry with raw-material-to-finished-good enforcement, optional auto-consume, and full stock/GL/revision integration. |
| **HRM & Payroll** | `/hrm` | Employee records, single & bulk Attendance, Leave approval (auto-marking attendance), Holiday/Sunday-aware Payroll preview with Loss of Pay (LOP), revised salary slips, and payout tracking synced to Banking & GL. |
| **CRM & Customers** | `/customer` | Pipeline, Leads, Opportunities (Board + List), revision-safe Quotations (1-click conversion to Sales Order with auto Lead → Customer promotion), Activities, Customers with multi-contact single-primary enforcement, and Setup. |
| **Suppliers** | `/supplier` | Supplier master records and contact management (`supplier_contact_details` with strict single-primary enforcement), quick-create modal, and live Purchase wiring. |
| **Reports Center** | `/reports` | 33 real-data reports spanning Accounts & Banking, Sales, Purchase, Inventory, Manufacturing, HRM, and CRM with dynamic filters, KPI strip, totals footer, CSV export, and Print/PDF formatting. |
| **Users, RBAC & Audit Log** | `/users` | Team management, 43-resource CRUD Permissions matrix (with 8 starter presets & Owner safety lock), and strictly read-only **Activity Log** capturing user snapshots, IP, user agent, table, record ID, HTTP status, and secret-redacted JSON payloads. |
| **Public & SaaS Auth** | `/`, `/login`, `/signup` | Public landing page, Bearer-token authentication, and automated per-company MySQL tenant provisioning on sign-up. |

---

## 🛠️ Tech Stack

- **Backend**: Python 3.12, Django, Django REST Framework (DRF), `django-cors-headers`
- **Frontend**: React 19, Vite 8, TypeScript 6, `@tanstack/react-table` 9, Axios, `lucide-react`
- **Database**: MySQL 8.0+ / 8.4 (InnoDB, `utf8mb4` — 71 tenant tables / 74 main control-plane tables)
- **Linting**: `oxlint`

---

## 📂 Project Structure

```text
erp_core/
├── backend/
│   ├── accounting/            # Django accounting app & core models
│   ├── server/                # Django project settings, URLs, WSGI/ASGI
│   ├── accounts.py            # Accounts, Banking & Financial Reports API
│   ├── activity_log.py        # Immutable system-wide audit middleware & API
│   ├── auth_saas.py           # SaaS auth, session & RBAC middleware enforcement
│   ├── customer.py            # CRM, Pipeline, Quotations & Customer Master
│   ├── dashboard.py           # Owner / Executive Dashboard aggregations
│   ├── db_migrate.py          # Single-file DB provisioning & schema migrator
│   ├── gl_engine.py           # Append-only double-entry GL posting engine
│   ├── hrm.py                 # Employees, Attendance, Leave & Payroll
│   ├── inventory.py           # Items, Adjustments, Disposals & Transfers
│   ├── manufacturing.py       # BOM, Work Orders, Material Issue & Production
│   ├── permissions_rbac.py    # 43-resource RBAC matrix & starter presets
│   ├── purchase.py            # Purchase Orders, Receipts, Invoices, Payments & Returns
│   ├── reports.py             # 33-report unified reporting engine
│   ├── revision_engine.py     # Shared atomic Cancel & Revise (/1, /2, /3) engine
│   ├── sales.py               # Sales Orders, Deliveries, Invoices, Payments & Returns
│   ├── stock_moves.py         # Append-only stock ledger service
│   ├── supplier.py            # Supplier Master & contacts
│   ├── tenant_db.py           # Multi-tenant DB routing & isolation
│   └── manage.py
└── frontend/
    ├── public/
    ├── src/
    │   ├── accounts/          # Accounts, GL, Banking & Financial Report views
    │   ├── activity_log/      # Audit log viewer modals
    │   ├── components/        # Shared UI kit (commonItems.tsx) & API connectors
    │   ├── customer/          # CRM & Customer tabs, forms & modals
    │   ├── dashboard/         # SVG charts & dashboard helpers
    │   ├── hrm/               # HRM & Payroll UI
    │   ├── inventory/         # Inventory UI & live item hook
    │   ├── main/              # Top-level module hubs (one per sidebar route)
    │   ├── manufacturing/     # Manufacturing UI
    │   ├── pages/             # Landing, Login & Sign Up pages
    │   ├── purchase/          # Purchase UI
    │   ├── reports/           # Reports catalog, viewer & CSV/Print exporters
    │   ├── sales/             # Sales UI
    │   ├── supplier/          # Supplier UI
    │   ├── users/             # Granular RBAC permissions tab
    │   ├── portalLayout.jsx   # App shell, sidebar & Classic/Modern Settings
    │   └── route.js           # Central route registry
    ├── package.json
    └── vite.config.ts
```

---

## 🔍 Architecture Overview (Review Reference)

> *The notes below are provided solely to help reviewers and prospective employers understand how this portfolio project is structured — not as authorization to clone, install, or run this software.*

### Backend Layer
- **Server Entry**: Django project configured in `erp_core/backend/server/` exposing REST endpoints via DRF.
- **Database Provisioning**: `erp_core/backend/db_migrate.py` manages schema creation, version tracking (`erp_schema_migrations`), incremental upgrades, and default seed data for both the central control-plane DB and tenant DBs.
- **Shared Core Engines**:
  - `gl_engine.py` — strict balanced double-entry posting, leaf-account enforcement, and closed-period validation.
  - `stock_moves.py` — immutable inventory movement tracking linked across Sales, Purchase, and Manufacturing.
  - `revision_engine.py` — atomic Cancel & Revise document amendment workflow with balance safeguards.
  - `tenant_db.py` & `auth_saas.py` — per-company MySQL routing and RBAC permission checks.
  - `activity_log.py` — ContextVar-backed immutable audit trail for every mutating request.

### Frontend Layer
- Built with React 19 + Vite + TypeScript in `erp_core/frontend/`.
- Centralized reusable form controls and grids live in `src/components/commonItems.tsx` and `src/components/common_items.css` (consistent `6px` border radius, dynamic sizing, fallback labels/placeholders, searchable quick-create dropdowns, and shared action buttons).
- Module API connectors in `src/components/*.js` communicate via the shared Bearer-authenticated `apiClient.js`.

---

## 📜 Proprietary License & Restrictions

**All Rights Reserved — Copyright (c) 2026 yokiverse.**

No open-source or commercial license (MIT, Apache, GPL, BSD, or otherwise) is granted with this repository. Viewing this repository on a public platform does **not** grant permission to:

1. Clone, fork, download, or mirror this code for personal, academic, or commercial execution.
2. Copy, extract, adapt, or derive code, schemas, UI components, or architecture into another project.
3. Redistribute, publish, sell, or sublicense any portion of this repository.

For inquiries, permissions, or collaboration opportunities, please contact **yokeshrajasekaran01@gmail.com**.
