"""
URL configuration for server project.
"""
from django.contrib import admin
from django.urls import path
import sales
import purchase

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
]
