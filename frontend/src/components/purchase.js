import axios from 'axios';

const API_BASE = import.meta.env?.VITE_API_URL || 'http://127.0.0.1:8000/api';

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

function encodeDocNo(docNo) {
  return String(docNo || '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
}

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

async function postPurchase(endpoint, payload) {
  try {
    const res = await api.post(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function putPurchase(endpoint, payload) {
  try {
    const res = await api.put(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function getPurchaseList(endpoint) {
  try {
    const res = await api.get(endpoint);
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

async function getPurchaseDetail(endpoint) {
  try {
    const res = await api.get(endpoint);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

// ============================================================================
// SHARED PAYLOAD BUILDERS (Create POST, Edit PUT, Amend POST)
// ============================================================================
function buildOrderPayload(formData) {
  return {
    supplier_code: formData.supplierCode || formData.supplier || '',
    supplier_name: formData.supplierName || '',
    order_type: formData.orderType || 'Purchase',
    transaction_date: formData.transactionDate,
    expected_delivery_date: formData.deliveryDate || null,
    supplier_ref_no: formData.supplierRefNo || '',
    supplier_ref_date: formData.supplierRefDate || null,
    warehouse: formData.warehouse || '',
    currency: formData.currency || 'INR',
    price_list: formData.priceList || 'Standard Buying',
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
        schedule_date: r.deliveryDate || null,
        qty: r.qty || 0,
        uom: r.uom || 'Nos',
        rate: r.rate || 0,
        discount_pct: r.discountPct || 0,
        tax_rate: r.taxRate || 0,
        warehouse: r.warehouse || formData.warehouse || '',
      })),
  };
}

function buildReceiptPayload(formData) {
  return {
    supplier_code: formData.supplierCode || formData.supplier || '',
    supplier_name: formData.supplierName || '',
    against_order_no: formData.againstOrder || '',
    posting_date: formData.postingDate,
    posting_time: formData.postingTime || '',
    target_warehouse: formData.warehouse || '',
    supplier_ref_no: formData.supplierRefNo || '',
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
        purchase_order_detail_id: r.purchaseOrderDetailId || null,
        item_code: r.itemCode,
        description: r.description || '',
        pending_qty: r.pendingQty || 0,
        received_qty: r.qty || 0,
        uom: r.uom || 'Nos',
        rate: r.rate || 0,
        tax_rate: r.taxRate || 0,
        warehouse: r.warehouse || formData.warehouse || '',
      })),
  };
}

function buildInvoicePayload(formData) {
  return {
    supplier_code: formData.supplierCode || formData.supplier || '',
    supplier_name: formData.supplierName || '',
    reference_order_no: formData.referenceOrder || '',
    reference_receipt_no: formData.referenceReceipt || '',
    posting_date: formData.postingDate,
    payment_terms: formData.paymentTerms || 'Net 30',
    due_date: formData.dueDate || null,
    currency: formData.currency || 'INR',
    credit_to_account: formData.creditTo || '2010',
    bill_no: formData.billNo || '',
    bill_date: formData.billDate || null,
    update_stock: Boolean(formData.updateStock),
    tax_inclusive: Boolean(formData.taxInclusive),
    target_warehouse: formData.warehouse || '',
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
        purchase_receipt_detail_id: r.purchaseReceiptDetailId || null,
        item_code: r.itemCode,
        description: r.description || '',
        qty: r.qty || 0,
        uom: r.uom || 'Nos',
        rate: r.rate || 0,
        discount_pct: r.discountPct || 0,
        tax_rate: r.taxRate || 0,
        expense_account: r.expenseAccount || '5010',
        warehouse: r.warehouse || formData.warehouse || '',
      })),
  };
}

function buildPaymentPayload(formData) {
  return {
    supplier_code: formData.supplierCode || formData.supplier || '',
    supplier_name: formData.supplierName || '',
    posting_date: formData.postingDate,
    mode_of_payment: formData.modeOfPayment || 'Bank Transfer',
    currency: formData.currency || 'INR',
    paid_from_account: formData.paidFrom || '1020',
    paid_to_account: formData.paidTo || '2010',
    amount_paid: formData.amountPaid || 0,
    reference_no: formData.referenceNo || '',
    reference_date: formData.referenceDate || null,
    write_off_amount: formData.writeOffAmount || 0,
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    allocations: (formData.allocations || [])
      .filter((r) => r.invoiceNo && Number(r.allocatedAmount) > 0)
      .map((r) => ({
        reference_type: r.referenceType || 'Purchase Invoice',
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
    supplier_code: formData.supplierCode || formData.supplier || '',
    supplier_name: formData.supplierName || '',
    return_against_no: formData.returnAgainst || '',
    posting_date: formData.postingDate,
    return_reason: formData.returnReason || 'Damaged Goods',
    currency: formData.currency || 'INR',
    return_stock: Boolean(formData.returnStock),
    return_warehouse: formData.warehouse || '',
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode && Number(r.qty) > 0)
      .map((r) => ({
        purchase_invoice_detail_id: r.purchaseInvoiceDetailId || null,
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

// CREATE (POST)
export const createPurchaseOrder = (formData) =>
  postPurchase('/purchase/orders/', buildOrderPayload(formData));
export const createPurchaseReceipt = (formData) =>
  postPurchase('/purchase/receipts/', buildReceiptPayload(formData));
export const createPurchaseInvoice = (formData) =>
  postPurchase('/purchase/invoices/', buildInvoicePayload(formData));
export const createPurchasePayment = (formData) =>
  postPurchase('/purchase/payments/', buildPaymentPayload(formData));
export const createPurchaseReturn = (formData) =>
  postPurchase('/purchase/returns/', buildReturnPayload(formData));

// UPDATE (PUT — Draft only)
export const updatePurchaseOrder = (docNo, formData) =>
  putPurchase(`/purchase/orders/${encodeDocNo(docNo)}/`, buildOrderPayload(formData));
export const updatePurchaseReceipt = (docNo, formData) =>
  putPurchase(`/purchase/receipts/${encodeDocNo(docNo)}/`, buildReceiptPayload(formData));
export const updatePurchaseInvoice = (docNo, formData) =>
  putPurchase(`/purchase/invoices/${encodeDocNo(docNo)}/`, buildInvoicePayload(formData));
export const updatePurchasePayment = (docNo, formData) =>
  putPurchase(`/purchase/payments/${encodeDocNo(docNo)}/`, buildPaymentPayload(formData));
export const updatePurchaseReturn = (docNo, formData) =>
  putPurchase(`/purchase/returns/${encodeDocNo(docNo)}/`, buildReturnPayload(formData));

// AMEND / REVISE (POST — Submitted -> Cancelled + /1, /2, /3)
export const amendPurchaseOrder = (docNo, formData, reason = '') =>
  postPurchase(`/purchase/orders/${encodeDocNo(docNo)}/amend/`, { ...buildOrderPayload(formData), cancel_reason: reason });
export const amendPurchaseReceipt = (docNo, formData, reason = '') =>
  postPurchase(`/purchase/receipts/${encodeDocNo(docNo)}/amend/`, { ...buildReceiptPayload(formData), cancel_reason: reason });
export const amendPurchaseInvoice = (docNo, formData, reason = '') =>
  postPurchase(`/purchase/invoices/${encodeDocNo(docNo)}/amend/`, { ...buildInvoicePayload(formData), cancel_reason: reason });
export const amendPurchasePayment = (docNo, formData, reason = '') =>
  postPurchase(`/purchase/payments/${encodeDocNo(docNo)}/amend/`, { ...buildPaymentPayload(formData), cancel_reason: reason });
export const amendPurchaseReturn = (docNo, formData, reason = '') =>
  postPurchase(`/purchase/returns/${encodeDocNo(docNo)}/amend/`, { ...buildReturnPayload(formData), cancel_reason: reason });

// LIST & DETAIL FETCHERS (GET)
export const fetchPurchaseOrders = () => getPurchaseList('/purchase/orders/');
export const fetchPurchaseReceipts = () => getPurchaseList('/purchase/receipts/');
export const fetchPurchaseInvoices = () => getPurchaseList('/purchase/invoices/');
export const fetchPurchasePayments = () => getPurchaseList('/purchase/payments/');
export const fetchPurchaseReturns = () => getPurchaseList('/purchase/returns/');

export const fetchPurchaseOrderDetail = (docNo) =>
  getPurchaseDetail(`/purchase/orders/${encodeDocNo(docNo)}/`);
export const fetchPurchaseReceiptDetail = (docNo) =>
  getPurchaseDetail(`/purchase/receipts/${encodeDocNo(docNo)}/`);
export const fetchPurchaseInvoiceDetail = (docNo) =>
  getPurchaseDetail(`/purchase/invoices/${encodeDocNo(docNo)}/`);
export const fetchPurchasePaymentDetail = (docNo) =>
  getPurchaseDetail(`/purchase/payments/${encodeDocNo(docNo)}/`);
export const fetchPurchaseReturnDetail = (docNo) =>
  getPurchaseDetail(`/purchase/returns/${encodeDocNo(docNo)}/`);

const PurchaseConnector = {
  createPurchaseOrder,
  createPurchaseReceipt,
  createPurchaseInvoice,
  createPurchasePayment,
  createPurchaseReturn,
  updatePurchaseOrder,
  updatePurchaseReceipt,
  updatePurchaseInvoice,
  updatePurchasePayment,
  updatePurchaseReturn,
  amendPurchaseOrder,
  amendPurchaseReceipt,
  amendPurchaseInvoice,
  amendPurchasePayment,
  amendPurchaseReturn,
  fetchPurchaseOrders,
  fetchPurchaseReceipts,
  fetchPurchaseInvoices,
  fetchPurchasePayments,
  fetchPurchaseReturns,
  fetchPurchaseOrderDetail,
  fetchPurchaseReceiptDetail,
  fetchPurchaseInvoiceDetail,
  fetchPurchasePaymentDetail,
  fetchPurchaseReturnDetail,
};

export default PurchaseConnector;
