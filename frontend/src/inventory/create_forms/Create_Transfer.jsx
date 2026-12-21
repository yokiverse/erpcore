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
  UOM_OPTIONS,
  getTodayISO,
  getNowTimeHHMM,
  formatMoney,
  makeEmptyTransferRow,
} from '../inventoryMockData.js';
import {
  fetchStockBins,
  createTransfer,
  updateTransfer,
  amendTransfer,
  fetchTransferDetail,
} from '../../components/inventory.js';
import { useInventoryItems } from '../useInventoryItems.js';
import CreateItems from './Create_Items.jsx';

export default function CreateTransfer({
  onCancel,
  onSave,
  editDocNo = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [sourceWarehouse, setSourceWarehouse] = useState('WH-MAIN');
  const [targetWarehouse, setTargetWarehouse] = useState('WH-PACK');
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [postingTime, setPostingTime] = useState(getNowTimeHHMM());
  const [carrier, setCarrier] = useState('');
  const [remarks, setRemarks] = useState('');

  const [rows, setRows] = useState(() => [makeEmptyTransferRow('WH-MAIN', 'WH-PACK')]);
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
    fetchTransferDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load transfer for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSourceWarehouse(d.source_warehouse || 'WH-MAIN');
      setTargetWarehouse(d.target_warehouse || 'WH-PACK');
      setPostingDate(d.posting_date || getTodayISO());
      setPostingTime(d.posting_time || getNowTimeHHMM());
      setCarrier(d.carrier || '');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `trf-${it.idx}`,
              itemCode: it.item_code || '',
              description: it.description || '',
              sourceWarehouse: it.source_warehouse || d.source_warehouse || 'WH-MAIN',
              targetWarehouse: it.target_warehouse || d.target_warehouse || 'WH-PACK',
              availableQty: Number(it.available_qty || 0),
              transferQty: Number(it.transfer_qty || 0),
              uom: it.uom || 'Nos',
              unitRate: Number(it.unit_rate || 0),
            }))
          : [makeEmptyTransferRow(d.source_warehouse || 'WH-MAIN', d.target_warehouse || 'WH-PACK')]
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
          const srcWh = row.sourceWarehouse || sourceWarehouse;
          const bin = binMap[`${item.value}::${srcWh}`];
          return {
            ...row,
            itemCode: item.value,
            description: item.description,
            uom: item.uom,
            sourceWarehouse: srcWh,
            targetWarehouse: row.targetWarehouse || targetWarehouse,
            availableQty: bin ? bin.qty : 0,
            unitRate: bin && bin.rate > 0 ? bin.rate : item.rate,
          };
        }
        if (field === 'sourceWarehouse') {
          const nextSrc = value || sourceWarehouse;
          const bin = row.itemCode ? binMap[`${row.itemCode}::${nextSrc}`] : null;
          return {
            ...row,
            sourceWarehouse: nextSrc,
            availableQty: bin ? bin.qty : 0,
            unitRate: bin && bin.rate > 0 ? bin.rate : row.unitRate,
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalValue = 0;
    for (const r of rows) {
      if (!r.itemCode) continue;
      const q = Number(r.transferQty) || 0;
      totalQty += q;
      totalValue += q * (Number(r.unitRate) || 0);
    }
    return { totalQty, totalValue };
  }, [rows]);

  const handleSubmit = async (status) => {
    if (!sourceWarehouse || !targetWarehouse) {
      setErrorMsg('Both Source Warehouse and Target Warehouse are required.');
      return;
    }
    if (sourceWarehouse === targetWarehouse) {
      setErrorMsg('Source and Target warehouses must be different.');
      return;
    }
    const validRows = rows.filter((r) => r.itemCode && Number(r.transferQty) > 0);
    if (validRows.length === 0) {
      setErrorMsg('Add at least one item with Transfer Qty greater than 0.');
      return;
    }
    if (validRows.some((r) => (r.sourceWarehouse || sourceWarehouse) === (r.targetWarehouse || targetWarehouse))) {
      setErrorMsg('Source and Target warehouses must differ on every row.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      sourceWarehouse,
      targetWarehouse,
      postingDate,
      postingTime,
      carrier,
      remarks,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendTransfer(editDocNo, payload, cancelReason)
        : await updateTransfer(editDocNo, payload)
      : await createTransfer(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save stock transfer.');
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
      key: 'sourceWarehouse', label: 'From WH', minWidth: '140px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={WAREHOUSES} value={row.sourceWarehouse} clearable={false} onChange={(val) => handleRowChange(idx, 'sourceWarehouse', val)} />
      ),
    },
    {
      key: 'targetWarehouse', label: 'To WH', minWidth: '140px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={WAREHOUSES} value={row.targetWarehouse} clearable={false} onChange={(val) => handleRowChange(idx, 'targetWarehouse', val)} />
      ),
    },
    {
      key: 'availableQty', label: 'Available', width: '92px', align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={Number(row.availableQty || 0)} />,
    },
    {
      key: 'transferQty', label: 'Transfer Qty', required: true, width: '100px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.transferQty} onChange={(e) => handleRowChange(idx, 'transferQty', e.target.value)} />
      ),
    },
    {
      key: 'uom', label: 'UOM', width: '84px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={UOM_OPTIONS} value={row.uom} clearable={false} onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')} />
      ),
    },
    {
      key: 'unitRate', label: 'Unit Rate', width: '100px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.unitRate} onChange={(e) => handleRowChange(idx, 'unitRate', e.target.value)} />
      ),
    },
    {
      key: 'transferValue', label: 'Value', width: '112px', align: 'right',
      render: (row) => (
        <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney((Number(row.transferQty) || 0) * (Number(row.unitRate) || 0), 'INR')} />
      ),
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
        title={isReviseMode ? 'Revise Stock Transfer' : isEditMode ? 'Edit Stock Transfer' : 'New Stock Transfer'}
        subtitle={isReviseMode ? `Original: ${displayDocNo} (reverses paired stock moves on save)` : `Document: ${displayDocNo}`}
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
              Submitting a revision for <strong>{editDocNo}</strong> reverses both the outbound and inbound stock moves and posts updated moves under a new revision ID.
            </span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: qty or warehouse change..." />
        </div>
      )}

      {errorMsg && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      <FormSection title="Transfer Details" columns={3}>
        <ReadOnlyCell label="Transfer No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown
          label="Source Warehouse"
          required
          options={WAREHOUSES}
          value={sourceWarehouse}
          clearable={false}
          onChange={(val) => {
            const next = val || 'WH-MAIN';
            setSourceWarehouse(next);
            setRows((prev) =>
              prev.map((r) => {
                const bin = r.itemCode ? binMap[`${r.itemCode}::${next}`] : null;
                return { ...r, sourceWarehouse: next, availableQty: bin ? bin.qty : 0 };
              })
            );
          }}
        />
        <LabelDropdown
          label="Target Warehouse"
          required
          options={WAREHOUSES}
          value={targetWarehouse}
          clearable={false}
          onChange={(val) => {
            const next = val || 'WH-PACK';
            setTargetWarehouse(next);
            setRows((prev) => prev.map((r) => ({ ...r, targetWarehouse: next })));
          }}
        />

        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelTextBox label="Posting Time" type="time" value={postingTime} onChange={(e) => setPostingTime(e.target.value)} />
        <LabelTextBox label="Carrier / Driver" value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Internal vehicle or courier" />
      </FormSection>

      <FormSection title="Items to Transfer" description="Submitting moves stock out of the Source warehouse and into the Target warehouse.">
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, makeEmptyTransferRow(sourceWarehouse, targetWarehouse)])}
          addRowLabel="Add Item Row"
          footerLeft={<span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>Total Qty: <strong>{totals.totalQty}</strong></span>}
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes" columns={1}>
          <LabelTextArea label="Remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Transfer instructions or reference..." />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Total Transfer Qty', value: totals.totalQty },
            { label: 'Total Transfer Value', value: formatMoney(totals.totalValue, 'INR'), emphasis: 'accent', divider: true },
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
          defaultWarehouseOverride={sourceWarehouse}
          onCancel={() => setQuickItemState(null)}
          onSave={(created) => {
            const opt = upsertItem(created);
            if (opt) {
              const targetIdx = quickItemState.rowIdx;
              const opening = Number(created.opening_stock ?? 0);
              const srcWh = created.default_warehouse || sourceWarehouse || 'WH-MAIN';
              setBinMap((prev) => ({
                ...prev,
                [`${opt.value}::${srcWh}`]: { qty: opening, rate: opt.rate },
              }));
              setRows((prev) =>
                prev.map((r, i) =>
                  i === targetIdx
                    ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, sourceWarehouse: srcWh, targetWarehouse: r.targetWarehouse || targetWarehouse, availableQty: opening, unitRate: opt.rate }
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
