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
    return 'Cannot reach the server. Ensure Django and MySQL are running.';
  }
  return err?.message || 'Unexpected error communicating with the server.';
}

async function postMfg(endpoint, payload) {
  try {
    const res = await api.post(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function putMfg(endpoint, payload) {
  try {
    const res = await api.put(endpoint, payload);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

async function getMfgList(endpoint) {
  try {
    const res = await api.get(endpoint);
    return { ok: true, data: res.data?.results || [], error: null };
  } catch (err) {
    return { ok: false, data: [], error: extractError(err) };
  }
}

async function getMfgDetail(endpoint) {
  try {
    const res = await api.get(endpoint);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

// Payload builders
function buildBomPayload(formData) {
  return {
    output_item_code: formData.outputItemCode || '',
    base_qty: formData.baseQty || 1,
    uom: formData.uom || 'Nos',
    fg_warehouse: formData.fgWarehouse || 'WH-MAIN',
    source_warehouse: formData.sourceWarehouse || 'WH-MAIN',
    additional_cost: formData.additionalCost || 0,
    is_active: Boolean(formData.isActive),
    is_default: Boolean(formData.isDefault),
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        item_code: r.itemCode,
        description: r.description || '',
        qty: r.qty || 0,
        uom: r.uom || 'Nos',
        source_warehouse: r.sourceWarehouse || formData.sourceWarehouse || 'WH-MAIN',
        unit_rate: r.unitRate || 0,
      })),
  };
}

function buildWorkOrderPayload(formData) {
  return {
    production_item: formData.productionItem || '',
    bom_no: formData.bomNo || '',
    qty_to_produce: formData.qtyToProduce || 1,
    uom: formData.uom || 'Nos',
    source_warehouse: formData.sourceWarehouse || 'WH-MAIN',
    fg_warehouse: formData.fgWarehouse || 'WH-MAIN',
    planned_start_date: formData.plannedStartDate,
    expected_date: formData.expectedDate || null,
    additional_cost: formData.additionalCost || 0,
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode)
      .map((r) => ({
        item_code: r.itemCode,
        description: r.description || '',
        source_warehouse: r.sourceWarehouse || formData.sourceWarehouse || 'WH-MAIN',
        required_qty: r.requiredQty ?? r.qty ?? 0,
        uom: r.uom || 'Nos',
        unit_rate: r.unitRate || 0,
      })),
  };
}

function buildMaterialIssuePayload(formData) {
  return {
    work_order_no: formData.workOrderNo || '',
    production_item: formData.productionItem || '',
    source_warehouse: formData.sourceWarehouse || 'WH-MAIN',
    posting_date: formData.postingDate,
    posting_time: formData.postingTime || '',
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
    items: (formData.items || [])
      .filter((r) => r.itemCode && Number(r.issueQty) > 0)
      .map((r) => ({
        work_order_detail_id: r.workOrderDetailId || null,
        item_code: r.itemCode,
        description: r.description || '',
        source_warehouse: r.sourceWarehouse || formData.sourceWarehouse || 'WH-MAIN',
        required_qty: r.requiredQty || 0,
        remaining_qty: r.remainingQty || 0,
        issue_qty: r.issueQty || 0,
        uom: r.uom || 'Nos',
        unit_rate: r.unitRate || 0,
      })),
  };
}

function buildProductionEntryPayload(formData) {
  return {
    work_order_no: formData.workOrderNo || '',
    output_item_code: formData.outputItemCode || '',
    fg_warehouse: formData.fgWarehouse || 'WH-MAIN',
    source_warehouse: formData.sourceWarehouse || 'WH-MAIN',
    posting_date: formData.postingDate,
    posting_time: formData.postingTime || '',
    qty_produced: formData.qtyProduced || 0,
    uom: formData.uom || 'Nos',
    auto_consume: Boolean(formData.autoConsume),
    additional_cost: formData.additionalCost || 0,
    remarks: formData.remarks || '',
    status: formData.status || 'Draft',
  };
}

// BOM
export const fetchBoms = () => getMfgList('/manufacturing/boms/');
export const fetchBomDetail = (docNo) => getMfgDetail(`/manufacturing/boms/${encodeDocNo(docNo)}/`);
export const createBom = (data) => postMfg('/manufacturing/boms/', buildBomPayload(data));
export const updateBom = (docNo, data) => putMfg(`/manufacturing/boms/${encodeDocNo(docNo)}/`, buildBomPayload(data));
export const amendBom = (docNo, data, reason = '') =>
  postMfg(`/manufacturing/boms/${encodeDocNo(docNo)}/amend/`, { ...buildBomPayload(data), cancel_reason: reason });

// WORK ORDER
export const fetchWorkOrders = () => getMfgList('/manufacturing/work-orders/');
export const fetchWorkOrderDetail = (docNo) => getMfgDetail(`/manufacturing/work-orders/${encodeDocNo(docNo)}/`);
export const createWorkOrder = (data) => postMfg('/manufacturing/work-orders/', buildWorkOrderPayload(data));
export const updateWorkOrder = (docNo, data) => putMfg(`/manufacturing/work-orders/${encodeDocNo(docNo)}/`, buildWorkOrderPayload(data));
export const amendWorkOrder = (docNo, data, reason = '') =>
  postMfg(`/manufacturing/work-orders/${encodeDocNo(docNo)}/amend/`, { ...buildWorkOrderPayload(data), cancel_reason: reason });

// MATERIAL ISSUE
export const fetchMaterialIssues = () => getMfgList('/manufacturing/material-issues/');
export const fetchMaterialIssueDetail = (docNo) => getMfgDetail(`/manufacturing/material-issues/${encodeDocNo(docNo)}/`);
export const createMaterialIssue = (data) => postMfg('/manufacturing/material-issues/', buildMaterialIssuePayload(data));
export const updateMaterialIssue = (docNo, data) => putMfg(`/manufacturing/material-issues/${encodeDocNo(docNo)}/`, buildMaterialIssuePayload(data));
export const amendMaterialIssue = (docNo, data, reason = '') =>
  postMfg(`/manufacturing/material-issues/${encodeDocNo(docNo)}/amend/`, { ...buildMaterialIssuePayload(data), cancel_reason: reason });

// PRODUCTION ENTRY
export const fetchProductionEntries = () => getMfgList('/manufacturing/production-entries/');
export const fetchProductionEntryDetail = (docNo) => getMfgDetail(`/manufacturing/production-entries/${encodeDocNo(docNo)}/`);
export const createProductionEntry = (data) => postMfg('/manufacturing/production-entries/', buildProductionEntryPayload(data));
export const updateProductionEntry = (docNo, data) => putMfg(`/manufacturing/production-entries/${encodeDocNo(docNo)}/`, buildProductionEntryPayload(data));
export const amendProductionEntry = (docNo, data, reason = '') =>
  postMfg(`/manufacturing/production-entries/${encodeDocNo(docNo)}/amend/`, { ...buildProductionEntryPayload(data), cancel_reason: reason });

const ManufacturingConnector = {
  fetchBoms, fetchBomDetail, createBom, updateBom, amendBom,
  fetchWorkOrders, fetchWorkOrderDetail, createWorkOrder, updateWorkOrder, amendWorkOrder,
  fetchMaterialIssues, fetchMaterialIssueDetail, createMaterialIssue, updateMaterialIssue, amendMaterialIssue,
  fetchProductionEntries, fetchProductionEntryDetail, createProductionEntry, updateProductionEntry, amendProductionEntry,
};

export default ManufacturingConnector;
