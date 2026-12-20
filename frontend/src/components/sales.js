import axios from 'axios';

const API_BASE = import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8000/api';

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

function extractError(err) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (typeof err?.response?.data === 'string' && err.response.data.trim()) {
    return err.response.data;
  }
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach backend server (http://127.0.0.1:8000). Ensure Django and MySQL are running.';
  }
  return err?.message || 'Unexpected error communicating with the server.';
}

async function postSales(endpoint, payload) {
  try {
    const res = await api.post(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function putSales(endpoint, payload) {
  try {
    const res = await api.put(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function getSalesList(endpoint) {
  try {
    const res = await api.get(endpoint);
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

function encodeDocNo(docNo) {
  return String(docNo || '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
}

async function getSalesDetail(endpoint) {
  try {
    const res = await api.get(endpoint);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

// ============================================================================
// SHARED PAYLOAD BUILDERS (Used identically by Create POST & Edit PUT)
// ============================================================================
function buildOrderPayload(formData) {
  return {
    customer_code: formData.customerCode || formData.customer || '',
    customer_name: formData.customerName || '',
    order_type: formData.orderType || 'Sales',
    transaction_date: formData.transactionDate,
    expected_delivery_date: formData.deliveryDate || null,
    po_no: formData.poNo || '',
    po_date: formData.poDate || null,
    warehouse: formData.warehouse || '',
    currency: formData.currency || 'INR',
    price_list: formData.priceList || 'Standard Selling',
    contact_person: formData.contactPerson || '',
    payment_terms: formData.paymentTerms || 'Net 30',
    billing_address: formData.billingAddress || '',
    shipping_address: formData.shippingAddress || '',
    terms: formData.terms || '',
    remarks: formData.remarks || '',
    apply_discount_on: formData.applyDiscountOn || 'Grand Total',
    additional_discount_pct: formData.additionalDiscountPct || 0,
    additional_discount_amt: formData.additionalDiscountAmt || 0,
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        item_code: r.itemCode,
        description: r.description || '',
        delivery_date: r.deliveryDate || null,
        qty: r.qty || 0,
        uom: r.uom || 'Nos',
        rate: r.rate || 0,
        discount_pct: r.discountPct || 0,
        tax_rate: r.taxRate || 0,
        warehouse: r.warehouse || formData.warehouse || '',
      })),
  };
}

function buildDeliveryPayload(formData) {
  return {
    customer_code: formData.customerCode || formData.customer || '',
    customer_name: formData.customerName || '',
    against_order_no: formData.againstOrder || '',
    posting_date: formData.postingDate,
    posting_time: formData.postingTime || '',
    source_warehouse: formData.warehouse || '',
    po_no: formData.poNo || '',
    carrier: formData.carrier || '',
    tracking_no: formData.trackingNo || '',
    currency: formData.currency || 'INR',
    contact_person: formData.contactPerson || '',
    shipping_address: formData.shippingAddress || '',
    billing_address: formData.billingAddress || '',
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        sales_order_detail_id: r.salesOrderDetailId || null,
        item_code: r.itemCode,
        description: r.description || '',
        ordered_qty: r.orderedQty || 0,
        pending_qty: r.pendingQty || 0,
        delivered_qty: r.qty || 0,
        uom: r.uom || 'Nos',
        rate: r.rate || 0,
        tax_rate: r.taxRate || 0,
        warehouse: r.warehouse || formData.warehouse || '',
      })),
  };
}

function buildInvoicePayload(formData) {
  return {
    customer_code: formData.customerCode || formData.customer || '',
    customer_name: formData.customerName || '',
    reference_order_no: formData.referenceOrder || '',
    reference_delivery_no: formData.referenceDelivery || '',
    posting_date: formData.postingDate,
    payment_terms: formData.paymentTerms || 'Net 30',
    due_date: formData.dueDate || null,
    currency: formData.currency || 'INR',
    debit_to_account: formData.debitTo || '1200',
    po_no: formData.poNo || '',
    po_date: formData.poDate || null,
    update_stock: Boolean(formData.updateStock),
    tax_inclusive: Boolean(formData.taxInclusive),
    source_warehouse: formData.warehouse || '',
    billing_address: formData.billingAddress || '',
    shipping_address: formData.shippingAddress || '',
    terms: formData.terms || '',
    remarks: formData.remarks || '',
    apply_discount_on: formData.applyDiscountOn || 'Grand Total',
    additional_discount_pct: formData.additionalDiscountPct || 0,
    additional_discount_amt: formData.additionalDiscountAmt || 0,
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        sales_delivery_detail_id: r.salesDeliveryDetailId || null,
        item_code: r.itemCode,
        description: r.description || '',
        qty: r.qty || 0,
        uom: r.uom || 'Nos',
        rate: r.rate || 0,
        discount_pct: r.discountPct || 0,
        tax_rate: r.taxRate || 0,
        income_account: r.incomeAccount || '4010',
        warehouse: r.warehouse || formData.warehouse || '',
      })),
  };
}

function buildPaymentPayload(formData) {
  return {
    customer_code: formData.customerCode || formData.customer || '',
    customer_name: formData.customerName || '',
    posting_date: formData.postingDate,
    mode_of_payment: formData.modeOfPayment || 'Bank Transfer',
    currency: formData.currency || 'INR',
    paid_from_account: formData.paidFrom || '1200',
    paid_to_account: formData.paidTo || '1020',
    amount_received: formData.amountReceived || 0,
    reference_no: formData.referenceNo || '',
    reference_date: formData.referenceDate || null,
    write_off_amount: formData.writeOffAmount || 0,
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    allocations: (formData.allocations || [])
      .filter((r) => r.invoiceNo && Number(r.allocatedAmount) > 0)
      .map((r) => ({
        reference_type: r.referenceType || 'Sales Invoice',
        reference_doc_no: r.invoiceNo,
        due_date: r.dueDate && r.dueDate !== '—' ? r.dueDate : null,
        total_amount: r.totalAmount || 0,
        outstanding_amount: r.outstandingAmount || 0,
        allocated_amount: r.allocatedAmount || 0,
      })),
  };
}

function buildReturnPayload(formData) {
  return {
    customer_code: formData.customerCode || formData.customer || '',
    customer_name: formData.customerName || '',
    return_against_no: formData.returnAgainst || '',
    posting_date: formData.postingDate,
    return_reason: formData.returnReason || 'Damaged Goods',
    currency: formData.currency || 'INR',
    restock_inventory: Boolean(formData.restockInventory),
    return_warehouse: formData.warehouse || '',
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode && Number(r.qty) > 0)
      .map((r) => ({
        sales_invoice_detail_id: r.salesInvoiceDetailId || null,
        item_code: r.itemCode,
        description: r.description || '',
        original_qty: r.originalQty || 0,
        returnable_qty: r.maxReturnQty ?? r.originalQty ?? 0,
        return_qty: r.qty || 0,
        uom: r.uom || 'Nos',
        rate: r.rate || 0,
        tax_rate: r.taxRate || 0,
      })),
  };
}

// ============================================================================
// CREATE (POST) — Backend generates doc_no atomically
// ============================================================================
export const createSalesOrder = (formData) =>
  postSales('/sales/orders/', buildOrderPayload(formData));
export const createSalesDelivery = (formData) =>
  postSales('/sales/deliveries/', buildDeliveryPayload(formData));
export const createSalesInvoice = (formData) =>
  postSales('/sales/invoices/', buildInvoicePayload(formData));
export const createSalesPayment = (formData) =>
  postSales('/sales/payments/', buildPaymentPayload(formData));
export const createSalesReturn = (formData) =>
  postSales('/sales/returns/', buildReturnPayload(formData));

// ============================================================================
// UPDATE (PUT) — Draft-only edits keeping original doc_no
// ============================================================================
export const updateSalesOrder = (docNo, formData) =>
  putSales(`/sales/orders/${encodeDocNo(docNo)}/`, buildOrderPayload(formData));
export const updateSalesDelivery = (docNo, formData) =>
  putSales(`/sales/deliveries/${encodeDocNo(docNo)}/`, buildDeliveryPayload(formData));
export const updateSalesInvoice = (docNo, formData) =>
  putSales(`/sales/invoices/${encodeDocNo(docNo)}/`, buildInvoicePayload(formData));
export const updateSalesPayment = (docNo, formData) =>
  putSales(`/sales/payments/${encodeDocNo(docNo)}/`, buildPaymentPayload(formData));
export const updateSalesReturn = (docNo, formData) =>
  putSales(`/sales/returns/${encodeDocNo(docNo)}/`, buildReturnPayload(formData));

// ============================================================================
// AMEND / REVISE (POST) — Cancels Submitted doc & creates /1, /2, /3 revision
// ============================================================================
export const amendSalesOrder = (docNo, formData, reason = '') =>
  postSales(`/sales/orders/${encodeDocNo(docNo)}/amend/`, {
    ...buildOrderPayload(formData),
    cancel_reason: reason,
  });
export const amendSalesDelivery = (docNo, formData, reason = '') =>
  postSales(`/sales/deliveries/${encodeDocNo(docNo)}/amend/`, {
    ...buildDeliveryPayload(formData),
    cancel_reason: reason,
  });
export const amendSalesInvoice = (docNo, formData, reason = '') =>
  postSales(`/sales/invoices/${encodeDocNo(docNo)}/amend/`, {
    ...buildInvoicePayload(formData),
    cancel_reason: reason,
  });
export const amendSalesPayment = (docNo, formData, reason = '') =>
  postSales(`/sales/payments/${encodeDocNo(docNo)}/amend/`, {
    ...buildPaymentPayload(formData),
    cancel_reason: reason,
  });
export const amendSalesReturn = (docNo, formData, reason = '') =>
  postSales(`/sales/returns/${encodeDocNo(docNo)}/amend/`, {
    ...buildReturnPayload(formData),
    cancel_reason: reason,
  });

// ============================================================================
// LIST & DETAIL FETCHERS (GET)
// ============================================================================
export const fetchSalesOrders = () => getSalesList('/sales/orders/');
export const fetchSalesDeliveries = () => getSalesList('/sales/deliveries/');
export const fetchSalesInvoices = () => getSalesList('/sales/invoices/');
export const fetchSalesPayments = () => getSalesList('/sales/payments/');
export const fetchSalesReturns = () => getSalesList('/sales/returns/');

export const fetchSalesOrderDetail = (docNo) =>
  getSalesDetail(`/sales/orders/${encodeDocNo(docNo)}/`);
export const fetchSalesDeliveryDetail = (docNo) =>
  getSalesDetail(`/sales/deliveries/${encodeDocNo(docNo)}/`);
export const fetchSalesInvoiceDetail = (docNo) =>
  getSalesDetail(`/sales/invoices/${encodeDocNo(docNo)}/`);
export const fetchSalesPaymentDetail = (docNo) =>
  getSalesDetail(`/sales/payments/${encodeDocNo(docNo)}/`);
export const fetchSalesReturnDetail = (docNo) =>
  getSalesDetail(`/sales/returns/${encodeDocNo(docNo)}/`);

const SalesConnector = {
  createSalesOrder,
  createSalesDelivery,
  createSalesInvoice,
  createSalesPayment,
  createSalesReturn,
  updateSalesOrder,
  updateSalesDelivery,
  updateSalesInvoice,
  updateSalesPayment,
  updateSalesReturn,
  amendSalesOrder,
  amendSalesDelivery,
  amendSalesInvoice,
  amendSalesPayment,
  amendSalesReturn,
  fetchSalesOrders,
  fetchSalesDeliveries,
  fetchSalesInvoices,
  fetchSalesPayments,
  fetchSalesReturns,
  fetchSalesOrderDetail,
  fetchSalesDeliveryDetail,
  fetchSalesInvoiceDetail,
  fetchSalesPaymentDetail,
  fetchSalesReturnDetail,
};

export default SalesConnector;
