// Shared reference options and helpers for the Inventory & Stock Moves module.

export {
  WAREHOUSES,
  UOM_OPTIONS,
  TAX_RATE_OPTIONS,
  getTodayISO,
  getNowTimeHHMM,
  formatMoney,
} from '../sales/salesMockData.js';

export const ITEM_GROUPS = [
  'Products',
  'Raw Material',
  'Manufactured',
  'Consumables',
  'Finished Goods',
  'Sub Assemblies',
  'Services',
];

export const VALUATION_METHODS = ['Moving Average', 'FIFO'];

export const ADJUSTMENT_TYPES = [
  'Stock Count',
  'Opening Stock',
  'Audit Correction',
  'Damage Reconciliation',
  'Shrinkage / Gain',
];

export const DISPOSAL_REASONS = [
  'Damaged',
  'Expired',
  'Obsolete / Scrap',
  'Quality Rejection',
  'Lost / Pilferage',
  'Sample / Internal Use',
];

export const STOCK_ADJUSTMENT_ACCOUNTS = [
  { value: '5040', label: '5040 - Stock Adjustment', subtitle: 'Expense / Gain' },
  { value: '5045', label: '5045 - Inventory Variance', subtitle: 'Expense' },
  { value: '3090', label: '3090 - Temporary Opening', subtitle: 'Equity / Opening' },
];

export const WRITE_OFF_ACCOUNTS = [
  { value: '5050', label: '5050 - Stock Write-Off / Disposal', subtitle: 'Expense' },
  { value: '5055', label: '5055 - Scrap & Spoilage Loss', subtitle: 'Expense' },
];

export const INCOME_ACCOUNTS = [
  { value: '4010', label: '4010 - Sales Revenue (Domestic)', subtitle: 'Income' },
  { value: '4020', label: '4020 - Service & Support Income', subtitle: 'Income' },
  { value: '4030', label: '4030 - Export Sales Revenue', subtitle: 'Income' },
];

export const EXPENSE_ACCOUNTS = [
  { value: '5010', label: '5010 - Purchases / COGS', subtitle: 'Expense' },
  { value: '5020', label: '5020 - Raw Material Consumption', subtitle: 'Expense' },
  { value: '5030', label: '5030 - Operating Supplies', subtitle: 'Expense' },
];

export const VOUCHER_TYPE_OPTIONS = [
  { value: 'Opening Stock', label: 'Opening Stock' },
  { value: 'Inventory Adjustment', label: 'Inventory Adjustment' },
  { value: 'Inventory Disposal', label: 'Inventory Disposal' },
  { value: 'Inventory Transfer', label: 'Inventory Transfer' },
  { value: 'Sales Delivery', label: 'Sales Delivery' },
  { value: 'Sales Invoice', label: 'Sales Invoice' },
  { value: 'Sales Return', label: 'Sales Return' },
  { value: 'Purchase Receipt', label: 'Purchase Receipt' },
  { value: 'Purchase Invoice', label: 'Purchase Invoice' },
  { value: 'Purchase Return', label: 'Purchase Return' },
  { value: 'WO Material Issue', label: 'WO Material Issue' },
  { value: 'WO Manufacture', label: 'WO Manufacture' },
];

export function makeEmptyAdjustmentRow(defaultWarehouse = 'WH-MAIN') {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemCode: '',
    description: '',
    warehouse: defaultWarehouse,
    currentQty: 0,
    newQty: 0,
    uom: 'Nos',
    unitRate: 0,
  };
}

export function makeEmptyDisposalRow(defaultWarehouse = 'WH-MAIN') {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemCode: '',
    description: '',
    warehouse: defaultWarehouse,
    availableQty: 0,
    disposeQty: 1,
    uom: 'Nos',
    unitRate: 0,
  };
}

export function makeEmptyTransferRow(sourceWarehouse = 'WH-MAIN', targetWarehouse = 'WH-PACK') {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemCode: '',
    description: '',
    sourceWarehouse,
    targetWarehouse,
    availableQty: 0,
    transferQty: 1,
    uom: 'Nos',
    unitRate: 0,
  };
}
