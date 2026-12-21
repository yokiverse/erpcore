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
  DISPOSAL_REASONS,
  WRITE_OFF_ACCOUNTS,
  UOM_OPTIONS,
  getTodayISO,
  getNowTimeHHMM,
  formatMoney,
  makeEmptyDisposalRow,
} from '../inventoryMockData.js';
import {
  fetchStockBins,
  createDisposal,
  updateDisposal,
  amendDisposal,
  fetchDisposalDetail,
} from '../../components/inventory.js';
import { useInventoryItems } from '../useInventoryItems.js';
import CreateItems from './Create_Items.jsx';

export default function CreateDisposal({
  onCancel,
  onSave,
  editDocNo = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [sourceWarehouse, setSourceWarehouse] = useState('WH-MAIN');
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [postingTime, setPostingTime] = useState(getNowTimeHHMM());
  const [disposalReason, setDisposalReason] = useState('Damaged');
  const [writeOffAccount, setWriteOffAccount] = useState('5050');
  const [approvedBy, setApprovedBy] = useState('');
  const [remarks, setRemarks] = useState('');

  const [rows, setRows] = useState(() => [makeEmptyDisposalRow('WH-MAIN')]);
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
    fetchDisposalDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load disposal for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSourceWarehouse(d.source_warehouse || 'WH-MAIN');
      setPostingDate(d.posting_date || getTodayISO());
      setPostingTime(d.posting_time || getNowTimeHHMM());
      setDisposalReason(d.disposal_reason || 'Damaged');
      setWriteOffAccount(d.write_off_account || '5050');
      setApprovedBy(d.approved_by || '');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `dsp-${it.idx}`,
              itemCode: it.item_code || '',
              description: it.description || '',
              warehouse: it.warehouse || d.source_warehouse || 'WH-MAIN',
              availableQty: Number(it.available_qty || 0),
              disposeQty: Number(it.dispose_qty || 0),
              uom: it.uom || 'Nos',
              unitRate: Number(it.unit_rate || 0),
            }))
          : [makeEmptyDisposalRow(d.source_warehouse || 'WH-MAIN')]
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
          const rowWh = row.warehouse || sourceWarehouse || item.warehouse || 'WH-MAIN';
          const bin = binMap[`${item.value}::${rowWh}`];
          return {
            ...row,
            itemCode: item.value,
            description: item.description,
            uom: item.uom,
            warehouse: rowWh,
            availableQty: bin ? bin.qty : 0,
            unitRate: bin && bin.rate > 0 ? bin.rate : item.rate,
          };
        }
        if (field === 'warehouse') {
          const nextWh = value || sourceWarehouse;
          const bin = row.itemCode ? binMap[`${row.itemCode}::${nextWh}`] : null;
          return {
            ...row,
            warehouse: nextWh,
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
    let totalLoss = 0;
    for (const r of rows) {
      if (!r.itemCode) continue;
      const q = Number(r.disposeQty) || 0;
      totalQty += q;
      totalLoss -= q * (Number(r.unitRate) || 0);
    }
    return { totalQty, totalLoss };
  }, [rows]);

  const handleSubmit = async (status) => {
    const validRows = rows.filter((r) => r.itemCode && Number(r.disposeQty) > 0);
    if (validRows.length === 0) {
      setErrorMsg('Add at least one item with Dispose Qty greater than 0.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      sourceWarehouse,
      postingDate,
      postingTime,
      disposalReason,
      writeOffAccount,
      approvedBy,
      remarks,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendDisposal(editDocNo, payload, cancelReason)
        : await updateDisposal(editDocNo, payload)
      : await createDisposal(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save stock disposal.');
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
      key: 'availableQty', label: 'Available Qty', width: '104px', align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={Number(row.availableQty || 0)} />,
    },
    {
      key: 'disposeQty', label: 'Dispose Qty', required: true, width: '100px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.disposeQty} onChange={(e) => handleRowChange(idx, 'disposeQty', e.target.value)} />
      ),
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
      key: 'lossValue', label: 'Loss Value', width: '116px', align: 'right',
      render: (row) => (
        <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney(-((Number(row.disposeQty) || 0) * (Number(row.unitRate) || 0)), 'INR')} />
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
        title={isReviseMode ? 'Revise Stock Disposal' : isEditMode ? 'Edit Stock Disposal' : 'New Stock Disposal'}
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
              Submitting a revision for <strong>{editDocNo}</strong> reverses its previous write-off stock moves and creates a new revision ID.
            </span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: disposal qty correction..." />
        </div>
      )}

      {errorMsg && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      <FormSection title="Disposal Details" columns={3}>
        <ReadOnlyCell label="Disposal No" value={displayDocNo} emphasis="strong" />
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
                return { ...r, warehouse: next, availableQty: bin ? bin.qty : 0 };
              })
            );
          }}
        />
        <LabelDropdown label="Disposal Reason" required options={DISPOSAL_REASONS} value={disposalReason} clearable={false} onChange={(val) => setDisposalReason(val || 'Damaged')} />

        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelTextBox label="Posting Time" type="time" value={postingTime} onChange={(e) => setPostingTime(e.target.value)} />
        <LabelDropdown label="Write-Off Account" options={WRITE_OFF_ACCOUNTS} value={writeOffAccount} clearable={false} onChange={(val) => setWriteOffAccount(val || '5050')} />

        <LabelTextBox label="Approved By" value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} placeholder="Manager / Supervisor name" />
      </FormSection>

      <FormSection title="Items to Dispose" description="Submitting permanently reduces warehouse stock by the entered Dispose Qty.">
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, makeEmptyDisposalRow(sourceWarehouse)])}
          addRowLabel="Add Item Row"
          footerLeft={<span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>Total Qty: <strong>{totals.totalQty}</strong></span>}
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes" columns={1}>
          <LabelTextArea label="Remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Damage evidence, scrap batch, disposal method..." />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Total Disposed Qty', value: totals.totalQty },
            { label: 'Total Loss Value', value: formatMoney(totals.totalLoss, 'INR'), emphasis: 'accent', divider: true },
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
              const rowWh = created.default_warehouse || sourceWarehouse || 'WH-MAIN';
              setBinMap((prev) => ({
                ...prev,
                [`${opt.value}::${rowWh}`]: { qty: opening, rate: opt.rate },
              }));
              setRows((prev) =>
                prev.map((r, i) =>
                  i === targetIdx
                    ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, warehouse: rowWh, availableQty: opening, unitRate: opt.rate }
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
