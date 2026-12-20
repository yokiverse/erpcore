// UI-only mock datasets & calculation helpers for the Sales module.
// Replace these with live API responses when wiring the backend.

export const CUSTOMERS = [
  {
    value: 'CUST-001',
    label: 'Aarav Industrial Supplies',
    subtitle: 'GSTIN: 33AABCA1234F1Z5 · Chennai',
    currency: 'INR',
    contactPerson: 'Karthik Rajan',
    billingAddress: '42 Industrial Estate, Guindy, Chennai, TN 600032',
    shippingAddress: 'Unit 4, Warehouse Hub, Sriperumbudur, TN 602105',
    paymentTerms: 'Net 30',
  },
  {
    value: 'CUST-002',
    label: 'BluePeak Retail Pvt Ltd',
    subtitle: 'GSTIN: 29BBBCB5678G1Z9 · Bengaluru',
    currency: 'INR',
    contactPerson: 'Meera Nair',
    billingAddress: '18 MG Road, Indiranagar, Bengaluru, KA 560038',
    shippingAddress: '18 MG Road, Indiranagar, Bengaluru, KA 560038',
    paymentTerms: 'Net 15',
  },
  {
    value: 'CUST-003',
    label: 'Crescent Global Traders',
    subtitle: 'Export Customer · Dubai',
    currency: 'USD',
    contactPerson: 'Omar Hassan',
    billingAddress: 'Office 504, Business Bay Tower, Dubai, UAE',
    shippingAddress: 'Jebel Ali Free Zone Gate 3, Dubai, UAE',
    paymentTerms: 'Net 45',
  },
  {
    value: 'CUST-004',
    label: 'Evergreen Medical Systems',
    subtitle: 'GSTIN: 27CCCEE9012H1Z1 · Mumbai',
    currency: 'INR',
    contactPerson: 'Priya Kulkarni',
    billingAddress: '105 Andheri East, Mumbai, MH 400069',
    shippingAddress: 'Bhiwandi Logistics Park, Thane, MH 421302',
    paymentTerms: 'Due on Receipt',
  },
];

export const ITEMS = [
  {
    value: 'ITEM-101',
    label: 'ITEM-101 · Steel Storage Rack',
    itemName: 'Steel Storage Rack',
    subtitle: 'Nos · ₹4,500.00 · GST 18%',
    description: 'Heavy-duty 5-tier powder-coated steel rack',
    uom: 'Nos',
    rate: 4500,
    taxRate: 18,
    warehouse: 'WH-MAIN',
    incomeAccount: '4010',
  },
  {
    value: 'ITEM-102',
    label: 'ITEM-102 · Hydraulic Pallet Jack',
    itemName: 'Hydraulic Pallet Jack',
    subtitle: 'Nos · ₹18,200.00 · GST 18%',
    description: '2.5 Ton manual hydraulic pallet truck',
    uom: 'Nos',
    rate: 18200,
    taxRate: 18,
    warehouse: 'WH-MAIN',
    incomeAccount: '4010',
  },
  {
    value: 'ITEM-103',
    label: 'ITEM-103 · Packing Tape Roll (48mm)',
    itemName: 'Packing Tape Roll (48mm)',
    subtitle: 'Box · ₹950.00 · GST 12%',
    description: 'BOPP brown adhesive tape, 36 rolls/box',
    uom: 'Box',
    rate: 950,
    taxRate: 12,
    warehouse: 'WH-PACK',
    incomeAccount: '4010',
  },
  {
    value: 'ITEM-104',
    label: 'ITEM-104 · Barcode Label Printer',
    itemName: 'Barcode Label Printer',
    subtitle: 'Nos · ₹12,500.00 · GST 18%',
    description: 'Thermal desktop barcode printer (USB/LAN)',
    uom: 'Nos',
    rate: 12500,
    taxRate: 18,
    warehouse: 'WH-MAIN',
    incomeAccount: '4010',
  },
  {
    value: 'ITEM-105',
    label: 'ITEM-105 · Annual Maintenance Service',
    itemName: 'Annual Maintenance Service',
    subtitle: 'Nos · ₹6,000.00 · GST 18%',
    description: 'Preventive maintenance & priority support',
    uom: 'Nos',
    rate: 6000,
    taxRate: 18,
    warehouse: 'WH-MAIN',
    incomeAccount: '4020',
  },
];

