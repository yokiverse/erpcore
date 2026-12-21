// UI-only mock datasets for the Purchase module.
// Reuses pure math & date helpers from salesMockData.js (no duplicated math).

export {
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
