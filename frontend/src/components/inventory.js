import api from './apiClient.js';

function encodeDocNo(docNo) {
  return String(docNo || '')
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

async function postInventory(endpoint, payload) {
  try {
    const res = await api.post(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function putInventory(endpoint, payload) {
  try {
    const res = await api.put(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function getInventoryList(endpoint, params = {}) {
  try {
    const res = await api.get(endpoint, { params: { all: '1', ...params } });
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

async function getInventoryDetail(endpoint) {
  try {
    const res = await api.get(endpoint);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

// ============================================================================
// PAYLOAD BUILDERS
// ============================================================================
function buildItemPayload(formData) {
  return {
    item_code: formData.itemCode || '',
    item_name: formData.itemName || '',
    item_group: formData.itemGroup || 'Products',
    description: formData.description || '',
    base_uom: formData.baseUom || 'Nos',
    barcode: formData.barcode || '',
    default_warehouse: formData.defaultWarehouse || 'WH-MAIN',
    standard_selling_rate: formData.standardSellingRate || 0,
    valuation_rate: formData.valuationRate || 0,
    default_tax_rate: formData.defaultTaxRate ?? 18,
    opening_stock: formData.openingStock || 0,
    reorder_level: formData.reorderLevel || 0,
    valuation_method: formData.valuationMethod || 'Moving Average',
    income_account: formData.incomeAccount || '4010',
    expense_account: formData.expenseAccount || '5010',
    maintain_stock: Boolean(formData.maintainStock),
    allow_sales: Boolean(formData.allowSales),
    allow_purchase: Boolean(formData.allowPurchase),
    disabled: Boolean(formData.disabled),
  };
}

function buildAdjustmentPayload(formData) {
  return {
    adjustment_type: formData.adjustmentType || 'Stock Count',
    warehouse: formData.warehouse || 'WH-MAIN',
    posting_date: formData.postingDate,
    posting_time: formData.postingTime || '',
    adjustment_account: formData.adjustmentAccount || '5040',
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        item_code: r.itemCode,
        description: r.description || '',
        warehouse: r.warehouse || formData.warehouse || 'WH-MAIN',
        current_qty: r.currentQty || 0,
        new_qty: r.newQty ?? 0,
        uom: r.uom || 'Nos',
        unit_rate: r.unitRate || 0,
      })),
  };
}

function buildDisposalPayload(formData) {
  return {
    source_warehouse: formData.sourceWarehouse || 'WH-MAIN',
    posting_date: formData.postingDate,
    posting_time: formData.postingTime || '',
    disposal_reason: formData.disposalReason || 'Damaged',
    write_off_account: formData.writeOffAccount || '5050',
    approved_by: formData.approvedBy || '',
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        item_code: r.itemCode,
        description: r.description || '',
        warehouse: r.warehouse || formData.sourceWarehouse || 'WH-MAIN',
        available_qty: r.availableQty || 0,
        dispose_qty: r.disposeQty || 0,
        uom: r.uom || 'Nos',
        unit_rate: r.unitRate || 0,
      })),
  };
}

function buildTransferPayload(formData) {
  return {
    source_warehouse: formData.sourceWarehouse || 'WH-MAIN',
    target_warehouse: formData.targetWarehouse || 'WH-PACK',
    posting_date: formData.postingDate,
    posting_time: formData.postingTime || '',
    carrier: formData.carrier || '',
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        item_code: r.itemCode,
        description: r.description || '',
        source_warehouse: r.sourceWarehouse || formData.sourceWarehouse || 'WH-MAIN',
        target_warehouse: r.targetWarehouse || formData.targetWarehouse || 'WH-PACK',
        available_qty: r.availableQty || 0,
        transfer_qty: r.transferQty || 0,
        uom: r.uom || 'Nos',
        unit_rate: r.unitRate || 0,
      })),
  };
}

// ITEMS
export const createItem = (formData) =>
  postInventory('/inventory/items/', buildItemPayload(formData));
export const updateItem = (itemCode, formData) =>
  putInventory(`/inventory/items/${encodeDocNo(itemCode)}/`, buildItemPayload(formData));
export const fetchItems = () => getInventoryList('/inventory/items/');
export const fetchItemDetail = (itemCode) =>
  getInventoryDetail(`/inventory/items/${encodeDocNo(itemCode)}/`);

// ADJUSTMENTS
export const createAdjustment = (formData) =>
  postInventory('/inventory/adjustments/', buildAdjustmentPayload(formData));
export const updateAdjustment = (docNo, formData) =>
  putInventory(`/inventory/adjustments/${encodeDocNo(docNo)}/`, buildAdjustmentPayload(formData));
export const amendAdjustment = (docNo, formData, reason = '') =>
  postInventory(`/inventory/adjustments/${encodeDocNo(docNo)}/amend/`, {
    ...buildAdjustmentPayload(formData),
    cancel_reason: reason,
  });
export const fetchAdjustments = () => getInventoryList('/inventory/adjustments/');
export const fetchAdjustmentDetail = (docNo) =>
  getInventoryDetail(`/inventory/adjustments/${encodeDocNo(docNo)}/`);

// DISPOSALS
export const createDisposal = (formData) =>
  postInventory('/inventory/disposals/', buildDisposalPayload(formData));
export const updateDisposal = (docNo, formData) =>
  putInventory(`/inventory/disposals/${encodeDocNo(docNo)}/`, buildDisposalPayload(formData));
export const amendDisposal = (docNo, formData, reason = '') =>
  postInventory(`/inventory/disposals/${encodeDocNo(docNo)}/amend/`, {
    ...buildDisposalPayload(formData),
    cancel_reason: reason,
  });
export const fetchDisposals = () => getInventoryList('/inventory/disposals/');
export const fetchDisposalDetail = (docNo) =>
  getInventoryDetail(`/inventory/disposals/${encodeDocNo(docNo)}/`);

// TRANSFERS
export const createTransfer = (formData) =>
  postInventory('/inventory/transfers/', buildTransferPayload(formData));
export const updateTransfer = (docNo, formData) =>
  putInventory(`/inventory/transfers/${encodeDocNo(docNo)}/`, buildTransferPayload(formData));
export const amendTransfer = (docNo, formData, reason = '') =>
  postInventory(`/inventory/transfers/${encodeDocNo(docNo)}/amend/`, {
    ...buildTransferPayload(formData),
    cancel_reason: reason,
  });
export const fetchTransfers = () => getInventoryList('/inventory/transfers/');
export const fetchTransferDetail = (docNo) =>
  getInventoryDetail(`/inventory/transfers/${encodeDocNo(docNo)}/`);

// STOCK MOVES & BINS
export const fetchStockMoves = (filters = {}) => {
  const params = {};
  if (filters.itemCode) params.item_code = filters.itemCode;
  if (filters.warehouse) params.warehouse = filters.warehouse;
  if (filters.voucherType) params.voucher_type = filters.voucherType;
  if (filters.voucherNo) params.voucher_no = filters.voucherNo;
  if (filters.limit) params.limit = filters.limit;
  return getInventoryList('/inventory/stock-moves/', params);
};

export const fetchStockBins = (filters = {}) => {
  const params = {};
  if (filters.itemCode) params.item_code = filters.itemCode;
  if (filters.warehouse) params.warehouse = filters.warehouse;
  return getInventoryList('/inventory/stock-bins/', params);
};

const InventoryConnector = {
  createItem,
  updateItem,
  fetchItems,
  fetchItemDetail,
  createAdjustment,
  updateAdjustment,
  amendAdjustment,
  fetchAdjustments,
  fetchAdjustmentDetail,
  createDisposal,
  updateDisposal,
  amendDisposal,
  fetchDisposals,
  fetchDisposalDetail,
  createTransfer,
  updateTransfer,
  amendTransfer,
  fetchTransfers,
  fetchTransferDetail,
  fetchStockMoves,
  fetchStockBins,
};

export default InventoryConnector;
