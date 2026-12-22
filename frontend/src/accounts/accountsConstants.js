export const MODULE_FILTERS = [
  'All',
  'Sales',
  'Purchase',
  'Inventory',
  'Manufacturing',
  'HRM',
  'Journal',
  'Banking',
];

export const ROOT_TYPES = [
  { value: 'Asset', label: 'Asset' },
  { value: 'Liability', label: 'Liability' },
  { value: 'Equity', label: 'Equity' },
  { value: 'Income', label: 'Income' },
  { value: 'Expense', label: 'Expense' },
];

export const ACCOUNT_TYPES = [
  { value: '', label: 'General' },
  { value: 'Cash', label: 'Cash' },
  { value: 'Bank', label: 'Bank' },
  { value: 'Receivable', label: 'Receivable' },
  { value: 'Payable', label: 'Payable' },
  { value: 'Stock', label: 'Stock' },
  { value: 'Tax', label: 'Tax' },
  { value: 'Clearing', label: 'Clearing' },
  { value: 'Fixed Asset', label: 'Fixed Asset' },
  { value: 'Equity', label: 'Equity' },
  { value: 'Income Account', label: 'Income Account' },
  { value: 'Cost of Goods Sold', label: 'Cost of Goods Sold' },
  { value: 'Direct Expense', label: 'Direct Expense' },
  { value: 'Expense Account', label: 'Expense Account' },
  { value: 'Round Off', label: 'Round Off' },
];

export const JOURNAL_ENTRY_TYPES = [
  { value: 'Journal Entry', label: 'Journal Entry' },
  { value: 'Opening Entry', label: 'Opening Entry' },
  { value: 'Contra Entry', label: 'Contra Entry' },
  { value: 'Adjustment Entry', label: 'Adjustment Entry' },
  { value: 'Depreciation Entry', label: 'Depreciation Entry' },
];

export const PARTY_TYPES = [
  { value: '', label: 'None' },
  { value: 'Customer', label: 'Customer' },
  { value: 'Supplier', label: 'Supplier' },
  { value: 'Employee', label: 'Employee' },
];

export const BANK_PAYMENT_MODES = [
  { value: 'Bank Transfer', label: 'Bank Transfer (NEFT / RTGS / IMPS)' },
  { value: 'UPI', label: 'UPI' },
  { value: 'Cheque', label: 'Cheque' },
  { value: 'Card', label: 'Credit / Debit Card' },
  { value: 'Cash', label: 'Cash' },
];

export const DEPOSIT_SUB_TYPES = [
  { value: 'Direct', label: 'Direct Deposit / Receipt' },
  { value: 'Interest', label: 'Interest Income' },
  { value: 'Transfer', label: 'Bank Transfer In' },
  { value: 'Customer Payment', label: 'Customer Receipt' },
];

export const CREDIT_SUB_TYPES = [
  { value: 'Direct', label: 'Direct Payment / Withdrawal' },
  { value: 'Bank Charge', label: 'Bank Charge / Fee' },
  { value: 'Transfer', label: 'Bank Transfer Out' },
  { value: 'Supplier Payment', label: 'Supplier Payment' },
];

export const SETUP_GROUPS = [
  {
    title: 'Sales & Receivables',
    fields: [
      { key: 'default_receivable_account', label: 'Default Accounts Receivable' },
      { key: 'default_sales_account', label: 'Default Sales Income' },
      { key: 'default_sales_return_account', label: 'Sales Returns Account' },
      { key: 'default_sales_discount_account', label: 'Sales Discounts Given' },
      { key: 'default_output_tax_account', label: 'Output Tax Payable (GST/VAT)' },
    ],
  },
  {
    title: 'Purchase & Payables',
    fields: [
      { key: 'default_payable_account', label: 'Default Accounts Payable' },
      { key: 'default_cogs_account', label: 'Cost of Goods Sold / Purchases' },
      { key: 'default_purchase_return_account', label: 'Purchase Returns Account' },
      { key: 'default_purchase_discount_account', label: 'Purchase Discounts Received' },
      { key: 'default_input_tax_account', label: 'Input Tax Receivable (GST/VAT)' },
      { key: 'default_srnb_account', label: 'Stock Received Not Billed (Clearing)' },
      { key: 'default_price_variance_account', label: 'Price Variance Account' },
    ],
  },
  {
    title: 'Inventory & Manufacturing',
    fields: [
      { key: 'default_inventory_account', label: 'Stock In Hand (Inventory Asset)' },
      { key: 'default_wip_account', label: 'Work In Progress (WIP)' },
      { key: 'default_stock_adjustment_account', label: 'Stock Adjustment Account' },
      { key: 'default_stock_write_off_account', label: 'Stock Write-Off / Disposal' },
      { key: 'default_mfg_overhead_account', label: 'Manufacturing Applied Overhead' },
    ],
  },
  {
    title: 'Banking, Rounding & Payroll',
    fields: [
      { key: 'default_bank_account', label: 'Default Bank Account' },
      { key: 'default_cash_account', label: 'Default Cash Account' },
      { key: 'default_bank_charge_account', label: 'Bank Charges & Fees' },
      { key: 'default_write_off_account', label: 'Write-Off / Bad Debt' },
      { key: 'default_round_off_account', label: 'Round Off Account' },
      { key: 'default_opening_balance_account', label: 'Temporary Opening Balance' },
      { key: 'default_salary_expense_account', label: 'Salaries & Wages Expense' },
      { key: 'default_salary_payable_account', label: 'Salaries Payable' },
      { key: 'default_payroll_deduction_account', label: 'Payroll Deductions Payable' },
    ],
  },
];

export const MONTHS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export const STATUS_COLORS = {
  Draft: { bg: '#f1f5f9', fg: '#475569', border: '#cbd5e1' },
  Submitted: { bg: '#ecfdf5', fg: '#047857', border: '#a7f3d0' },
  Cancelled: { bg: '#fef2f2', fg: '#b91c1c', border: '#fecaca' },
  Open: { bg: '#ecfdf5', fg: '#047857', border: '#a7f3d0' },
  Closed: { bg: '#fef3c7', fg: '#b45309', border: '#fde68a' },
};

export function fmtMoney(val, currency = 'INR') {
  const num = Number(val || 0);
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₹';
  return `${symbol}${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function firstDayOfMonthIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