export const WAREHOUSES = [
  { value: 'WH-MAIN', label: 'Main Warehouse - Chennai', subtitle: 'Primary Stock' },
  { value: 'WH-PACK', label: 'Packaging Store', subtitle: 'Consumables' },
  { value: 'WH-TRANSIT', label: 'Dispatch / Transit Bay', subtitle: 'Outbound' },
  { value: 'WH-RETURN', label: 'Returns Inspection Store', subtitle: 'Quarantine' },
];

export const CURRENCIES = [
  { value: 'INR', label: 'INR (₹)', subtitle: 'Indian Rupee', symbol: '₹' },
  { value: 'USD', label: 'USD ($)', subtitle: 'US Dollar', symbol: '$' },
  { value: 'EUR', label: 'EUR (€)', subtitle: 'Euro', symbol: '€' },
  { value: 'GBP', label: 'GBP (£)', subtitle: 'British Pound', symbol: '£' },
];

export const ORDER_TYPES = ['Sales', 'Maintenance', 'Shopping Cart'];
export const PRICE_LISTS = ['Standard Selling', 'Wholesale Rate', 'Export Selling'];
export const PAYMENT_TERMS = ['Due on Receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'];
export const MODES_OF_PAYMENT = ['Bank Transfer', 'Cash', 'UPI', 'Card', 'Cheque'];
export const UOM_OPTIONS = ['Nos', 'Box', 'Kg', 'Set', 'Meter', 'Litre'];
export const TAX_RATE_OPTIONS = [
  { value: 0, label: '0%' },
  { value: 5, label: '5%' },
  { value: 12, label: '12%' },
  { value: 18, label: '18%' },
  { value: 28, label: '28%' },
];
export const RETURN_REASONS = [
  'Damaged Goods',
  'Wrong Item Sent',
  'Excess Quantity',
  'Quality Issue',
  'Order Cancelled',
  'Other',
];

export const RECEIVABLE_ACCOUNTS = [
  { value: '1200', label: '1200 - Accounts Receivable', subtitle: 'Current Asset' },
  { value: '1210', label: '1210 - Export Receivables', subtitle: 'Current Asset' },
];

export const DEPOSIT_ACCOUNTS = [
  { value: '1010', label: '1010 - Cash on Hand', subtitle: 'Cash Account' },
  { value: '1020', label: '1020 - Primary Bank Account', subtitle: 'Bank Account' },
  { value: '1030', label: '1030 - HDFC Current Account', subtitle: 'Bank Account' },
];

export const INCOME_ACCOUNTS = [
  { value: '4010', label: '4010 - Sales Revenue (Domestic)', subtitle: 'Income' },
  { value: '4020', label: '4020 - Service & Support Income', subtitle: 'Income' },
  { value: '4030', label: '4030 - Export Sales Revenue', subtitle: 'Income' },
];

