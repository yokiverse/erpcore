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
    const res = await api.get('/customers/', { params: { all: '1' } });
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

// ============================================================================
// CRM API CONNECTORS (/api/crm/...)
// ============================================================================
async function crmReq(promise, fallbackMsg) {
  try {
    const res = await promise;
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) || fallbackMsg };
  }
}

export const fetchCrmDashboard = () =>
  crmReq(api.get('/crm/dashboard/'), 'Failed to load CRM pipeline summary.');

export const fetchCustomerCrmHistory = (customerCode) =>
  crmReq(api.get(`/crm/customer-history/${encodeCode(customerCode)}/`), 'Failed to load CRM history.');

// Leads
export const fetchLeads = (status) =>
  crmReq(api.get('/crm/leads/', { params: status ? { status } : {} }), 'Failed to load leads.');
export const fetchLeadDetail = (docNo) =>
  crmReq(api.get(`/crm/leads/${encodeCode(docNo)}/`), 'Failed to load lead.');
export const createLead = (payload) =>
  crmReq(api.post('/crm/leads/', payload), 'Failed to create lead.');
export const updateLead = (docNo, payload) =>
  crmReq(api.put(`/crm/leads/${encodeCode(docNo)}/`, payload), 'Failed to update lead.');
export const convertLeadToCustomer = (docNo) =>
  crmReq(api.post(`/crm/leads/${encodeCode(docNo)}/convert-customer/`), 'Failed to convert lead.');
export const convertLeadToOpportunity = (docNo, payload = {}) =>
  crmReq(api.post(`/crm/leads/${encodeCode(docNo)}/convert-opportunity/`, payload), 'Failed to create opportunity.');
export const markLeadLost = (docNo, lostReason) =>
  crmReq(api.post(`/crm/leads/${encodeCode(docNo)}/mark-lost/`, { lost_reason: lostReason }), 'Failed to mark lead lost.');

// Opportunities
export const fetchOpportunities = () =>
  crmReq(api.get('/crm/opportunities/'), 'Failed to load opportunities.');
export const fetchOpportunityDetail = (docNo) =>
  crmReq(api.get(`/crm/opportunities/${encodeCode(docNo)}/`), 'Failed to load opportunity.');
export const createOpportunity = (payload) =>
  crmReq(api.post('/crm/opportunities/', payload), 'Failed to create opportunity.');
export const updateOpportunity = (docNo, payload) =>
  crmReq(api.put(`/crm/opportunities/${encodeCode(docNo)}/`, payload), 'Failed to update opportunity.');
export const moveOpportunityStage = (docNo, salesStage) =>
  crmReq(api.post(`/crm/opportunities/${encodeCode(docNo)}/stage/`, { sales_stage: salesStage }), 'Failed to update stage.');
export const markOpportunityLost = (docNo, lostReason, lostNotes = '') =>
  crmReq(api.post(`/crm/opportunities/${encodeCode(docNo)}/mark-lost/`, { lost_reason: lostReason, lost_notes: lostNotes }), 'Failed to mark lost.');
export const convertOpportunityToCustomer = (docNo) =>
  crmReq(api.post(`/crm/opportunities/${encodeCode(docNo)}/convert-customer/`), 'Failed to convert to customer.');

// Quotations
export const fetchQuotations = () =>
  crmReq(api.get('/crm/quotations/'), 'Failed to load quotations.');
export const fetchQuotationDetail = (docNo) =>
  crmReq(api.get(`/crm/quotations/${encodeCode(docNo)}/`), 'Failed to load quotation.');
export const createQuotation = (payload) =>
  crmReq(api.post('/crm/quotations/', payload), 'Failed to create quotation.');
export const updateQuotation = (docNo, payload) =>
  crmReq(api.put(`/crm/quotations/${encodeCode(docNo)}/`, payload), 'Failed to update quotation.');
export const amendQuotation = (docNo, payload) =>
  crmReq(api.post(`/crm/quotations/${encodeCode(docNo)}/amend/`, payload), 'Failed to revise quotation.');
export const updateQuotationStatus = (docNo, status) =>
  crmReq(api.post(`/crm/quotations/${encodeCode(docNo)}/status/`, { status }), 'Failed to update status.');
export const convertQuotationToSalesOrder = (docNo) =>
  crmReq(api.post(`/crm/quotations/${encodeCode(docNo)}/convert-sales-order/`), 'Failed to convert to Sales Order.');

// Activities
export const fetchCrmActivities = (params = {}) =>
  crmReq(api.get('/crm/activities/', { params }), 'Failed to load activities.');
export const createCrmActivity = (payload) =>
  crmReq(api.post('/crm/activities/', payload), 'Failed to log activity.');
export const completeCrmActivity = (id, outcome = 'Completed') =>
  crmReq(api.post(`/crm/activities/${id}/complete/`, { outcome }), 'Failed to complete activity.');
export const deleteCrmActivity = (id) =>
  crmReq(api.delete(`/crm/activities/${id}/`), 'Failed to delete activity.');

// Setup
export const fetchCrmStages = () => crmReq(api.get('/crm/stages/'), 'Failed to load stages.');
export const createCrmStage = (payload) => crmReq(api.post('/crm/stages/', payload), 'Failed to add stage.');
export const deleteCrmStage = (id) => crmReq(api.delete(`/crm/stages/${id}/`), 'Failed to delete stage.');

export const fetchCrmSources = () => crmReq(api.get('/crm/sources/'), 'Failed to load sources.');
export const createCrmSource = (payload) => crmReq(api.post('/crm/sources/', payload), 'Failed to add source.');
export const deleteCrmSource = (id) => crmReq(api.delete(`/crm/sources/${id}/`), 'Failed to delete source.');

export const fetchCrmLostReasons = () => crmReq(api.get('/crm/lost-reasons/'), 'Failed to load lost reasons.');
export const createCrmLostReason = (payload) => crmReq(api.post('/crm/lost-reasons/', payload), 'Failed to add lost reason.');
export const deleteCrmLostReason = (id) => crmReq(api.delete(`/crm/lost-reasons/${id}/`), 'Failed to delete lost reason.');

export default CustomerConnector;
