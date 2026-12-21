import api from './apiClient.js';

function encodeCode(code) {
  return String(code || '')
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

function buildSupplierPayload(formData) {
  return {
    supplier_code: formData.supplierCode || '',
    supplier_name: formData.supplierName || '',
    supplier_type: formData.supplierType || 'Company',
    supplier_group: formData.supplierGroup || 'Raw Material',
    country: formData.country || 'India',
    tax_id: formData.taxId || '',
    currency: formData.currency || 'INR',
    price_list: formData.priceList || 'Standard Buying',
    payment_terms: formData.paymentTerms || 'Net 30',
    credit_limit: formData.creditLimit || 0,
    payable_account: formData.payableAccount || '2010',
    bank_account: formData.bankAccount || '',
    website: formData.website || '',
    billing_address: formData.billingAddress || '',
    shipping_address: formData.shippingAddress || '',
    notes: formData.notes || '',
    is_transporter: Boolean(formData.isTransporter),
    on_hold: Boolean(formData.onHold),
    disabled: Boolean(formData.disabled),
    contacts: (formData.contacts || [])
      .filter((c) => (c.contactName || c.contact_name || '').trim())
      .map((c) => ({
        contact_name: (c.contactName ?? c.contact_name ?? '').trim(),
        designation: (c.designation || '').trim(),
        department: (c.department || '').trim(),
        phone: (c.phone || '').trim(),
        mobile: (c.mobile || '').trim(),
        email: (c.email || '').trim(),
        is_primary: Boolean(c.isPrimary ?? c.is_primary),
        notes: (c.notes || '').trim(),
      })),
  };
}

export async function fetchSuppliers() {
  try {
    const res = await api.get('/suppliers/');
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

export async function fetchSupplierDetail(supplierCode) {
  try {
    const res = await api.get(`/suppliers/${encodeCode(supplierCode)}/`);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function createSupplier(formData) {
  try {
    const res = await api.post('/suppliers/', buildSupplierPayload(formData));
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function updateSupplier(supplierCode, formData) {
  try {
    const res = await api.put(
      `/suppliers/${encodeCode(supplierCode)}/`,
      buildSupplierPayload(formData)
    );
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

const SupplierConnector = {
  fetchSuppliers,
  fetchSupplierDetail,
  createSupplier,
  updateSupplier,
};

export default SupplierConnector;
