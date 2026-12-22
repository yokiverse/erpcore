import { useEffect, useMemo, useState } from 'react';
import { Trash2, Save, Send, AlertCircle } from 'lucide-react';
import {
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  TextBox,
  SearchableDropdown,
  CheckBox,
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
  formatMoney,
  isManufacturedItem,
  isRawMaterialItem,
  makeEmptyBomRow,
} from '../manufacturingConstants.js';
import { useInventoryItems } from '../../inventory/useInventoryItems.js';
import CreateItems from '../../inventory/create_forms/Create_Items.jsx';
import {
  createBom,
  updateBom,
  amendBom,
  fetchBomDetail,
} from '../../components/manufacturing.js';

export default function CreateBOM({ onCancel, onSave, editDocNo = null, docNumber = 'Auto-generated' }) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const { itemOptions, loading: itemsLoading, upsertItem } = useInventoryItems('cost');
  const mfgItems = useMemo(() => itemOptions.filter(isManufacturedItem), [itemOptions]);
  const rawItems = useMemo(() => itemOptions.filter(isRawMaterialItem), [itemOptions]);

  const [outputItemCode, setOutputItemCode] = useState(null);
  const [baseQty, setBaseQty] = useState('1');
  const [uom, setUom] = useState('Nos');
  const [sourceWarehouse, setSourceWarehouse] = useState('WH-MAIN');
  const [fgWarehouse, setFgWarehouse] = useState('WH-MAIN');
  const [additionalCost, setAdditionalCost] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [isDefault, setIsDefault] = useState(true);
  const [remarks, setRemarks] = useState('');
  const [rows, setRows] = useState(() => [makeEmptyBomRow('WH-MAIN')]);

  const [quickItem, setQuickItem] = useState(null);
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchBomDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load BOM for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setOutputItemCode(d.output_item_code || null);
      setBaseQty(String(d.base_qty ?? 1));
      setUom(d.uom || 'Nos');
      setSourceWarehouse(d.source_warehouse || 'WH-MAIN');
      setFgWarehouse(d.fg_warehouse || 'WH-MAIN');
      setAdditionalCost(String(d.additional_cost ?? 0));
      setIsActive(Boolean(d.is_active));
      setIsDefault(Boolean(d.is_default));
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `bom-${it.idx}`,
              itemCode: it.item_code || '',
              description: it.description || it.item_name || '',
              qty: Number(it.qty || 0),
              uom: it.uom || 'Nos',
              sourceWarehouse: it.source_warehouse || d.source_warehouse || 'WH-MAIN',
              unitRate: Number(it.unit_rate || 0),
            }))
          : [makeEmptyBomRow(d.source_warehouse || 'WH-MAIN')]
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const handleOutputChange = (val, opt) => {
    setOutputItemCode(val);
    setErrorMsg('');
    if (opt) {
      setUom(opt.uom || 'Nos');
      if (opt.warehouse) setFgWarehouse(opt.warehouse);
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
    const rmCost = rows.reduce(
      (sum, r) => sum + (Number(r.qty) || 0) * (Number(r.unitRate) || 0),
      0
    );
    const addl = Number(additionalCost) || 0;
    const total = rmCost + addl;
    const bQty = Number(baseQty) || 1;
    return { rmCost, addl, total, perUnit: bQty > 0 ? total / bQty : total };
  }, [rows, additionalCost, baseQty]);

  const handleSubmit = async (status) => {
    if (!outputItemCode) {
      setErrorMsg('Please select a Manufactured output item.');
      return;
    }
    const validRows = rows.filter((r) => r.itemCode && Number(r.qty) > 0);
    if (validRows.length === 0) {
      setErrorMsg('Add at least one Raw Material component with Qty greater than 0.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      outputItemCode,
      baseQty: Number(baseQty) || 1,
      uom,
      sourceWarehouse,
      fgWarehouse,
      additionalCost: Number(additionalCost) || 0,
      isActive,
      isDefault,
      remarks,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendBom(editDocNo, payload, cancelReason)
        : await updateBom(editDocNo, payload)
      : await createBom(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save BOM.');
      return;
    }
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
      key: 'description', label: 'Description', minWidth: '150px',
      render: (row, idx) => (
        <TextBox size="sm" value={row.description} onChange={(e) => handleRowChange(idx, 'description', e.target.value)} />
      ),
    },
    {
      key: 'qty', label: 'Qty', required: true, width: '90px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.qty} onChange={(e) => handleRowChange(idx, 'qty', e.target.value)} />
      ),
    },
    {
      key: 'uom', label: 'UOM', width: '88px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={UOM_OPTIONS} value={row.uom} clearable={false} onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')} />
      ),
    },
    {
      key: 'sourceWarehouse', label: 'Source WH', minWidth: '145px',
      render: (row, idx) => (
        <SearchableDropdown size="sm" options={WAREHOUSES} value={row.sourceWarehouse} clearable={false} onChange={(val) => handleRowChange(idx, 'sourceWarehouse', val)} />
      ),
    },
    {
      key: 'unitRate', label: 'Unit Cost', width: '104px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.unitRate} onChange={(e) => handleRowChange(idx, 'unitRate', e.target.value)} />
      ),
    },
    {
      key: 'amount', label: 'Amount', width: '112px', align: 'right',
      render: (row) => (
        <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney((Number(row.qty) || 0) * (Number(row.unitRate) || 0), 'INR')} />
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

  if (loadingDoc) return <div className="erp-empty-workspace">Loading {editDocNo}...</div>;

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise BOM' : isEditMode ? 'Edit BOM' : 'New Bill of Materials (BOM)'}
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
            <span>Revising submitted BOM <strong>{editDocNo}</strong> cancels it and creates a linked revision.</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: recipe update..." />
        </div>
      )}

      {errorMsg && (
        <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>
      )}

      <FormSection title="Output Item (Manufactured Only)" columns={3}>
        <LabelDropdown
          label="Manufactured Item"
          required
          options={mfgItems}
          loading={itemsLoading}
          value={outputItemCode}
          onChange={handleOutputChange}
          placeholder="Select manufactured item..."
          emptyMessage="No Manufactured items yet. Click + to create one."
          createNewLabel="New Manufactured Item"
          onCreateNew={(query) => setQuickItem({ target: 'output', initialName: query, group: 'Manufactured' })}
        />
        <ReadOnlyCell label="BOM No" value={displayDocNo} emphasis="strong" />
        <LabelTextBox label="Base Quantity" required type="number" min="0" align="right" value={baseQty} onChange={(e) => setBaseQty(e.target.value)} />

        <LabelDropdown label="Output UOM" options={UOM_OPTIONS} value={uom} clearable={false} onChange={(val) => setUom(val || 'Nos')} />
        <LabelDropdown label="Default Source Warehouse" options={WAREHOUSES} value={sourceWarehouse} clearable={false} onChange={(val) => { const n = val || 'WH-MAIN'; setSourceWarehouse(n); setRows((prev) => prev.map((r) => ({ ...r, sourceWarehouse: n }))); }} />
        <LabelDropdown label="Finished Goods Warehouse" options={WAREHOUSES} value={fgWarehouse} clearable={false} onChange={(val) => setFgWarehouse(val || 'WH-MAIN')} />

        <LabelTextBox label="Additional / Overhead Cost" type="number" min="0" align="right" value={additionalCost} onChange={(e) => setAdditionalCost(e.target.value)} />
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '18px', paddingBottom: '8px' }}>
          <CheckBox label="Active" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          <CheckBox label="Default BOM" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
        </div>
      </FormSection>

      <FormSection title="Raw Material Components" description="Only items in the Raw Material / Raw Materials group can be added here.">
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, makeEmptyBomRow(sourceWarehouse)])}
          addRowLabel="Add Raw Material"
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes" columns={1}>
          <LabelTextArea label="Remarks" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Assembly instructions or notes..." />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Raw Material Cost', value: formatMoney(totals.rmCost, 'INR') },
            { label: 'Additional Cost', value: formatMoney(totals.addl, 'INR') },
            { label: 'Total BOM Cost', value: formatMoney(totals.total, 'INR'), emphasis: 'strong', divider: true },
            { label: 'Cost Per Unit', value: formatMoney(totals.perUnit, 'INR'), emphasis: 'accent' },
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
                handleOutputChange(opt.value, opt);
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