// Mock open Sales Orders (for Delivery / Invoice reference dropdowns)
export const MOCK_OPEN_ORDERS = [
  {
    value: 'SAL-ORD-2026-0001',
    label: 'SAL-ORD-2026-0001',
    subtitle: '₹39,176.00 · 4 items pending',
    customer: 'CUST-001',
    currency: 'INR',
    warehouse: 'WH-MAIN',
    items: [
      { itemCode: 'ITEM-101', description: 'Heavy-duty 5-tier powder-coated steel rack', orderedQty: 4, pendingQty: 4, qty: 4, uom: 'Nos', rate: 4500, discountPct: 0, taxRate: 18, warehouse: 'WH-MAIN' },
      { itemCode: 'ITEM-102', description: '2.5 Ton manual hydraulic pallet truck', orderedQty: 1, pendingQty: 1, qty: 1, uom: 'Nos', rate: 18200, discountPct: 0, taxRate: 18, warehouse: 'WH-MAIN' },
    ],
  },
  {
    value: 'SAL-ORD-2026-0002',
    label: 'SAL-ORD-2026-0002',
    subtitle: '₹14,750.00 · 1 item pending',
    customer: 'CUST-002',
    currency: 'INR',
    warehouse: 'WH-MAIN',
    items: [
      { itemCode: 'ITEM-104', description: 'Thermal desktop barcode printer (USB/LAN)', orderedQty: 1, pendingQty: 1, qty: 1, uom: 'Nos', rate: 12500, discountPct: 0, taxRate: 18, warehouse: 'WH-MAIN' },
    ],
  },
  {
    value: 'SAL-ORD-2026-0003',
    label: 'SAL-ORD-2026-0003',
    subtitle: '$5,310.00 · 2 items pending',
    customer: 'CUST-003',
    currency: 'USD',
    warehouse: 'WH-MAIN',
    items: [
      { itemCode: 'ITEM-101', description: 'Heavy-duty 5-tier powder-coated steel rack', orderedQty: 10, pendingQty: 10, qty: 10, uom: 'Nos', rate: 450, discountPct: 0, taxRate: 18, warehouse: 'WH-MAIN' },
    ],
  },
];

// Mock open Sales Invoices (for Payment Allocation & Sales Return reference)
export const MOCK_OPEN_INVOICES = [
  {
    value: 'ACC-SINV-2026-0011',
    label: 'ACC-SINV-2026-0011',
    subtitle: 'Due 2027-01-15 · Outstanding ₹39,176.00',
    customer: 'CUST-001',
    currency: 'INR',
    dueDate: '2027-01-15',
    totalAmount: 39176,
    outstandingAmount: 39176,
    items: [
      { itemCode: 'ITEM-101', description: 'Heavy-duty 5-tier powder-coated steel rack', originalQty: 4, returnedQty: 0, qty: 1, uom: 'Nos', rate: 4500, discountPct: 0, taxRate: 18 },
      { itemCode: 'ITEM-102', description: '2.5 Ton manual hydraulic pallet truck', originalQty: 1, returnedQty: 0, qty: 0, uom: 'Nos', rate: 18200, discountPct: 0, taxRate: 18 },
    ],
  },
  {
    value: 'ACC-SINV-2026-0012',
    label: 'ACC-SINV-2026-0012',
    subtitle: 'Due 2027-01-20 · Outstanding ₹14,750.00',
    customer: 'CUST-001',
    currency: 'INR',
    dueDate: '2027-01-20',
    totalAmount: 24750,
    outstandingAmount: 14750,
    items: [
      { itemCode: 'ITEM-104', description: 'Thermal desktop barcode printer (USB/LAN)', originalQty: 1, returnedQty: 0, qty: 1, uom: 'Nos', rate: 12500, discountPct: 0, taxRate: 18 },
    ],
  },
  {
    value: 'ACC-SINV-2026-0013',
    label: 'ACC-SINV-2026-0013',
    subtitle: 'Due 2027-01-05 · Outstanding ₹5,320.00',
    customer: 'CUST-002',
    currency: 'INR',
    dueDate: '2027-01-05',
    totalAmount: 5320,
    outstandingAmount: 5320,
    items: [
      { itemCode: 'ITEM-103', description: 'BOPP brown adhesive tape, 36 rolls/box', originalQty: 5, returnedQty: 0, qty: 1, uom: 'Box', rate: 950, discountPct: 0, taxRate: 12 },
    ],
  },
  {
    value: 'ACC-SINV-2026-0014',
    label: 'ACC-SINV-2026-0014',
    subtitle: 'Due 2027-02-01 · Outstanding $5,310.00',
    customer: 'CUST-003',
    currency: 'USD',
    dueDate: '2027-02-01',
    totalAmount: 5310,
    outstandingAmount: 5310,
    items: [
      { itemCode: 'ITEM-101', description: 'Heavy-duty 5-tier powder-coated steel rack', originalQty: 10, returnedQty: 0, qty: 1, uom: 'Nos', rate: 450, discountPct: 0, taxRate: 18 },
    ],
  },
];

