// UI-only mock datasets for the Purchase module.
// Reuses pure math & date helpers from salesMockData.js (no duplicated math).

export {
  ITEMS,
  WAREHOUSES,
  CURRENCIES,
  PAYMENT_TERMS,
  MODES_OF_PAYMENT,
  UOM_OPTIONS,
  TAX_RATE_OPTIONS,
  RETURN_REASONS,
  DEPOSIT_ACCOUNTS,
  getTodayISO,
  getNowTimeHHMM,
  addDaysISO,
  getDueDateFromTerms,
  getCurrencySymbol,
  formatMoney,
  makeEmptyItemRow,
  computeLineAmounts,
  computeDocumentTotals,
} from '../sales/salesMockData.js';

export const SUPPLIERS = [
  {
    value: 'SUPP-001',
    label: 'Bharat Steel Works Pvt Ltd',
    subtitle: 'GSTIN: 33AAABT1122K1Z4 · Chennai',
    currency: 'INR',
    contactPerson: 'Suresh Menon',
    billingAddress: '88 SIPCOT Industrial Park, Irungattukottai, TN 602117',
    shippingAddress: 'Unit 2, Loading Bay B, Chennai, TN 600032',
    paymentTerms: 'Net 30',
  },
  {
    value: 'SUPP-002',
    label: 'Apex Packaging Solutions',
    subtitle: 'GSTIN: 29BBBAX3344M1Z7 · Bengaluru',
    currency: 'INR',
    contactPerson: 'Anitha Rao',
    billingAddress: '14 Peenya Industrial Area, Bengaluru, KA 560058',
    shippingAddress: '14 Peenya Industrial Area, Bengaluru, KA 560058',
    paymentTerms: 'Net 15',
  },
  {
    value: 'SUPP-003',
    label: 'Orion Industrial Imports',
    subtitle: 'Import Vendor · Singapore',
    currency: 'USD',
    contactPerson: 'Daniel Tan',
    billingAddress: '21 Jurong East Street 13, Singapore 609646',
    shippingAddress: 'Chennai Port Container Terminal, TN 600001',
    paymentTerms: 'Net 45',
  },
  {
    value: 'SUPP-004',
    label: 'Prime Tech Hardware Ltd',
    subtitle: 'GSTIN: 27CCCPP7788N1Z2 · Mumbai',
    currency: 'INR',
    contactPerson: 'Rohan Desai',
    billingAddress: '310 Lower Parel, Mumbai, MH 400013',
    shippingAddress: 'Thane Central Warehouse, MH 400604',
    paymentTerms: 'Due on Receipt',
  },
];

export const PURCHASE_ORDER_TYPES = ['Purchase', 'Subcontracting', 'Asset'];
export const BUYING_PRICE_LISTS = ['Standard Buying', 'Bulk Contract Rate', 'Import Buying'];

export const PAYABLE_ACCOUNTS = [
  { value: '2010', label: '2010 - Accounts Payable', subtitle: 'Current Liability' },
  { value: '2020', label: '2020 - Import Payables', subtitle: 'Current Liability' },
];

export const EXPENSE_ACCOUNTS = [
  { value: '5010', label: '5010 - Cost of Goods Sold / Purchases', subtitle: 'Direct Expense' },
  { value: '5020', label: '5020 - Raw Material Consumption', subtitle: 'Direct Expense' },
  { value: '5030', label: '5030 - Freight & Inward Charges', subtitle: 'Expense' },
];

export const MOCK_OPEN_PURCHASE_ORDERS = [];
export const MOCK_OPEN_PURCHASE_INVOICES = [];
