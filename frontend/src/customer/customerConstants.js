export {
  CURRENCIES,
  PRICE_LISTS,
  PAYMENT_TERMS,
  RECEIVABLE_ACCOUNTS,
  formatMoney,
} from '../sales/salesMockData.js';

export const CUSTOMER_TYPES = ['Company', 'Individual'];

export const CUSTOMER_GROUPS = [
  'Commercial',
  'Retail',
  'Wholesale',
  'Government',
  'Individual',
];

export const TERRITORIES = [
  'India',
  'South India',
  'North India',
  'West India',
  'East India',
  'International',
];

export function makeEmptyContactRow(isPrimary = false) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    contactName: '',
    designation: '',
    department: '',
    phone: '',
    mobile: '',
    email: '',
    isPrimary,
    notes: '',
  };
}

export const LEAD_STATUSES = [
  'All',
  'Lead',
  'Open',
  'Replied',
  'Opportunity',
  'Quotation',
  'Converted',
  'Lost',
  'Do Not Contact',
];

export const QUALIFICATION_STATUSES = [
  { value: 'Unqualified', label: 'Unqualified' },
  { value: 'In Process', label: 'In Process' },
  { value: 'Qualified', label: 'Qualified' },
];

export const REQUEST_TYPES = [
  { value: 'Product Enquiry', label: 'Product Enquiry' },
  { value: 'Request for Information', label: 'Request for Information' },
  { value: 'Callback', label: 'Callback' },
];

export const SALUTATIONS = [
  { value: '', label: 'None' },
  { value: 'Mr.', label: 'Mr.' },
  { value: 'Ms.', label: 'Ms.' },
  { value: 'Mrs.', label: 'Mrs.' },
  { value: 'Dr.', label: 'Dr.' },
];

export const OPPORTUNITY_TYPES = [
  { value: 'Sales', label: 'Sales' },
  { value: 'Support', label: 'Support' },
  { value: 'Maintenance', label: 'Maintenance' },
];

export const ACTIVITY_TYPES = [
  { value: 'Call', label: 'Call' },
  { value: 'Meeting', label: 'Meeting' },
  { value: 'Email', label: 'Email' },
  { value: 'Task', label: 'Task' },
  { value: 'Note', label: 'Note' },
];

export const PRIORITIES = [
  { value: 'Low', label: 'Low' },
  { value: 'Medium', label: 'Medium' },
  { value: 'High', label: 'High' },
];

export const CRM_STATUS_STYLES = {
  Lead: { bg: '#eef2ff', fg: '#4338ca', border: '#c7d2fe' },
  Open: { bg: '#eff6ff', fg: '#1d4ed8', border: '#bfdbfe' },
  Replied: { bg: '#f0fdfa', fg: '#0f766e', border: '#99f6e4' },
  Opportunity: { bg: '#fef3c7', fg: '#b45309', border: '#fde68a' },
  Quotation: { bg: '#f5f3ff', fg: '#6d28d9', border: '#ddd6fe' },
  Sent: { bg: '#eff6ff', fg: '#1d4ed8', border: '#bfdbfe' },
  Accepted: { bg: '#ecfdf5', fg: '#047857', border: '#a7f3d0' },
  Ordered: { bg: '#ecfdf5', fg: '#047857', border: '#a7f3d0' },
  Converted: { bg: '#ecfdf5', fg: '#047857', border: '#a7f3d0' },
  Lost: { bg: '#fef2f2', fg: '#b91c1c', border: '#fecaca' },
  Cancelled: { bg: '#fef2f2', fg: '#b91c1c', border: '#fecaca' },
  Draft: { bg: '#f1f5f9', fg: '#475569', border: '#cbd5e1' },
  Completed: { bg: '#ecfdf5', fg: '#047857', border: '#a7f3d0' },
  'Do Not Contact': { bg: '#f1f5f9', fg: '#64748b', border: '#cbd5e1' },
};

export function crmTodayIso() {
  return new Date().toISOString().slice(0, 10);
}
