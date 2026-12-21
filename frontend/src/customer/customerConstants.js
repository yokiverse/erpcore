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
