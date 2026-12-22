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
  formatMoney,
  isManufacturedItem,
  isRawMaterialItem,
  makeEmptyWoRow,
} from '../manufacturingConstants.js';
import { useInventoryItems } from '../../inventory/useInventoryItems.js';
import CreateItems from '../../inventory/create_forms/Create_Items.jsx';
import {
  fetchBoms,
  fetchBomDetail,
  createWorkOrder,
  updateWorkOrder,
  amendWorkOrder,
  fetchWorkOrderDetail,
} from '../../components/manufacturing.js';

export default function CreateWorkOrder({
  onCancel,
  onSave,
  editDocNo = null,
  prefillBomNo = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const { itemOptions, loading: itemsLoading, upsertItem } = useInventoryItems('cost');
  const mfgItems = useMemo(() => itemOptions.filter(isManufacturedItem), [itemOptions]);
  const rawItems = useMemo(() => itemOptions.filter(isRawMaterialItem), [itemOptions]);

  const [boms, setBoms] = useState([]);
  const [productionItem, setProductionItem] = useState(null);
  const [bomNo, setBomNo] = useState(null);
  const [bomBaseQty, setBomBaseQty] = useState(1);
  const [bomAddlCost, setBomAddlCost] = useState(0);
  const [bomLines, setBomLines] = useState([]);
  const [qtyToProduce, setQtyToProduce] = useState('1');
  const [uom, setUom] = useState('Nos');
  const [sourceWarehouse, setSourceWarehouse] = useState('WH-MAIN');
  const [fgWarehouse, setFgWarehouse] = useState('WH-MAIN');
  const [plannedStartDate, setPlannedStartDate] = useState(getTodayISO());
  const [expectedDate, setExpectedDate] = useState(getTodayISO());
  const [additionalCost, setAdditionalCost] = useState('0');
  const [remarks, setRemarks] = useState('');
  const [rows, setRows] = useState(() => [makeEmptyWoRow('WH-MAIN')]);

  const [quickItem, setQuickItem] = useState(null);
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo || prefillBomNo));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchBoms().then((res) => {
      if (!active) return;
      if (res.ok) {
        setBoms((res.data || []).filter((b) => b.status === 'Submitted' && !b.is_cancelled && b.is_active));
      }
    });
    return () => { active = false; };
  }, []);

  const buildScaledRows = (details, targetQty, baseQty, docId, fallbackWh) => {
    const base = Number(baseQty) > 0 ? Number(baseQty) : 1;
    const scale = (Number(targetQty) || 0) / base;
    return details.map((it) => {
      const perBomQty = Number(it.qty || 0);
      return {
        id: `${docId}-${it.idx}`,
        itemCode: it.item_code || '',
        description: it.description || it.item_name || '',
        sourceWarehouse: it.source_warehouse || fallbackWh || 'WH-MAIN',
        bomQty: perBomQty,
        requiredQty: Number((perBomQty * scale).toFixed(4)),
        uom: it.uom || 'Nos',
        unitRate: Number(it.unit_rate || 0),
      };
    });
  };

  const applyBomData = (b, targetQty = 1) => {
    setProductionItem(b.output_item_code || null);
    setBomNo(b.doc_no || null);
    setUom(b.uom || 'Nos');
    setSourceWarehouse(b.source_warehouse || 'WH-MAIN');
    setFgWarehouse(b.fg_warehouse || 'WH-MAIN');
    const base = Number(b.base_qty || 1) || 1;
    const addlPerBatch = Number(b.additional_cost || 0);
    setBomBaseQty(base);
    setBomAddlCost(addlPerBatch);
    setAdditionalCost(String(Number(((addlPerBatch * (Number(targetQty) || 0)) / base).toFixed(2))));
    const details = b.details || [];
    setBomLines(details);
    setRows(
      details.length > 0
        ? buildScaledRows(details, targetQty, base, b.doc_no, b.source_warehouse)
        : [makeEmptyWoRow(b.source_warehouse || 'WH-MAIN')]
    );
  };

  useEffect(() => {
    if (editDocNo || !prefillBomNo) return;
    let active = true;
    fetchBomDetail(prefillBomNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        applyBomData(res.data, 1);
      } else {
        setErrorMsg(res.error || 'Could not load selected BOM.');
      }
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo, prefillBomNo]);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchWorkOrderDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Work Order.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setProductionItem(d.production_item || null);
      setBomNo(d.bom_no || null);
      setQtyToProduce(String(d.qty_to_produce ?? 1));
      setUom(d.uom || 'Nos');
      setSourceWarehouse(d.source_warehouse || 'WH-MAIN');
      setFgWarehouse(d.fg_warehouse || 'WH-MAIN');
      setPlannedStartDate(d.planned_start_date || getTodayISO());
      setExpectedDate(d.expected_date || '');
      setAdditionalCost(String(d.additional_cost ?? 0));
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `wo-${it.idx}`,
              itemCode: it.item_code || '',
              description: it.description || it.item_name || '',
              sourceWarehouse: it.source_warehouse || d.source_warehouse || 'WH-MAIN',
              bomQty: null,
              requiredQty: Number(it.required_qty || 0),
              uom: it.uom || 'Nos',
              unitRate: Number(it.unit_rate || 0),
            }))
          : [makeEmptyWoRow(d.source_warehouse || 'WH-MAIN')]
      );
      if (d.bom_no) {
        fetchBomDetail(d.bom_no).then((bomRes) => {
          if (!active || !bomRes.ok || !bomRes.data) return;
          const b = bomRes.data;
          const bDetails = b.details || [];
          const base = Number(b.base_qty || 1) || 1;
          setBomBaseQty(base);
          setBomAddlCost(Number(b.additional_cost || 0));
          setBomLines(bDetails);
          const qtyByCode = new Map(bDetails.map((row) => [row.item_code, Number(row.qty || 0)]));
          setRows((prev) =>
            prev.map((row) => ({
              ...row,
              bomQty: qtyByCode.has(row.itemCode) ? qtyByCode.get(row.itemCode) : row.bomQty,
            }))
          );
        });
      }
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const bomOptions = useMemo(() => {
    const list = productionItem
      ? boms.filter((b) => b.output_item_code === productionItem)
      : boms;
    return list.map((b) => ({
      value: b.doc_no,
      label: `${b.doc_no} · ${b.output_item_code}`,
      subtitle: `Base Qty: ${Number(b.base_qty || 1)} · Cost: ${formatMoney(b.total_cost, 'INR')}`,
    }));
  }, [boms, productionItem]);

  const handleBomSelect = async (val) => {
    setBomNo(val);
    if (!val) {
      setBomLines([]);
      setBomBaseQty(1);
      setBomAddlCost(0);
      setRows((prev) => prev.map((r) => ({ ...r, bomQty: null })));
      return;
    }
    const res = await fetchBomDetail(val);
    if (res.ok && res.data) {
      applyBomData(res.data, Number(qtyToProduce) || 1);
    }
  };

  const handleManufacturedItemChange = async (val, opt) => {
    setProductionItem(val);
    setErrorMsg('');
    if (opt) {
      setUom(opt.uom || 'Nos');
      if (opt.warehouse) setFgWarehouse(opt.warehouse);
    }
    if (!val) {
      setBomNo(null);
      setBomLines([]);
      setBomBaseQty(1);
      setBomAddlCost(0);
      return;
    }
    const matching = boms.filter((b) => b.output_item_code === val);
    const preferred = matching.find((b) => b.is_default) || matching[0];
    if (preferred) {
      const res = await fetchBomDetail(preferred.doc_no);
      if (res.ok && res.data) {
        applyBomData(res.data, Number(qtyToProduce) || 1);
      }
    } else {
      setBomNo(null);
      setBomLines([]);
      setBomBaseQty(1);
      setBomAddlCost(0);
    }
  };

  const handleQtyChange = (val) => {
    setQtyToProduce(val);
    const num = Number(val) || 0;
    if (bomNo && bomLines.length > 0 && num >= 0) {
      const base = bomBaseQty || 1;
      setRows(buildScaledRows(bomLines, num, base, bomNo, sourceWarehouse));
      setAdditionalCost(String(Number(((bomAddlCost * num) / base).toFixed(2))));
    }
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
    const matCost = rows.reduce((s, r) => s + (Number(r.requiredQty) || 0) * (Number(r.unitRate) || 0), 0);
    const addl = Number(additionalCost) || 0;
    return { matCost, addl, total: matCost + addl };
  }, [rows, additionalCost]);

  const handleSubmit = async (status) => {
    if (!productionItem) { setErrorMsg('Please select a Manufactured output item.'); return; }
    if ((Number(qtyToProduce) || 0) <= 0) { setErrorMsg('Qty to Produce must be greater than 0.'); return; }
    const validRows = rows.filter((r) => r.itemCode && Number(r.requiredQty) > 0);
    if (validRows.length === 0) { setErrorMsg('Add at least one Raw Material component.'); return; }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      productionItem,
      bomNo: bomNo || '',
      qtyToProduce: Number(qtyToProduce) || 1,
      uom,
      sourceWarehouse,
      fgWarehouse,
      plannedStartDate,
      expectedDate: expectedDate || null,
      additionalCost: Number(additionalCost) || 0,
      remarks,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendWorkOrder(editDocNo, payload, cancelReason)
        : await updateWorkOrder(editDocNo, payload)
      : await createWorkOrder(payload);
    setSaving(false);
    if (!result.ok) { setErrorMsg(result.error || 'Failed to save Work Order.'); return; }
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
          onCreateNew={(query) => setQuickItem({ target: 'row', rowIdx: idx, initialName: query, group: 'Raw Material' })}
        />
      ),
    },
    {
      key: 'sourceWarehouse', label: 'Source WH', minWidth: '145px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={WAREHOUSES} value={row.sourceWarehouse} clearable={false} onChange={(val) => handleRowChange(idx, 'sourceWarehouse', val)} />
      ),
    },
    ...(bomNo
      ? [{
          key: 'bomQty', label: `BOM Qty (/${bomBaseQty})`, width: '112px', align: 'right',
          render: (row) => <ReadOnlyCell bare size="sm" align="right" value={row.bomQty ?? '—'} />,
        }]
      : []),
    {
      key: 'requiredQty', label: 'Required Qty', required: true, width: '104px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.requiredQty} onChange={(e) => handleRowChange(idx, 'requiredQty', e.target.value)} />
      ),
    },
    {
      key: 'uom', label: 'UOM', width: '86px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={UOM_OPTIONS} value={row.uom} clearable={false} onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')} />
      ),
    },
    {
      key: 'unitRate', label: 'Unit Cost', width: '100px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.unitRate} onChange={(e) => handleRowChange(idx, 'unitRate', e.target.value)} />
      ),
    },
    {
      key: 'amount', label: 'Amount', width: '112px', align: 'right',
      render: (row) => (
        <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney((Number(row.requiredQty) || 0) * (Number(row.unitRate) || 0), 'INR')} />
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

  if (loadingDoc) return <div className="erp-empty-workspace">Loading {editDocNo || prefillBomNo}...</div>;

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise Work Order' : isEditMode ? 'Edit Work Order' : 'New Work Order'}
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
            <span>Revising submitted Work Order <strong>{editDocNo}</strong> cancels it and creates a linked revision.</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </div>
      )}

      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Production Details" columns={3}>
        <LabelDropdown
          label="Manufactured Item"
          required
          options={mfgItems}
          loading={itemsLoading}
          value={productionItem}
          onChange={handleManufacturedItemChange}
          placeholder="Select manufactured item..."
          emptyMessage="No Manufactured items yet. Click + to create one."
          createNewLabel="New Manufactured Item"
          onCreateNew={(query) => setQuickItem({ target: 'output', initialName: query, group: 'Manufactured' })}
        />
        <ReadOnlyCell label="Work Order No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown
          label="BOM (Optional)"
          options={bomOptions}
          value={bomNo}
          onChange={handleBomSelect}
          placeholder="Select BOM to auto-load raw materials"
        />

        <LabelTextBox label="Qty to Produce" required type="number" min="0" align="right" value={qtyToProduce} onChange={(e) => handleQtyChange(e.target.value)} />
        <LabelDropdown label="Output UOM" options={UOM_OPTIONS} value={uom} clearable={false} onChange={(val) => setUom(val || 'Nos')} />
        <LabelTextBox label="Additional Cost" type="number" min="0" align="right" value={additionalCost} onChange={(e) => setAdditionalCost(e.target.value)} />

        <LabelDropdown label="Source Warehouse (Raw Materials)" options={WAREHOUSES} value={sourceWarehouse} clearable={false} onChange={(val) => { const n = val || 'WH-MAIN'; setSourceWarehouse(n); setRows((prev) => prev.map((r) => ({ ...r, sourceWarehouse: n }))); }} />
        <LabelDropdown label="Finished Goods Warehouse" options={WAREHOUSES} value={fgWarehouse} clearable={false} onChange={(val) => setFgWarehouse(val || 'WH-MAIN')} />
        <LabelTextBox label="Planned Start Date" required type="date" value={plannedStartDate} onChange={(e) => setPlannedStartDate(e.target.value)} />
        <LabelTextBox label="Expected Completion Date" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
      </FormSection>

      <FormSection
        title="Required Raw Materials"
        description={
          bomNo
            ? `Auto-calculated from ${bomNo} (BOM Base Qty: ${bomBaseQty} × Qty to Produce: ${Number(qtyToProduce) || 0}).`
            : 'Select a BOM above to auto-calculate quantities, or add Raw Material rows manually.'
        }
      >
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, makeEmptyWoRow(sourceWarehouse)])}
          addRowLabel="Add Raw Material"
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes" columns={1}>
          <LabelTextArea label="Remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Planned Material Cost', value: formatMoney(totals.matCost, 'INR') },
            { label: 'Additional Cost', value: formatMoney(totals.addl, 'INR') },
            { label: 'Total Planned Cost', value: formatMoney(totals.total, 'INR'), emphasis: 'accent', divider: true },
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
          defaultItemGroupOverride={quickItem.group}
          defaultWarehouseOverride={quickItem.target === 'output' ? fgWarehouse : sourceWarehouse}
          onCancel={() => setQuickItem(null)}
          onSave={(created) => {
            const opt = upsertItem(created);
            if (opt) {
              if (quickItem.target === 'output') {
                setProductionItem(opt.value);
                setUom(opt.uom || 'Nos');
              } else {
                const targetIdx = quickItem.rowIdx;
                setRows((prev) =>
                  prev.map((r, i) =>
                    i === targetIdx
                      ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, unitRate: opt.rate, sourceWarehouse: r.sourceWarehouse || opt.warehouse || sourceWarehouse }
                      : r
                  )
                );
              }
            }
            setQuickItem(null);
          }}
        />
      )}
    </div>
  );
}
