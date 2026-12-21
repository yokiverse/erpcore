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

function buildCustomerPayload(formData) {
  return {
    customer_code: formData.customerCode || '',
    customer_name: formData.customerName || '',
    customer_type: formData.customerType || 'Company',
    customer_group: formData.customerGroup || 'Commercial',
    territory: formData.territory || 'India',
    tax_id: formData.taxId || '',
    currency: formData.currency || 'INR',
    price_list: formData.priceList || 'Standard Selling',
    payment_terms: formData.paymentTerms || 'Net 30',
    credit_limit: formData.creditLimit || 0,
    receivable_account: formData.receivableAccount || '1200',
    website: formData.website || '',
    billing_address: formData.billingAddress || '',
    shipping_address: formData.shippingAddress || '',
    notes: formData.notes || '',
    is_frozen: Boolean(formData.isFrozen),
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

export async function fetchCustomers() {
  try {
    const res = await api.get('/customers/');
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

export async function fetchCustomerDetail(customerCode) {
  try {
    const res = await api.get(`/customers/${encodeCode(customerCode)}/`);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function createCustomer(formData) {
  try {
    const res = await api.post('/customers/', buildCustomerPayload(formData));
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function updateCustomer(customerCode, formData) {
  try {
    const res = await api.put(
      `/customers/${encodeCode(customerCode)}/`,
      buildCustomerPayload(formData)
    );
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

const CustomerConnector = {
  fetchCustomers,
  fetchCustomerDetail,
  createCustomer,
  updateCustomer,
};

export default CustomerConnector;
