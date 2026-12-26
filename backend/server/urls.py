"""
URL configuration for server project.
"""
from django.contrib import admin
from django.urls import path
import sales
import purchase
import inventory
import customer
import supplier
import auth_saas
import manufacturing
import hrm
import accounts
import reports
import dashboard
import activity_log
import permissions_rbac

urlpatterns = [
    path('admin/', admin.site.urls),

    # Sales module endpoints (single-file sales.py + revision_engine.py)
    # Using <path:doc_no> supports revision suffixes like SAL-ORD-2026-0001/1
    path('api/sales/orders/', sales.sales_orders_view, name='sales-orders'),
    path('api/sales/orders/<path:doc_no>/amend/', sales.sales_order_amend_view, name='sales-order-amend'),
    path('api/sales/orders/<path:doc_no>/', sales.sales_order_detail_view, name='sales-order-detail'),

    path('api/sales/deliveries/', sales.sales_deliveries_view, name='sales-deliveries'),
    path('api/sales/deliveries/<path:doc_no>/amend/', sales.sales_delivery_amend_view, name='sales-delivery-amend'),
    path('api/sales/deliveries/<path:doc_no>/', sales.sales_delivery_detail_view, name='sales-delivery-detail'),

    path('api/sales/invoices/', sales.sales_invoices_view, name='sales-invoices'),
    path('api/sales/invoices/<path:doc_no>/amend/', sales.sales_invoice_amend_view, name='sales-invoice-amend'),
    path('api/sales/invoices/<path:doc_no>/', sales.sales_invoice_detail_view, name='sales-invoice-detail'),

    path('api/sales/payments/', sales.sales_payments_view, name='sales-payments'),
    path('api/sales/payments/<path:doc_no>/amend/', sales.sales_payment_amend_view, name='sales-payment-amend'),
    path('api/sales/payments/<path:doc_no>/', sales.sales_payment_detail_view, name='sales-payment-detail'),

    path('api/sales/returns/', sales.sales_returns_view, name='sales-returns'),
    path('api/sales/returns/<path:doc_no>/amend/', sales.sales_return_amend_view, name='sales-return-amend'),
    path('api/sales/returns/<path:doc_no>/', sales.sales_return_detail_view, name='sales-return-detail'),

    # Purchase module endpoints (single-file purchase.py + revision_engine.py)
    path('api/purchase/orders/', purchase.purchase_orders_view, name='purchase-orders'),
    path('api/purchase/orders/<path:doc_no>/amend/', purchase.purchase_order_amend_view, name='purchase-order-amend'),
    path('api/purchase/orders/<path:doc_no>/', purchase.purchase_order_detail_view, name='purchase-order-detail'),

    path('api/purchase/receipts/', purchase.purchase_receipts_view, name='purchase-receipts'),
    path('api/purchase/receipts/<path:doc_no>/amend/', purchase.purchase_receipt_amend_view, name='purchase-receipt-amend'),
    path('api/purchase/receipts/<path:doc_no>/', purchase.purchase_receipt_detail_view, name='purchase-receipt-detail'),

    path('api/purchase/invoices/', purchase.purchase_invoices_view, name='purchase-invoices'),
    path('api/purchase/invoices/<path:doc_no>/amend/', purchase.purchase_invoice_amend_view, name='purchase-invoice-amend'),
    path('api/purchase/invoices/<path:doc_no>/', purchase.purchase_invoice_detail_view, name='purchase-invoice-detail'),

    path('api/purchase/payments/', purchase.purchase_payments_view, name='purchase-payments'),
    path('api/purchase/payments/<path:doc_no>/amend/', purchase.purchase_payment_amend_view, name='purchase-payment-amend'),
    path('api/purchase/payments/<path:doc_no>/', purchase.purchase_payment_detail_view, name='purchase-payment-detail'),

    path('api/purchase/returns/', purchase.purchase_returns_view, name='purchase-returns'),
    path('api/purchase/returns/<path:doc_no>/amend/', purchase.purchase_return_amend_view, name='purchase-return-amend'),
    path('api/purchase/returns/<path:doc_no>/', purchase.purchase_return_detail_view, name='purchase-return-detail'),

    # Inventory & Stock Moves endpoints (inventory.py + stock_moves.py + revision_engine.py)
    path('api/inventory/items/', inventory.items_view, name='inventory-items'),
    path('api/inventory/items/<path:item_code>/', inventory.item_detail_view, name='inventory-item-detail'),

    path('api/inventory/adjustments/', inventory.adjustments_view, name='inventory-adjustments'),
    path('api/inventory/adjustments/<path:doc_no>/amend/', inventory.adjustment_amend_view, name='inventory-adjustment-amend'),
    path('api/inventory/adjustments/<path:doc_no>/', inventory.adjustment_detail_view, name='inventory-adjustment-detail'),

    path('api/inventory/disposals/', inventory.disposals_view, name='inventory-disposals'),
    path('api/inventory/disposals/<path:doc_no>/amend/', inventory.disposal_amend_view, name='inventory-disposal-amend'),
    path('api/inventory/disposals/<path:doc_no>/', inventory.disposal_detail_view, name='inventory-disposal-detail'),

    path('api/inventory/transfers/', inventory.transfers_view, name='inventory-transfers'),
    path('api/inventory/transfers/<path:doc_no>/amend/', inventory.transfer_amend_view, name='inventory-transfer-amend'),
    path('api/inventory/transfers/<path:doc_no>/', inventory.transfer_detail_view, name='inventory-transfer-detail'),

    path('api/inventory/stock-moves/', inventory.stock_moves_view, name='inventory-stock-moves'),
    path('api/inventory/stock-bins/', inventory.stock_bins_view, name='inventory-stock-bins'),

    # Customer & Supplier master endpoints (multi-contact with single primary)
    path('api/customers/', customer.customers_view, name='customers'),
    path('api/customers/<path:customer_code>/', customer.customer_detail_view, name='customer-detail'),

    path('api/suppliers/', supplier.suppliers_view, name='suppliers'),
    path('api/suppliers/<path:supplier_code>/', supplier.supplier_detail_view, name='supplier-detail'),
    # Central Main-DB Auth & Company Provisioning endpoints
    path('api/auth/signup/', auth_saas.signup_view, name='auth-signup'),
    path('api/auth/login/', auth_saas.login_view, name='auth-login'),
    path('api/auth/logout/', auth_saas.logout_view, name='auth-logout'),
    path('api/auth/me/', auth_saas.me_view, name='auth-me'),
    path('api/company/users/', auth_saas.company_users_view, name='company-users'),
    # Granular User Permissions & RBAC endpoints (single-file permissions_rbac.py)
    path('api/company/permissions/catalog/', permissions_rbac.permissions_catalog_view, name='permissions-catalog'),
    path('api/company/permissions/me/', permissions_rbac.my_permissions_view, name='permissions-me'),
    path('api/company/permissions/<int:user_id>/preset/', permissions_rbac.user_permissions_preset_view, name='permissions-user-preset'),
    path('api/company/permissions/<int:user_id>/', permissions_rbac.user_permissions_detail_view, name='permissions-user-detail'),

    # Manufacturing module endpoints (single-file manufacturing.py)
    path('api/manufacturing/boms/', manufacturing.boms_view, name='mfg-boms'),
    path('api/manufacturing/boms/<path:doc_no>/amend/', manufacturing.bom_amend_view, name='mfg-bom-amend'),
    path('api/manufacturing/boms/<path:doc_no>/', manufacturing.bom_detail_view, name='mfg-bom-detail'),

    path('api/manufacturing/work-orders/', manufacturing.work_orders_view, name='mfg-work-orders'),
    path('api/manufacturing/work-orders/<path:doc_no>/amend/', manufacturing.work_order_amend_view, name='mfg-work-order-amend'),
    path('api/manufacturing/work-orders/<path:doc_no>/', manufacturing.work_order_detail_view, name='mfg-work-order-detail'),

    path('api/manufacturing/material-issues/', manufacturing.material_issues_view, name='mfg-material-issues'),
    path('api/manufacturing/material-issues/<path:doc_no>/amend/', manufacturing.material_issue_amend_view, name='mfg-material-issue-amend'),
    path('api/manufacturing/material-issues/<path:doc_no>/', manufacturing.material_issue_detail_view, name='mfg-material-issue-detail'),

    path('api/manufacturing/production-entries/', manufacturing.production_entries_view, name='mfg-production-entries'),
    path('api/manufacturing/production-entries/<path:doc_no>/amend/', manufacturing.production_entry_amend_view, name='mfg-production-entry-amend'),
    path('api/manufacturing/production-entries/<path:doc_no>/', manufacturing.production_entry_detail_view, name='mfg-production-entry-detail'),

    # HRM module endpoints (single-file hrm.py)
    path('api/hrm/employees/', hrm.employees_view, name='hrm-employees'),
    path('api/hrm/employees/<path:employee_code>/', hrm.employee_detail_view, name='hrm-employee-detail'),

    path('api/hrm/attendance/', hrm.attendance_view, name='hrm-attendance'),
    path('api/hrm/attendance/bulk/', hrm.attendance_bulk_view, name='hrm-attendance-bulk'),
    path('api/hrm/attendance/<int:att_id>/', hrm.attendance_detail_view, name='hrm-attendance-detail'),

    path('api/hrm/leaves/', hrm.leaves_view, name='hrm-leaves'),
    path('api/hrm/leaves/<path:doc_no>/decision/', hrm.leave_decision_view, name='hrm-leave-decision'),
    path('api/hrm/leaves/<path:doc_no>/', hrm.leave_detail_view, name='hrm-leave-detail'),

    path('api/hrm/payroll/preview/', hrm.payroll_preview_view, name='hrm-payroll-preview'),
    path('api/hrm/salary-slips/', hrm.salary_slips_view, name='hrm-salary-slips'),
    path('api/hrm/salary-slips/<path:doc_no>/amend/', hrm.salary_slip_amend_view, name='hrm-salary-slip-amend'),
    path('api/hrm/salary-slips/<path:doc_no>/mark-paid/', hrm.salary_slip_mark_paid_view, name='hrm-salary-slip-paid'),
    path('api/hrm/salary-slips/<path:doc_no>/', hrm.salary_slip_detail_view, name='hrm-salary-slip-detail'),

    path('api/hrm/departments/', hrm.departments_view, name='hrm-departments'),
    path('api/hrm/designations/', hrm.designations_view, name='hrm-designations'),
    path('api/hrm/holidays/', hrm.holidays_view, name='hrm-holidays'),
    path('api/hrm/holidays/<int:holiday_id>/', hrm.holiday_delete_view, name='hrm-holiday-delete'),

    # Accounts, General Ledger & Banking endpoints (accounts.py + gl_engine.py)
    path('api/accounts/settings/', accounts.settings_view, name='accounts-settings'),
    path('api/accounts/fiscal-periods/', accounts.fiscal_periods_view, name='accounts-fiscal-periods'),
    path('api/accounts/fiscal-periods/<int:period_id>/toggle-status/', accounts.fiscal_period_toggle_view, name='accounts-fiscal-period-toggle'),
    path('api/accounts/coa/', accounts.coa_view, name='accounts-coa'),
    path('api/accounts/coa/<path:account_code>/', accounts.coa_detail_view, name='accounts-coa-detail'),
    path('api/accounts/gl-entries/', accounts.gl_entries_view, name='accounts-gl-entries'),
    path('api/accounts/backfill-gl/', accounts.backfill_gl_view, name='accounts-backfill-gl'),

    path('api/accounts/journal-entries/', accounts.journal_entries_view, name='accounts-journal-entries'),
    path('api/accounts/journal-entries/<path:doc_no>/amend/', accounts.journal_entry_amend_view, name='accounts-journal-entry-amend'),
    path('api/accounts/journal-entries/<path:doc_no>/', accounts.journal_entry_detail_view, name='accounts-journal-entry-detail'),

    path('api/accounts/bank-accounts/', accounts.bank_accounts_view, name='accounts-bank-accounts'),
    path('api/accounts/bank-accounts/<path:bank_code>/', accounts.bank_account_detail_view, name='accounts-bank-account-detail'),
    path('api/accounts/bank-transactions/', accounts.bank_transactions_view, name='accounts-bank-transactions'),
    path('api/accounts/bank-transactions/<path:doc_no>/amend/', accounts.bank_transaction_amend_view, name='accounts-bank-transaction-amend'),
    path('api/accounts/bank-transactions/<path:doc_no>/reconcile/', accounts.bank_transaction_reconcile_view, name='accounts-bank-transaction-reconcile'),
    path('api/accounts/bank-transactions/<path:doc_no>/', accounts.bank_transaction_detail_view, name='accounts-bank-transaction-detail'),

    path('api/accounts/reports/trial-balance/', accounts.trial_balance_view, name='accounts-report-tb'),
    path('api/accounts/reports/profit-and-loss/', accounts.profit_and_loss_view, name='accounts-report-pl'),
    path('api/accounts/reports/balance-sheet/', accounts.balance_sheet_view, name='accounts-report-bs'),

    # CRM module endpoints inside customer.py
    path('api/crm/dashboard/', customer.crm_dashboard_view, name='crm-dashboard'),
    path('api/crm/customer-history/<path:customer_code>/', customer.crm_customer_history_view, name='crm-customer-history'),

    path('api/crm/leads/', customer.crm_leads_view, name='crm-leads'),
    path('api/crm/leads/<path:doc_no>/convert-customer/', customer.crm_lead_convert_customer_view, name='crm-lead-convert-cust'),
    path('api/crm/leads/<path:doc_no>/convert-opportunity/', customer.crm_lead_convert_opportunity_view, name='crm-lead-convert-opp'),
    path('api/crm/leads/<path:doc_no>/mark-lost/', customer.crm_lead_mark_lost_view, name='crm-lead-lost'),
    path('api/crm/leads/<path:doc_no>/', customer.crm_lead_detail_view, name='crm-lead-detail'),

    path('api/crm/opportunities/', customer.crm_opportunities_view, name='crm-opportunities'),
    path('api/crm/opportunities/<path:doc_no>/stage/', customer.crm_opportunity_stage_view, name='crm-opp-stage'),
    path('api/crm/opportunities/<path:doc_no>/mark-lost/', customer.crm_opportunity_mark_lost_view, name='crm-opp-lost'),
    path('api/crm/opportunities/<path:doc_no>/convert-customer/', customer.crm_opportunity_convert_customer_view, name='crm-opp-convert-cust'),
    path('api/crm/opportunities/<path:doc_no>/', customer.crm_opportunity_detail_view, name='crm-opp-detail'),

    path('api/crm/quotations/', customer.crm_quotations_view, name='crm-quotations'),
    path('api/crm/quotations/<path:doc_no>/amend/', customer.crm_quotation_amend_view, name='crm-qtn-amend'),
    path('api/crm/quotations/<path:doc_no>/status/', customer.crm_quotation_status_view, name='crm-qtn-status'),
    path('api/crm/quotations/<path:doc_no>/convert-sales-order/', customer.crm_quotation_convert_so_view, name='crm-qtn-convert-so'),
    path('api/crm/quotations/<path:doc_no>/', customer.crm_quotation_detail_view, name='crm-qtn-detail'),

    path('api/crm/activities/', customer.crm_activities_view, name='crm-activities'),
    path('api/crm/activities/<int:activity_id>/complete/', customer.crm_activity_complete_view, name='crm-activity-complete'),
    path('api/crm/activities/<int:activity_id>/', customer.crm_activity_detail_view, name='crm-activity-detail'),

    path('api/crm/stages/', customer.crm_stages_view, name='crm-stages'),
    path('api/crm/stages/<int:stage_id>/', customer.crm_stage_delete_view, name='crm-stage-delete'),
    path('api/crm/sources/', customer.crm_sources_view, name='crm-sources'),
    path('api/crm/sources/<int:source_id>/', customer.crm_source_delete_view, name='crm-source-delete'),
    path('api/crm/lost-reasons/', customer.crm_lost_reasons_view, name='crm-lost-reasons'),
    path('api/crm/lost-reasons/<int:reason_id>/', customer.crm_lost_reason_delete_view, name='crm-lost-reason-delete'),

    # Unified Reports Center endpoints (single-file reports.py)
    path('api/reports/catalog/', reports.reports_catalog_view, name='reports-catalog'),
    path('api/reports/<str:report_id>/', reports.run_report_view, name='reports-run'),

    # Owner / Executive Dashboard endpoint (single-file dashboard.py)
    path('api/dashboard/owner/', dashboard.owner_dashboard_view, name='dashboard-owner'),

    # Immutable Activity & Audit Log endpoints (single-file activity_log.py)
    path('api/activity-log/summary/', activity_log.activity_log_summary_view, name='activity-log-summary'),
    path('api/activity-log/<int:log_id>/', activity_log.activity_log_detail_view, name='activity-log-detail'),
    path('api/activity-log/', activity_log.activity_log_list_view, name='activity-log-list'),
]
