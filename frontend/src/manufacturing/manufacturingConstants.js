export {
  WAREHOUSES,
  UOM_OPTIONS,
  getTodayISO,
  getNowTimeHHMM,
  formatMoney,
} from '../sales/salesMockData.js';

export function isManufacturedItem(item) {
  return String(item?.itemGroup || '').trim().toLowerCase() === 'manufactured';
}

export function isRawMaterialItem(item) {
  const g = String(item?.itemGroup || '').trim().toLowerCase();
  return g === 'raw material' || g === 'raw materials';
}

export function makeEmptyBomRow(sourceWarehouse = 'WH-MAIN') {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemCode: '',
    description: '',
    qty: 1,
    uom: 'Nos',
    sourceWarehouse,
    unitRate: 0,
  };
}

export function makeEmptyWoRow(sourceWarehouse = 'WH-MAIN') {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemCode: '',
    description: '',
    sourceWarehouse,
    requiredQty: 1,
    uom: 'Nos',
    unitRate: 0,
  };
}

export function makeEmptyIssueRow(sourceWarehouse = 'WH-MAIN') {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    workOrderDetailId: null,
    itemCode: '',
    description: '',
    sourceWarehouse,
    requiredQty: 0,
    remainingQty: 0,
    issueQty: 1,
    uom: 'Nos',
    unitRate: 0,
  };
}
