import { useEffect, useMemo, useState } from 'react';
import { Trash2, Save, Send, AlertCircle } from 'lucide-react';
import {
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  TextBox,
  SearchableDropdown,
  ReadOnlyCell,
  ActionButton,
  FormHeader,
  FormSection,
  EditableGrid,
  TotalsSummary,
} from '../../components/commonItems.tsx';
import {
  WAREHOUSES,
  ADJUSTMENT_TYPES,
  STOCK_ADJUSTMENT_ACCOUNTS,
  UOM_OPTIONS,
  getTodayISO,
  getNowTimeHHMM,
  formatMoney,
  makeEmptyAdjustmentRow,
} from '../inventoryMockData.js';
import {
  fetchStockBins,
  createAdjustment,
  updateAdjustment,
  amendAdjustment,
  fetchAdjustmentDetail,
} from '../../components/inventory.js';
import { useInventoryItems } from '../useInventoryItems.js';
import CreateItems from './Create_Items.jsx';

export default function CreateAdjustment({
  onCancel,
  onSave,
  editDocNo = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [adjustmentType, setAdjustmentType] = useState('Stock Count');
  const [warehouse, setWarehouse] = useState('WH-MAIN');
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [postingTime, setPostingTime] = useState(getNowTimeHHMM());
  const [adjustmentAccount, setAdjustmentAccount] = useState('5040');
  const [remarks, setRemarks] = useState('');

  const [rows, setRows] = useState(() => [makeEmptyAdjustmentRow('WH-MAIN')]);
  const { itemOptions, loading: itemsLoading, upsertItem } = useInventoryItems('cost');
  const [quickItemState, setQuickItemState] = useState(null);
  const [binMap, setBinMap] = useState({});

  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchStockBins().then((binsRes) => {
      if (!active) return;
      if (binsRes.ok) {
        const map = {};
        for (const b of binsRes.data) {
          map[`${b.item_code}::${b.warehouse}`] = {
            qty: Number(b.actual_qty || 0),
            rate: Number(b.valuation_rate || 0),
          };
        }
        setBinMap(map);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchAdjustmentDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load adjustment for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setAdjustmentType(d.adjustment_type || 'Stock Count');
      setWarehouse(d.warehouse || 'WH-MAIN');
      setPostingDate(d.posting_date || getTodayISO());
      setPostingTime(d.posting_time || getNowTimeHHMM());
      setAdjustmentAccount(d.adjustment_account || '5040');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `adj-${it.idx}`,
              itemCode: it.item_code || '',
              description: it.description || '',
              warehouse: it.warehouse || d.warehouse || 'WH-MAIN',
              currentQty: Number(it.current_qty || 0),
              newQty: Number(it.new_qty || 0),
              uom: it.uom || 'Nos',
              unitRate: Number(it.unit_rate || 0),
            }))
          : [makeEmptyAdjustmentRow(d.warehouse || 'WH-MAIN')]
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const handleRowChange = (idx, field, value) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'itemCode') {
          const item = itemOptions.find((it) => it.value === value);
          if (!item) return { ...row, itemCode: value || '' };
          const rowWh = row.warehouse || warehouse || item.warehouse || 'WH-MAIN';
          const bin = binMap[`${item.value}::${rowWh}`];
          const currQty = bin ? bin.qty : 0;
          const rate = bin && bin.rate > 0 ? bin.rate : item.rate;
          return {
            ...row,
            itemCode: item.value,
            description: item.description,
            uom: item.uom,
            warehouse: rowWh,
            currentQty: currQty,
            newQty: currQty,
            unitRate: rate,
          };
        }
        if (field === 'warehouse') {
          const nextWh = value || warehouse;
          const bin = row.itemCode ? binMap[`${row.itemCode}::${nextWh}`] : null;
          return {
            ...row,
            warehouse: nextWh,
            currentQty: bin ? bin.qty : 0,
            unitRate: bin && bin.rate > 0 ? bin.rate : row.unitRate,
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const totals = useMemo(() => {
    let netQtyDiff = 0;
    let totalValueDiff = 0;
    for (const r of rows) {
      if (!r.itemCode) continue;
      const diff = (Number(r.newQty) || 0) - (Number(r.currentQty) || 0);
      netQtyDiff += diff;
      totalValueDiff += diff * (Number(r.unitRate) || 0);
    }
    return { netQtyDiff, totalValueDiff, count: rows.filter((r) => r.itemCode).length };
  }, [rows]);

  const handleSubmit = async (status) => {
    const validRows = rows.filter((r) => r.itemCode);
    if (validRows.length === 0) {
      setErrorMsg('Add at least one item for stock adjustment.');
      return;
    }
    if (validRows.some((r) => Number(r.newQty) < 0)) {
      setErrorMsg('New Qty cannot be negative.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      adjustmentType,
      warehouse,
      postingDate,
      postingTime,
      adjustmentAccount,
      remarks,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendAdjustment(editDocNo, payload, cancelReason)
        : await updateAdjustment(editDocNo, payload)
      : await createAdjustment(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save stock adjustment.');
      return;
    }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'itemCode', label: 'Item Code', required: true, minWidth: '240px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={itemOptions}
          loading={itemsLoading}
          value={row.itemCode || null}
          onChange={(val) => handleRowChange(idx, 'itemCode', val)}
          placeholder="Select item..."
          emptyMessage="No items yet. Click + to add one."
          createNewLabel="New Item"
          onCreateNew={(query) => setQuickItemState({ rowIdx: idx, initialName: query })}
        />
      ),
    },
    {
      key: 'warehouse', label: 'Warehouse', minWidth: '150px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={WAREHOUSES} value={row.warehouse} clearable={false} onChange={(val) => handleRowChange(idx, 'warehouse', val)} />
      ),
    },
    {
      key: 'currentQty', label: 'Current Qty', width: '96px', align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={Number(row.currentQty || 0)} />,
    },
    {
      key: 'newQty', label: 'New Qty', required: true, width: '96px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.newQty} onChange={(e) => handleRowChange(idx, 'newQty', e.target.value)} />
      ),
    },
    {
      key: 'qtyDiff', label: 'Diff Qty', width: '90px', align: 'right',
      render: (row) => {
        const diff = (Number(row.newQty) || 0) - (Number(row.currentQty) || 0);
        return (
          <span style={{ fontWeight: 600, color: diff > 0 ? 'var(--erp-success-text, #15803d)' : diff < 0 ? 'var(--erp-danger-text, #b91c1c)' : 'var(--erp-text-muted)' }}>
            {diff > 0 ? `+${diff}` : diff}
          </span>
        );
      },
    },
    {
      key: 'uom', label: 'UOM', width: '86px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={UOM_OPTIONS} value={row.uom} clearable={false} onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')} />
      ),
    },
    {
      key: 'unitRate', label: 'Unit Rate', width: '104px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.unitRate} onChange={(e) => handleRowChange(idx, 'unitRate', e.target.value)} />
      ),
    },
    {
      key: 'valueDiff', label: 'Value Diff', width: '116px', align: 'right',
      render: (row) => {
        const diff = ((Number(row.newQty) || 0) - (Number(row.currentQty) || 0)) * (Number(row.unitRate) || 0);
        return <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney(diff, 'INR')} />;
      },
    },
    {
      key: 'actions', label: '', width: '40px', align: 'center',
      render: (_row, idx) => (
        <ActionButton size="sm" variant="ghost" iconOnly disabled={rows.length <= 1} title="Remove row" icon={<Trash2 size={14} />} onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))} />
      ),
    },
  ];

  const isReviseMode = isEditMode && docStatus === 'Submitted';
  const isLocked = isEditMode && docStatus === 'Cancelled';

  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton variant="secondary" icon={<Save size={15} />} label={isReviseMode ? 'Cancel & Save Draft' : 'Save Draft'} loading={saving} disabled={isLocked} onClick={() => handleSubmit('Draft')} />
      <ActionButton variant="primary" icon={<Send size={15} />} label={isReviseMode ? 'Cancel & Submit Revision' : 'Submit'} loading={saving} disabled={isLocked} onClick={() => handleSubmit('Submitted')} />
    </>
  );

  if (loadingDoc) {
    return <div className="erp-empty-workspace">Loading {editDocNo}...</div>;
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise Stock Adjustment' : isEditMode ? 'Edit Stock Adjustment' : 'New Stock Adjustment'}
        subtitle={isReviseMode ? `Original: ${displayDocNo} (reverses old stock moves on save)` : `Document: ${displayDocNo}`}
        status={docStatus}
        statusTone={docStatus === 'Submitted' ? 'submitted' : docStatus === 'Cancelled' ? 'warning' : 'draft'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row">
            <AlertCircle size={16} />
            <span>
              Submitting a revision for <strong>{editDocNo}</strong> reverses its previous stock moves and posts the updated adjustments under a new revision ID.
            </span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: recount update..." />
        </div>
      )}

      {errorMsg && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      <FormSection title="Adjustment Header" columns={3}>
        <ReadOnlyCell label="Adjustment No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown label="Adjustment Type" required options={ADJUSTMENT_TYPES} value={adjustmentType} clearable={false} onChange={(val) => setAdjustmentType(val || 'Stock Count')} />
        <LabelDropdown
          label="Default Warehouse"
          required
          options={WAREHOUSES}
          value={warehouse}
          clearable={false}
          onChange={(val) => {
            const next = val || 'WH-MAIN';
            setWarehouse(next);
            setRows((prev) =>
              prev.map((r) => {
                const bin = r.itemCode ? binMap[`${r.itemCode}::${next}`] : null;
                return { ...r, warehouse: next, currentQty: bin ? bin.qty : 0 };
              })
            );
          }}
        />
        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelTextBox label="Posting Time" type="time" value={postingTime} onChange={(e) => setPostingTime(e.target.value)} />
        <LabelDropdown label="Adjustment Account" options={STOCK_ADJUSTMENT_ACCOUNTS} value={adjustmentAccount} clearable={false} onChange={(val) => setAdjustmentAccount(val || '5040')} />
      </FormSection>

      <FormSection title="Items to Adjust" description="Current Qty reflects live warehouse stock. Enter the physical New Qty to compute the adjustment diff.">
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, makeEmptyAdjustmentRow(warehouse)])}
          addRowLabel="Add Item Row"
          footerLeft={<span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>Items: <strong>{totals.count}</strong> · Net Diff: <strong>{totals.netQtyDiff > 0 ? `+${totals.netQtyDiff}` : totals.netQtyDiff}</strong></span>}
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes" columns={1}>
          <LabelTextArea label="Remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Reason for count or variance notes..." />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Items Adjusted', value: totals.count },
            { label: 'Net Qty Difference', value: totals.netQtyDiff > 0 ? `+${totals.netQtyDiff}` : totals.netQtyDiff },
            { label: 'Total Value Impact', value: formatMoney(totals.totalValueDiff, 'INR'), emphasis: 'accent', divider: true },
          ]}
        />
      </div>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>

      {quickItemState && (
        <CreateItems
          quickMode
          initialName={quickItemState.initialName}
          defaultWarehouseOverride={warehouse}
          onCancel={() => setQuickItemState(null)}
          onSave={(created) => {
            const opt = upsertItem(created);
            if (opt) {
              const targetIdx = quickItemState.rowIdx;
              const opening = Number(created.opening_stock ?? 0);
              const rowWh = created.default_warehouse || warehouse || 'WH-MAIN';
              setBinMap((prev) => ({
                ...prev,
                [`${opt.value}::${rowWh}`]: { qty: opening, rate: opt.rate },
              }));
              setRows((prev) =>
                prev.map((r, i) =>
                  i === targetIdx
                    ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, warehouse: rowWh, currentQty: opening, newQty: opening, unitRate: opt.rate }
                    : r
                )
              );
            }
            setQuickItemState(null);
          }}
        />
      )}
    </div>
  );
}
