import { useEffect, useMemo, useState } from 'react';
import { Save, Send, AlertCircle } from 'lucide-react';
import {
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  CheckBox,
  ReadOnlyCell,
  ActionButton,
  FormHeader,
  FormSection,
  TotalsSummary,
} from '../../components/commonItems.tsx';
import {
  WAREHOUSES,
  UOM_OPTIONS,
  getTodayISO,
  getNowTimeHHMM,
  formatMoney,
} from '../manufacturingConstants.js';
import {
  fetchWorkOrders,
  fetchWorkOrderDetail,
  createProductionEntry,
  updateProductionEntry,
  amendProductionEntry,
  fetchProductionEntryDetail,
} from '../../components/manufacturing.js';

export default function CreateProductionEntry({
  onCancel,
  onSave,
  editDocNo = null,
  prefillWorkOrderNo = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [workOrders, setWorkOrders] = useState([]);
  const [workOrderNo, setWorkOrderNo] = useState(null);
  const [outputItemCode, setOutputItemCode] = useState('');
  const [fgWarehouse, setFgWarehouse] = useState('WH-MAIN');
  const [sourceWarehouse, setSourceWarehouse] = useState('WH-MAIN');
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [postingTime, setPostingTime] = useState(getNowTimeHHMM());
  const [remainingQty, setRemainingQty] = useState(0);
  const [qtyProduced, setQtyProduced] = useState('1');
  const [uom, setUom] = useState('Nos');
  const [autoConsume, setAutoConsume] = useState(true);
  const [additionalCost, setAdditionalCost] = useState('0');
  const [estimatedMatCost, setEstimatedMatCost] = useState(0);
  const [woTargetQty, setWoTargetQty] = useState(1);
  const [remarks, setRemarks] = useState('');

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
    setOutputItemCode(wo.production_item || '');
    setFgWarehouse(wo.fg_warehouse || 'WH-MAIN');
    setSourceWarehouse(wo.source_warehouse || 'WH-MAIN');
    setUom(wo.uom || 'Nos');
    const target = Number(wo.qty_to_produce || 1) || 1;
    const rem = Math.max(0, target - Number(wo.qty_produced || 0));
    setWoTargetQty(target);
    setRemainingQty(rem);
    setQtyProduced(String(rem > 0 ? rem : 1));
    setEstimatedMatCost(Number(wo.planned_material_cost || 0));
    setAdditionalCost(String(wo.additional_cost ?? 0));
  };

  useEffect(() => {
    if (editDocNo || !prefillWorkOrderNo) return;
    let active = true;
    fetchWorkOrderDetail(prefillWorkOrderNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) hydrateFromWo(res.data);
      else setErrorMsg(res.error || 'Could not load Work Order.');
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo, prefillWorkOrderNo]);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchProductionEntryDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Production Entry.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setWorkOrderNo(d.work_order_no || null);
      setOutputItemCode(d.output_item_code || '');
      setFgWarehouse(d.fg_warehouse || 'WH-MAIN');
      setSourceWarehouse(d.source_warehouse || 'WH-MAIN');
      setPostingDate(d.posting_date || getTodayISO());
      setPostingTime(d.posting_time || getNowTimeHHMM());
      setQtyProduced(String(d.qty_produced ?? 1));
      setUom(d.uom || 'Nos');
      setAutoConsume(Boolean(d.auto_consume));
      setAdditionalCost(String(d.additional_cost ?? 0));
      setEstimatedMatCost(Number(d.material_cost || 0));
      setWoTargetQty(Number(d.qty_produced || 1) || 1);
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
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

  const totals = useMemo(() => {
    const qty = Number(qtyProduced) || 0;
    const scaledMat = woTargetQty > 0 ? (estimatedMatCost * qty) / woTargetQty : estimatedMatCost;
    const addl = Number(additionalCost) || 0;
    const total = scaledMat + addl;
    return { scaledMat, addl, total, unitCost: qty > 0 ? total / qty : 0 };
  }, [qtyProduced, woTargetQty, estimatedMatCost, additionalCost]);

  const handleSubmit = async (status) => {
    if (!workOrderNo || !outputItemCode) { setErrorMsg('Select a Work Order first.'); return; }
    if ((Number(qtyProduced) || 0) <= 0) { setErrorMsg('Qty Produced must be greater than 0.'); return; }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      workOrderNo,
      outputItemCode,
      fgWarehouse,
      sourceWarehouse,
      postingDate,
      postingTime,
      qtyProduced: Number(qtyProduced) || 0,
      uom,
      autoConsume,
      additionalCost: Number(additionalCost) || 0,
      remarks,
      status,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendProductionEntry(editDocNo, payload, cancelReason)
        : await updateProductionEntry(editDocNo, payload)
      : await createProductionEntry(payload);
    setSaving(false);
    if (!result.ok) { setErrorMsg(result.error || 'Failed to save Production Entry.'); return; }
    onSave?.(result.data);
  };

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
        title={isReviseMode ? 'Revise Production Entry' : isEditMode ? 'Edit Production Entry' : 'New Production Entry'}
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
            <span>Revising submitted entry <strong>{editDocNo}</strong> reverses produced qty &amp; stock moves and posts updated entries.</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </div>
      )}

      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Production Output" columns={3}>
        <LabelDropdown label="Work Order" required options={woOptions} value={workOrderNo} onChange={handleWoSelect} placeholder="Select submitted Work Order..." />
        <ReadOnlyCell label="Production No" value={displayDocNo} emphasis="strong" />
        <ReadOnlyCell label="Manufactured Output" value={outputItemCode || '—'} emphasis="strong" />

        <ReadOnlyCell label="Remaining on WO" value={remainingQty} />
        <LabelTextBox label="Qty Produced" required type="number" min="0" align="right" value={qtyProduced} onChange={(e) => setQtyProduced(e.target.value)} />
        <LabelDropdown label="UOM" options={UOM_OPTIONS} value={uom} clearable={false} onChange={(val) => setUom(val || 'Nos')} />

        <LabelDropdown label="Finished Goods Warehouse" options={WAREHOUSES} value={fgWarehouse} clearable={false} onChange={(val) => setFgWarehouse(val || 'WH-MAIN')} />
        <LabelDropdown label="Raw Material Warehouse" options={WAREHOUSES} value={sourceWarehouse} clearable={false} onChange={(val) => setSourceWarehouse(val || 'WH-MAIN')} />
        <LabelTextBox label="Additional Cost" type="number" min="0" align="right" value={additionalCost} onChange={(e) => setAdditionalCost(e.target.value)} />

        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelTextBox label="Posting Time" type="time" value={postingTime} onChange={(e) => setPostingTime(e.target.value)} />
        <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: '8px' }}>
          <CheckBox
            label="Auto-consume unissued Raw Materials"
            checked={autoConsume}
            onChange={(e) => setAutoConsume(e.target.checked)}
          />
        </div>
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes" columns={1}>
          <LabelTextArea label="Remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Batch notes, inspection details..." />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Estimated Material Cost', value: formatMoney(totals.scaledMat, 'INR') },
            { label: 'Additional Cost', value: formatMoney(totals.addl, 'INR') },
            { label: 'Total Production Cost', value: formatMoney(totals.total, 'INR'), emphasis: 'strong', divider: true },
            { label: 'Unit Cost (Valuation)', value: formatMoney(totals.unitCost, 'INR'), emphasis: 'accent' },
          ]}
        />
      </div>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>
    </div>
  );
}
