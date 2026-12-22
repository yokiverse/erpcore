export const REPORT_CATEGORIES = [
  {
    id: 'Accounts & Banking',
    label: 'Accounts & Banking',
    reports: [
      { id: 'trial_balance', title: 'Trial Balance', desc: 'Opening, period debit/credit, closing balance check', filters: ['from_date', 'to_date'] },
      { id: 'profit_and_loss', title: 'Profit & Loss', desc: 'Income vs expenses and net profit for period', filters: ['from_date', 'to_date'] },
      { id: 'balance_sheet', title: 'Balance Sheet', desc: 'Assets, liabilities, and equity snapshot', filters: ['as_of_date'] },
      { id: 'general_ledger', title: 'General Ledger Statement', desc: 'Running balance ledger across any account or module', filters: ['from_date', 'to_date', 'module', 'account_code'] },
      { id: 'day_book', title: 'Day Book', desc: 'Chronological register of posted vouchers', filters: ['from_date', 'to_date', 'module'] },
      { id: 'cash_bank_book', title: 'Cash & Bank Book', desc: 'Deposits, credits, and running bank balance', filters: ['from_date', 'to_date', 'bank_account_code'] },
      { id: 'bank_reconciliation', title: 'Bank Reconciliation', desc: 'Book balance vs reconciled balance & pending items', filters: ['bank_account_code'] },
      { id: 'gst_tax_summary', title: 'GST / Tax Summary', desc: 'Output tax vs input tax credit net position', filters: ['from_date', 'to_date'] },
    ],
  },
  {
    id: 'Sales',
    label: 'Sales & Receivables',
    reports: [
      { id: 'sales_register', title: 'Sales Register', desc: 'All sales invoices with tax & outstanding totals', filters: ['from_date', 'to_date', 'customer_code', 'status'] },
      { id: 'sales_by_customer', title: 'Sales by Customer', desc: 'Gross sales, returns, net revenue per customer', filters: ['from_date', 'to_date'] },
      { id: 'sales_by_item', title: 'Sales by Item', desc: 'Quantities sold, average rate, revenue by item', filters: ['from_date', 'to_date', 'item_group'] },
      { id: 'ar_aging', title: 'AR Aging (Receivables)', desc: 'Overdue customer balances in 30/60/90+ day buckets', filters: ['as_of_date', 'customer_code'] },
      { id: 'customer_statement', title: 'Customer Statement', desc: 'Running receivable ledger per customer', filters: ['from_date', 'to_date', 'customer_code'] },
      { id: 'sales_order_fulfillment', title: 'Order Fulfillment Tracker', desc: 'Ordered vs delivered vs pending quantities', filters: ['from_date', 'to_date', 'customer_code'] },
    ],
  },
  {
    id: 'Purchase',
    label: 'Purchase & Payables',
    reports: [
      { id: 'purchase_register', title: 'Purchase Register', desc: 'All supplier bills with input tax & payables', filters: ['from_date', 'to_date', 'supplier_code', 'status'] },
      { id: 'purchase_by_supplier', title: 'Purchase by Supplier', desc: 'Gross spend, returns, net purchase per supplier', filters: ['from_date', 'to_date'] },
      { id: 'purchase_by_item', title: 'Purchase by Item', desc: 'Quantities purchased and spend by item', filters: ['from_date', 'to_date', 'item_group'] },
      { id: 'ap_aging', title: 'AP Aging (Payables)', desc: 'Overdue supplier bills in 30/60/90+ day buckets', filters: ['as_of_date', 'supplier_code'] },
      { id: 'po_pending', title: 'PO Pending Receipt', desc: 'Ordered vs received vs pending supplier quantities', filters: ['from_date', 'to_date', 'supplier_code'] },
    ],
  },
  {
    id: 'Inventory',
    label: 'Inventory & Stock',
    reports: [
      { id: 'stock_balance', title: 'Stock Balance & Valuation', desc: 'Live stock on hand and moving-average value', filters: ['warehouse', 'item_group'] },
      { id: 'stock_ledger', title: 'Stock Ledger', desc: 'Immutable movement audit trail with qty after', filters: ['from_date', 'to_date', 'item_code', 'warehouse'] },
      { id: 'low_stock', title: 'Low Stock / Reorder Alert', desc: 'Items at or below reorder level with shortfall', filters: ['item_group'] },
      { id: 'stock_adj_disposal', title: 'Adjustment & Disposal', desc: 'Net qty and value impact of stock write-offs', filters: ['from_date', 'to_date'] },
      { id: 'stock_movement_summary', title: 'Stock Movement Summary', desc: 'Total In, Total Out, and net value per item', filters: ['from_date', 'to_date', 'warehouse'] },
    ],
  },
  {
    id: 'Manufacturing',
    label: 'Manufacturing',
    reports: [
      { id: 'work_order_progress', title: 'Work Order Progress', desc: 'Planned vs produced quantities and completion %', filters: ['status'] },
      { id: 'material_variance', title: 'Material Variance', desc: 'Required vs issued vs consumed raw materials', filters: ['from_date', 'to_date'] },
      { id: 'production_costing', title: 'Production Yield & Costing', desc: 'Material + overhead cost and unit cost per batch', filters: ['from_date', 'to_date'] },
    ],
  },
  {
    id: 'HRM',
    label: 'HRM & Payroll',
    reports: [
      { id: 'employee_directory', title: 'Employee Directory', desc: 'Active staff roster by department and designation', filters: ['department', 'status'] },
      { id: 'monthly_attendance', title: 'Monthly Attendance Summary', desc: 'Present, absent, half day, leave, and hours', filters: ['month', 'year', 'department'] },
      { id: 'payroll_register', title: 'Payroll Register', desc: 'Gross earnings, deductions, net pay per employee', filters: ['month', 'year', 'department'] },
    ],
  },
  {
    id: 'CRM',
    label: 'CRM & Pipeline',
    reports: [
      { id: 'lead_conversion', title: 'Lead Source & Conversion', desc: 'Lead volume, qualification, and conversion %', filters: ['from_date', 'to_date'] },
      { id: 'pipeline_forecast', title: 'Pipeline & Forecast', desc: 'Open deals and probability-weighted forecast', filters: ['owner'] },
      { id: 'quotation_lost_reasons', title: 'Quotation & Lost Reasons', desc: 'Quote conversion status and lost deal reasons', filters: ['from_date', 'to_date'] },
    ],
  },
];

export const ALL_REPORTS = REPORT_CATEGORIES.flatMap((c) =>
  c.reports.map((r) => ({ ...r, category: c.id }))
);

export const REPORT_MONTHS = [
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export const REPORT_MODULES = [
  'All',
  'Sales',
  'Purchase',
  'Inventory',
  'Manufacturing',
  'HRM',
  'Journal',
  'Banking',
].map((m) => ({ value: m, label: m }));

export function fmtReportCell(val, type) {
  if (val === null || val === undefined || val === '') return '—';
  if (type === 'currency') {
    const n = Number(val);
    if (Number.isNaN(n)) return String(val);
    return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (type === 'number') {
    const n = Number(val);
    if (Number.isNaN(n)) return String(val);
    return n.toLocaleString('en-IN', { maximumFractionDigits: 4 });
  }
  return String(val);
}
