export {
  CURRENCIES,
  PAYMENT_TERMS,
  formatMoney,
} from '../sales/salesMockData.js';

export {
  BUYING_PRICE_LISTS,
  PAYABLE_ACCOUNTS,
} from '../purchase/purchaseMockData.js';

export const SUPPLIER_TYPES = ['Company', 'Individual'];

export const SUPPLIER_GROUPS = [
  'Raw Material',
  'Distributor',
  'Local',
  'Services',
  'Transporter',
  'Hardware',
];

export const COUNTRIES = [
  'India',
  'UAE',
  'United States',
  'United Kingdom',
  'Singapore',
  'Germany',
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
