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
  CURRENCIES,
  RETURN_REASONS,
  TAX_RATE_OPTIONS,
  MOCK_OPEN_PURCHASE_INVOICES,
  getTodayISO,
  formatMoney,
  computeLineAmounts,
  computeDocumentTotals,
} from '../purchaseMockData.js';
import {
  createPurchaseReturn,
  updatePurchaseReturn,
  amendPurchaseReturn,
  fetchPurchaseReturnDetail,
  fetchPurchaseInvoiceDetail,
} from '../../components/purchase.js';
import { useSuppliers } from '../../supplier/useSuppliers.js';
import CreateSupplier from '../../supplier/create_forms/Create_Supplier.jsx';

export default function CreatePurchaseReturn({
  onCancel,
  onSave,
  editDocNo = null,
  prefillSource = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [supplier, setSupplier] = useState(null);
  const { supplierOptions, loading: suppliersLoading, upsertSupplier } = useSuppliers();
  const [quickSupplierQuery, setQuickSupplierQuery] = useState(null);
  const [returnAgainst, setReturnAgainst] = useState(null);
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [returnStock, setReturnStock] = useState(true);
  const [warehouse, setWarehouse] = useState('WH-RETURN');
  const [returnReason, setReturnReason] = useState('Damaged Goods');
  const [currency, setCurrency] = useState('INR');
  const [remarks, setRemarks] = useState('');

  const [rows, setRows] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo || prefillSource?.sourceDocNo));
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchPurchaseReturnDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Purchase Return for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSupplier(d.supplier_code || null);
      setReturnAgainst(d.return_against_no || null);
      setPostingDate(d.posting_date || getTodayISO());
      setReturnStock(Boolean(d.return_stock));
      setWarehouse(d.return_warehouse || 'WH-RETURN');
      setReturnReason(d.return_reason || 'Damaged Goods');
      setCurrency(d.currency || 'INR');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      setRows(
        (d.details || []).map((it) => ({
          id: it.id || `prt-${it.idx}`,
          purchaseInvoiceDetailId: it.purchase_invoice_detail_id || null,
          itemCode: it.item_code || '',
          description: it.description || '',
          originalQty: Number(it.original_qty) || 0,
          maxReturnQty: Number(it.returnable_qty) || Number(it.original_qty) || 0,
          qty: Math.abs(Number(it.return_qty) || 0),
          uom: it.uom || 'Nos',
          rate: Number(it.rate) || 0,
          taxRate: Number(it.tax_rate) || 0,
        }))
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  useEffect(() => {
    if (editDocNo || !prefillSource?.sourceDocNo) return;
    let active = true;
    fetchPurchaseInvoiceDetail(prefillSource.sourceDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || `Could not load ${prefillSource.sourceDocNo}.`);
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSupplier(d.supplier_code || null);
      setReturnAgainst(d.doc_no || null);
      setCurrency(d.currency || 'INR');
      if (d.target_warehouse) setWarehouse(d.target_warehouse);
      setRemarks(d.remarks || '');
      setRows(
        (d.details || []).map((it) => {
          const original = Number(it.qty) || 0;
          const returned = Number(it.qty_returned) || 0;
          const returnable =
            it.remaining_return_qty !== undefined
              ? Math.max(0, Number(it.remaining_return_qty) || 0)
              : Math.max(0, original - returned);
          return {
            id: `prefill-prt-${it.idx || it.id}`,
            purchaseInvoiceDetailId: it.id || null,
            itemCode: it.item_code || '',
            description: it.description || '',
            originalQty: original,
            maxReturnQty: returnable,
            qty: returnable,
            uom: it.uom || 'Nos',
            rate: Number(it.rate) || 0,
            taxRate: Number(it.tax_rate) || 0,
          };
        })
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo, prefillSource]);

  const supplierInvoices = useMemo(() => {
    const base = !supplier ? MOCK_OPEN_PURCHASE_INVOICES : MOCK_OPEN_PURCHASE_INVOICES.filter((inv) => inv.supplier === supplier);
    if (returnAgainst && !base.some((inv) => inv.value === returnAgainst)) {
      return [{ value: returnAgainst, label: returnAgainst, subtitle: 'Linked Purchase Invoice' }, ...base];
    }
    return base;
  }, [supplier, returnAgainst]);

  const totals = useMemo(() => computeDocumentTotals(rows), [rows]);

  const handleSubmit = async (status) => {
    if (!supplier) { setErrorMsg('Please select a Supplier Name before saving.'); return; }
    if (!returnAgainst) { setErrorMsg('Please select the original Purchase Invoice.'); return; }
    const over = rows.find((r) => (Number(r.qty) || 0) > (r.maxReturnQty ?? 0));
    if (over) { setErrorMsg(`Return Qty for ${over.itemCode} cannot exceed returnable qty (${over.maxReturnQty}).`); return; }
    const validRows = rows.filter((r) => (Number(r.qty) || 0) > 0);
    if (validRows.length === 0) { setErrorMsg('Enter a Return Qty greater than 0 for at least one item.'); return; }
    setErrorMsg('');
    setSaving(true);
    const suppObj = supplierOptions.find((s) => s.value === supplier);
    const payload = {
      supplierCode: supplier, supplierName: suppObj?.label || supplier,
      returnAgainst, postingDate, returnReason, currency,
      returnStock, warehouse, remarks, status, items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendPurchaseReturn(editDocNo, payload, cancelReason)
        : await updatePurchaseReturn(editDocNo, payload)
      : await createPurchaseReturn(payload);
    setSaving(false);
    if (!result.ok) { setErrorMsg(result.error || 'Failed to save Purchase Return.'); return; }
    onSave?.(result.data);
  };

  const columns = [
    { key: 'itemCode', label: 'Item Code', minWidth: '150px', render: (row) => <ReadOnlyCell bare size="sm" emphasis="strong" value={row.itemCode} /> },
    { key: 'description', label: 'Description', minWidth: '190px', render: (row) => <ReadOnlyCell bare size="sm" value={row.description} /> },
    { key: 'originalQty', label: 'Original Qty', width: '96px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" value={row.originalQty} /> },
    { key: 'maxReturnQty', label: 'Returnable', width: '92px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" value={row.maxReturnQty} /> },
    { key: 'qty', label: 'Return Qty', required: true, width: '98px', align: 'right', render: (row, idx) => <TextBox size="sm" type="number" min="0" max={row.maxReturnQty} align="right" error={(Number(row.qty) || 0) > (row.maxReturnQty ?? 0)} value={row.qty} onChange={(e) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))} /> },
    { key: 'uom', label: 'UOM', width: '72px', render: (row) => <ReadOnlyCell bare size="sm" value={row.uom} /> },
    { key: 'rate', label: 'Rate', width: '104px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" value={formatMoney(row.rate, currency)} /> },
    { key: 'taxRate', label: 'Tax', width: '84px', render: (row, idx) => <SearchableDropdown size="sm" options={TAX_RATE_OPTIONS} value={row.taxRate} clearable={false} onChange={(val) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, taxRate: Number(val) || 0 } : r)))} /> },
    { key: 'amount', label: 'Debit Amount', width: '126px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney(-computeLineAmounts(row).total, currency)} /> },
    { key: 'actions', label: '', width: '40px', align: 'center', render: (_row, idx) => <ActionButton size="sm" variant="ghost" iconOnly title="Remove row" icon={<Trash2 size={14} />} onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))} /> },
  ];

  const isReviseMode = isEditMode && docStatus === 'Submitted';
  const isLocked = isEditMode && docStatus === 'Cancelled';
  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton variant="secondary" icon={<Save size={15} />} label={isReviseMode ? 'Cancel & Save Draft' : 'Save Draft'} loading={saving} disabled={isLocked} onClick={() => handleSubmit('Draft')} />
      <ActionButton variant="primary" icon={<Send size={15} />} label={isReviseMode ? 'Cancel & Submit Revision' : 'Submit Debit Note'} loading={saving} disabled={isLocked} onClick={() => handleSubmit('Submitted')} />
    </>
  );

  if (loadingDoc) {
    return <div className="erp-empty-workspace">Loading {editDocNo || prefillSource?.sourceDocNo}...</div>;
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise Purchase Return' : isEditMode ? 'Edit Purchase Return' : 'New Purchase Return'}
        subtitle={isReviseMode ? `Original: ${displayDocNo} (will be cancelled on save)` : isEditMode ? `Document: ${displayDocNo}` : `Debit Note · Auto ID: ${displayDocNo}`}
        status={docStatus}
        statusTone={docStatus === 'Submitted' ? 'submitted' : 'warning'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row">
            <AlertCircle size={16} />
            <span>Saving changes to submitted return <strong>{editDocNo}</strong> will cancel it and create a new linked revision (<code>/1</code>, <code>/2</code>, <code>/3</code>).</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: return qty correction..." />
        </div>
      )}

      {isLocked && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>This document is Cancelled and cannot be edited.</span></div>}
      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Return Details" columns={3}>
        <LabelDropdown
          label="Supplier Name"
          required
          options={supplierOptions}
          loading={suppliersLoading}
          value={supplier}
          onChange={(val, opt) => { setSupplier(val); setReturnAgainst(null); setRows([]); if (opt) setCurrency(opt.currency || 'INR'); }}
          placeholder="Select supplier..."
          emptyMessage="No suppliers yet. Click + to add one."
          createNewLabel="New Supplier"
          onCreateNew={(query) => setQuickSupplierQuery(query)}
        />
        <ReadOnlyCell label="Debit Note No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown label="Return Against (Bill)" required options={supplierInvoices} value={returnAgainst} onChange={setReturnAgainst} placeholder="Open via Make Purchase Return..." />

        <LabelTextBox label="Return Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelDropdown label="Return Reason" options={RETURN_REASONS} value={returnReason} clearable={false} onChange={(val) => setReturnReason(val || 'Damaged Goods')} />
        <LabelDropdown label="Currency" options={CURRENCIES} value={currency} clearable={false} onChange={(val) => setCurrency(val || 'INR')} />

        <CheckBox checked={returnStock} onChange={setReturnStock} label="Return Stock (Update Stock)" description="Issue returned items back out to supplier" />
        {returnStock && <LabelDropdown label="Return Warehouse" required options={WAREHOUSES} value={warehouse} onChange={(val) => setWarehouse(val || 'WH-RETURN')} />}
      </FormSection>

      <FormSection
        title="Returned Items"
        description={
          returnAgainst && rows.length > 0 && rows.every((r) => Number(r.maxReturnQty) === 0)
            ? 'All billed quantities on this invoice have already been returned.'
            : 'Pre-filled with remaining returnable quantities. Original bill is never altered.'
        }
      >
        <EditableGrid
          columns={columns}
          rows={rows}
          emptyMessage="Click Make Purchase Return on a submitted bill to load returnable items."
          footerLeft={<span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>Total Return Qty: <strong>{totals.totalQty > 0 ? -totals.totalQty : 0}</strong></span>}
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes & Reason" columns={1}>
          <LabelTextArea label="Debit Note Remarks" rows={4} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FormSection>
        <FormSection title="Debit Note Summary" columns={1}>
          <TotalsSummary
            rows={[
              { label: 'Total Return Quantity', value: totals.totalQty > 0 ? -totals.totalQty : 0 },
              { label: 'Net Reversal Subtotal', value: formatMoney(-totals.netSubtotal, currency) },
              { label: 'Tax Reversal', value: formatMoney(-totals.taxTotal, currency) },
              { label: 'Total Debit Note', value: formatMoney(-totals.grandTotal, currency), emphasis: 'accent', divider: true },
            ]}
          />
        </FormSection>
      </div>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>

      {quickSupplierQuery !== null && (
        <CreateSupplier
          quickMode
          initialName={quickSupplierQuery}
          onCancel={() => setQuickSupplierQuery(null)}
          onSave={(created) => {
            const opt = upsertSupplier(created);
            if (opt) { setSupplier(opt.value); setReturnAgainst(null); setRows([]); setCurrency(opt.currency || 'INR'); }
            setQuickSupplierQuery(null);
          }}
        />
      )}
    </div>
  );
}