// Helpers
export function getTodayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function getNowTimeHHMM() {
  return new Date().toTimeString().slice(0, 5);
}

export function addDaysISO(dateISO, days) {
  const d = dateISO ? new Date(dateISO) : new Date();
  if (Number.isNaN(d.getTime())) return getTodayISO();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function getDueDateFromTerms(postingDate, terms) {
  const map = {
    'Due on Receipt': 0,
    'Net 15': 15,
    'Net 30': 30,
    'Net 45': 45,
    'Net 60': 60,
  };
  return addDaysISO(postingDate, map[terms] ?? 30);
}

export function getCurrencySymbol(currencyCode) {
  return CURRENCIES.find((c) => c.value === currencyCode)?.symbol || '₹';
}

export function formatMoney(amount, currencyCode = 'INR') {
  const num = Number(amount) || 0;
  const symbol = getCurrencySymbol(currencyCode);
  const abs = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${num < 0 ? '-' : ''}${symbol}${abs}`;
}

export function makeEmptyItemRow(defaultWarehouse = 'WH-MAIN', defaultDeliveryDate = '') {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemCode: '',
    description: '',
    deliveryDate: defaultDeliveryDate,
    qty: 1,
    uom: 'Nos',
    rate: 0,
    discountPct: 0,
    taxRate: 18,
    warehouse: defaultWarehouse,
    incomeAccount: '4010',
  };
}

export function computeLineAmounts(row, taxInclusive = false) {
  const qty = Number(row.qty) || 0;
  const rate = Number(row.rate) || 0;
  const discPct = Number(row.discountPct) || 0;
  const taxRate = Number(row.taxRate) || 0;

  const gross = qty * rate;
  const lineDiscount = (gross * discPct) / 100;
  const afterDisc = gross - lineDiscount;

  if (taxInclusive && taxRate > 0) {
    const net = afterDisc / (1 + taxRate / 100);
    const tax = afterDisc - net;
    return { net, tax, total: afterDisc, lineDiscount };
  }

  const tax = (afterDisc * taxRate) / 100;
  return { net: afterDisc, tax, total: afterDisc + tax, lineDiscount };
}

export function computeDocumentTotals(
  rows,
  {
    additionalDiscountPct = 0,
    additionalDiscountAmt = 0,
    applyDiscountOn = 'Grand Total',
    taxInclusive = false,
  } = {}
) {
  let totalQty = 0;
  let netSubtotal = 0;
  let taxTotal = 0;

  for (const row of rows) {
    totalQty += Number(row.qty) || 0;
    const line = computeLineAmounts(row, taxInclusive);
    netSubtotal += line.net;
    taxTotal += line.tax;
  }

  const preRoundTotal = netSubtotal + taxTotal;
  const discBase = applyDiscountOn === 'Net Total' ? netSubtotal : preRoundTotal;
  const pctDisc = (discBase * (Number(additionalDiscountPct) || 0)) / 100;
  const totalAddlDisc = Number(additionalDiscountAmt) > 0 ? Number(additionalDiscountAmt) : pctDisc;

  const afterAddlDisc = Math.max(0, preRoundTotal - totalAddlDisc);
  const roundedTotal = Math.round(afterAddlDisc);
  const roundingAdjustment = roundedTotal - afterAddlDisc;

  return {
    totalQty,
    netSubtotal,
    taxTotal,
    additionalDiscount: totalAddlDisc,
    rawGrandTotal: afterAddlDisc,
    roundingAdjustment,
    grandTotal: roundedTotal,
  };
}
