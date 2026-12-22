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
  isRawMaterialItem,
  makeEmptyIssueRow,
} from '../manufacturingConstants.js';
import { useInventoryItems } from '../../inventory/useInventoryItems.js';
import CreateItems from '../../inventory/create_forms/Create_Items.jsx';
import {
  fetchWorkOrders,
  fetchWorkOrderDetail,
  createMaterialIssue,
  updateMaterialIssue,
  amendMaterialIssue,
  fetchMaterialIssueDetail,
} from '../../components/manufacturing.js';

export default function CreateMaterialIssue({
  onCancel,
  onSave,
  editDocNo = null,
  prefillWorkOrderNo = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const { itemOptions, loading: itemsLoading, upsertItem } = useInventoryItems('cost');
  const rawItems = useMemo(() => itemOptions.filter(isRawMaterialItem), [itemOptions]);

  const [workOrders, setWorkOrders] = useState([]);
  const [workOrderNo, setWorkOrderNo] = useState(null);
  const [productionItem, setProductionItem] = useState('');
  const [sourceWarehouse, setSourceWarehouse] = useState('WH-MAIN');
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [postingTime, setPostingTime] = useState(getNowTimeHHMM());
  const [remarks, setRemarks] = useState('');
  const [rows, setRows] = useState(() => [makeEmptyIssueRow('WH-MAIN')]);

  const [quickItem, setQuickItem] = useState(null);
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo || prefillWorkOrderNo));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchWorkOrders().then((res) => {
      if (!active) return;
      if (res.ok) {
        setWorkOrders((res.data || []).filter((w) => w.status === 'Submitted' && !w.is_cancelled));
      }
    });
    return () => { active = false; };
  }, []);

  const hydrateFromWo = (wo) => {
    setWorkOrderNo(wo.doc_no || null);
    setProductionItem(wo.production_item || '');
    setSourceWarehouse(wo.source_warehouse || 'WH-MAIN');
    const details = wo.details || [];
    setRows(
      details.length > 0
        ? details.map((it) => {
            const req = Number(it.required_qty || 0);
            const issued = Number(it.qty_issued || 0);
            const rem = Math.max(0, req - issued);
            return {
              id: `woi-${it.id || it.idx}`,
              workOrderDetailId: it.id || null,
              itemCode: it.item_code || '',
              description: it.description || it.item_name || '',
              sourceWarehouse: it.source_warehouse || wo.source_warehouse || 'WH-MAIN',
              requiredQty: req,
              remainingQty: rem,
              issueQty: rem > 0 ? rem : 0,
              uom: it.uom || 'Nos',
              unitRate: Number(it.unit_rate || 0),
            };
          })
        : [makeEmptyIssueRow(wo.source_warehouse || 'WH-MAIN')]
    );
  };

  useEffect(() => {
    if (editDocNo || !prefillWorkOrderNo) return;
    let active = true;
    fetchWorkOrderDetail(prefillWorkOrderNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        hydrateFromWo(res.data);
      } else {
        setErrorMsg(res.error || 'Could not load Work Order.');
      }
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo, prefillWorkOrderNo]);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchMaterialIssueDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Material Issue.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setWorkOrderNo(d.work_order_no || null);
      setProductionItem(d.production_item || '');
      setSourceWarehouse(d.source_warehouse || 'WH-MAIN');
      setPostingDate(d.posting_date || getTodayISO());
      setPostingTime(d.posting_time || getNowTimeHHMM());
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `mi-${it.idx}`,
              workOrderDetailId: it.work_order_detail_id || null,
              itemCode: it.item_code || '',
              description: it.description || it.item_name || '',
              sourceWarehouse: it.source_warehouse || d.source_warehouse || 'WH-MAIN',
              requiredQty: Number(it.required_qty || 0),
              remainingQty: Number(it.remaining_qty || 0),
              issueQty: Number(it.issue_qty || 0),
              uom: it.uom || 'Nos',
              unitRate: Number(it.unit_rate || 0),
            }))
          : [makeEmptyIssueRow(d.source_warehouse || 'WH-MAIN')]
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const woOptions = useMemo(
    () =>
      workOrders.map((w) => ({
        value: w.doc_no,
        label: `${w.doc_no} · ${w.production_item}`,
        subtitle: `Target: ${Number(w.qty_to_produce || 0)} · Produced: ${Number(w.qty_produced || 0)}`,
      })),
    [workOrders]
  );

  const handleWoSelect = async (val) => {
    setWorkOrderNo(val);
    if (!val) return;
    const res = await fetchWorkOrderDetail(val);
    if (res.ok && res.data) hydrateFromWo(res.data);
  };

  const handleRowChange = (idx, field, value) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'itemCode') {
          const item = rawItems.find((it) => it.value === value);
          if (!item) return { ...row, itemCode: value || '' };
          return {
            ...row,
            itemCode: item.value,
            description: item.description,
            uom: item.uom,
            unitRate: item.rate,
            sourceWarehouse: row.sourceWarehouse || item.warehouse || sourceWarehouse,
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalCost = 0;
    for (const r of rows) {
      const q = Number(r.issueQty) || 0;
      totalQty += q;
      totalCost += q * (Number(r.unitRate) || 0);
    }
    return { totalQty, totalCost };
  }, [rows]);

  const handleSubmit = async (status) => {
    if (!workOrderNo) { setErrorMsg('Select a Work Order first.'); return; }
    const validRows = rows.filter((r) => r.itemCode && Number(r.issueQty) > 0);
    if (validRows.length === 0) { setErrorMsg('Enter Issue Qty > 0 for at least one Raw Material.'); return; }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      workOrderNo,
      productionItem,
      sourceWarehouse,
      postingDate,
      postingTime,
      remarks,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendMaterialIssue(editDocNo, payload, cancelReason)
        : await updateMaterialIssue(editDocNo, payload)
      : await createMaterialIssue(payload);
    setSaving(false);
    if (!result.ok) { setErrorMsg(result.error || 'Failed to save Material Issue.'); return; }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'itemCode', label: 'Raw Material', required: true, minWidth: '240px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={rawItems}
          loading={itemsLoading}
          value={row.itemCode || null}
          onChange={(val) => handleRowChange(idx, 'itemCode', val)}
          placeholder="Select raw material..."
          emptyMessage="No Raw Material items yet. Click + to create one."
          createNewLabel="New Raw Material"
          onCreateNew={(query) => setQuickItem({ rowIdx: idx, initialName: query })}
        />
      ),
    },
    {
      key: 'sourceWarehouse', label: 'Source WH', minWidth: '145px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={WAREHOUSES} value={row.sourceWarehouse} clearable={false} onChange={(val) => handleRowChange(idx, 'sourceWarehouse', val)} />
      ),
    },
    {
      key: 'requiredQty', label: 'Required', width: '88px', align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={Number(row.requiredQty || 0)} />,
    },
    {
      key: 'remainingQty', label: 'Remaining', width: '88px', align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={Number(row.remainingQty || 0)} />,
    },
    {
      key: 'issueQty', label: 'Issue Qty', required: true, width: '96px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.issueQty} onChange={(e) => handleRowChange(idx, 'issueQty', e.target.value)} />
      ),
    },
    {
      key: 'uom', label: 'UOM', width: '84px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={UOM_OPTIONS} value={row.uom} clearable={false} onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')} />
      ),
    },
    {
      key: 'unitRate', label: 'Unit Cost', width: '98px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.unitRate} onChange={(e) => handleRowChange(idx, 'unitRate', e.target.value)} />
      ),
    },
    {
      key: 'amount', label: 'Amount', width: '112px', align: 'right',
      render: (row) => (
        <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney((Number(row.issueQty) || 0) * (Number(row.unitRate) || 0), 'INR')} />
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

  if (loadingDoc) return <div className="erp-empty-workspace">Loading {editDocNo || prefillWorkOrderNo}...</div>;

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise Material Issue' : isEditMode ? 'Edit Material Issue' : 'New Material Issue'}
        subtitle={`Document: ${displayDocNo}`}
        status={docStatus}
        statusTone={docStatus === 'Submitted' ? 'submitted' : docStatus === 'Cancelled' ? 'warning' : 'draft'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row">
            <AlertCircle size={16} />
            <span>Revising submitted issue <strong>{editDocNo}</strong> reverses its issued qty &amp; stock moves and posts updated entries.</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </div>
      )}

      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Issue Details" columns={3}>
        <LabelDropdown label="Work Order" required options={woOptions} value={workOrderNo} onChange={handleWoSelect} placeholder="Select submitted Work Order..." />
        <ReadOnlyCell label="Issue No" value={displayDocNo} emphasis="strong" />
        <ReadOnlyCell label="Manufactured Item" value={productionItem || '—'} />
        <LabelDropdown label="Source Warehouse" options={WAREHOUSES} value={sourceWarehouse} clearable={false} onChange={(val) => { const n = val || 'WH-MAIN'; setSourceWarehouse(n); setRows((prev) => prev.map((r) => ({ ...r, sourceWarehouse: n }))); }} />
        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelTextBox label="Posting Time" type="time" value={postingTime} onChange={(e) => setPostingTime(e.target.value)} />
      </FormSection>

      <FormSection title="Raw Materials to Issue" description="Submitting reduces warehouse stock for each issued Raw Material.">
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, makeEmptyIssueRow(sourceWarehouse)])}
          addRowLabel="Add Raw Material"
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes" columns={1}>
          <LabelTextArea label="Remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Total Issue Qty', value: totals.totalQty },
            { label: 'Total Material Cost', value: formatMoney(totals.totalCost, 'INR'), emphasis: 'accent', divider: true },
          ]}
        />
      </div>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>

      {quickItem && (
        <CreateItems
          quickMode
          initialName={quickItem.initialName}
          defaultItemGroupOverride="Raw Material"
          defaultWarehouseOverride={sourceWarehouse}
          onCancel={() => setQuickItem(null)}
          onSave={(created) => {
            const opt = upsertItem(created);
            if (opt) {
              const targetIdx = quickItem.rowIdx;
              setRows((prev) =>
                prev.map((r, i) =>
                  i === targetIdx
                    ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, unitRate: opt.rate, sourceWarehouse: r.sourceWarehouse || opt.warehouse || sourceWarehouse }
                    : r
                )
              );
            }
            setQuickItem(null);
          }}
        />
      )}
    </div>
  );
}
