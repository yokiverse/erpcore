import { useEffect, useMemo, useState } from 'react';
import { Trash2, Save, Send, AlertCircle, Wand2 } from 'lucide-react';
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
  CURRENCIES,
  MODES_OF_PAYMENT,
  PAYABLE_ACCOUNTS,
  DEPOSIT_ACCOUNTS,
  MOCK_OPEN_PURCHASE_INVOICES,
  getTodayISO,
  formatMoney,
} from '../purchaseMockData.js';
import {
  createPurchasePayment,
  updatePurchasePayment,
  amendPurchasePayment,
  fetchPurchasePaymentDetail,
  fetchPurchaseOrderDetail,
  fetchPurchaseReceiptDetail,
  fetchPurchaseInvoiceDetail,
} from '../../components/purchase.js';
import { useSuppliers } from '../../supplier/useSuppliers.js';
import CreateSupplier from '../../supplier/create_forms/Create_Supplier.jsx';

export default function CreatePurchasePayment({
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
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [modeOfPayment, setModeOfPayment] = useState('Bank Transfer');
  const [paidFrom, setPaidFrom] = useState('1020');
  const [paidTo, setPaidTo] = useState('2010');
  const [amountPaid, setAmountPaid] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [referenceNo, setReferenceNo] = useState('');
  const [referenceDate, setReferenceDate] = useState('');
  const [writeOffAmount, setWriteOffAmount] = useState('');
  const [remarks, setRemarks] = useState('');

  const [allocations, setAllocations] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo || prefillSource?.sourceDocNo));
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchPurchasePaymentDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Purchase Payment for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSupplier(d.supplier_code || null);
      setPostingDate(d.posting_date || getTodayISO());
      setModeOfPayment(d.mode_of_payment || 'Bank Transfer');
      setPaidFrom(d.paid_from_account || '1020');
      setPaidTo(d.paid_to_account || '2010');
      setAmountPaid(Number(d.amount_paid) > 0 ? String(d.amount_paid) : '');
      setCurrency(d.currency || 'INR');
      setReferenceNo(d.reference_no || '');
      setReferenceDate(d.reference_date || '');
      setWriteOffAmount(Number(d.write_off_amount) > 0 ? String(d.write_off_amount) : '');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      setAllocations(
        (d.details || []).map((it) => ({
          id: it.id || `pp-${it.idx}`,
          referenceType: it.reference_type || 'Purchase Invoice',
          invoiceNo: it.reference_doc_no || '',
          dueDate: it.due_date || '—',
          totalAmount: Number(it.total_amount) || 0,
          outstandingAmount: Number(it.outstanding_amount) || 0,
          allocatedAmount: Number(it.allocated_amount) > 0 ? String(it.allocated_amount) : '',
        }))
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  useEffect(() => {
    if (editDocNo || !prefillSource?.sourceDocNo) return;
    let active = true;
    const loader =
      prefillSource.sourceType === 'invoice'
        ? fetchPurchaseInvoiceDetail(prefillSource.sourceDocNo)
        : prefillSource.sourceType === 'receipt'
          ? fetchPurchaseReceiptDetail(prefillSource.sourceDocNo)
          : fetchPurchaseOrderDetail(prefillSource.sourceDocNo);

    loader.then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || `Could not load ${prefillSource.sourceDocNo}.`);
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSupplier(d.supplier_code || null);
      setCurrency(d.currency || 'INR');
      setPaidTo(d.currency === 'USD' ? '2020' : '2010');
      const amt = prefillSource.sourceType === 'invoice' ? Number(d.outstanding_amount ?? d.grand_total) || 0 : Number(d.grand_total) || 0;
      setAmountPaid(amt > 0 ? String(amt) : '');
      setRemarks(`Payment for ${d.doc_no}`);
      if (prefillSource.sourceType === 'invoice') {
        setAllocations([{
          id: `prefill-pp-${d.doc_no}`,
          referenceType: 'Purchase Invoice',
          invoiceNo: d.doc_no,
          dueDate: d.due_date || '—',
          totalAmount: Number(d.grand_total) || 0,
          outstandingAmount: amt,
          allocatedAmount: amt > 0 ? String(amt) : '',
        }]);
      }
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo, prefillSource]);

  const supplierInvoices = useMemo(() => {
    const base = !supplier ? MOCK_OPEN_PURCHASE_INVOICES : MOCK_OPEN_PURCHASE_INVOICES.filter((inv) => inv.supplier === supplier);
    const extras = allocations
      .filter((a) => a.invoiceNo && !base.some((b) => b.value === a.invoiceNo))
      .map((a) => ({ value: a.invoiceNo, label: a.invoiceNo, subtitle: `Outstanding ${formatMoney(a.outstandingAmount, currency)}` }));
    return extras.length > 0 ? [...extras, ...base] : base;
  }, [supplier, allocations, currency]);

  const totalAllocated = useMemo(() => allocations.reduce((s, r) => s + (Number(r.allocatedAmount) || 0), 0), [allocations]);
  const paidNum = Number(amountPaid) || 0;
  const writeOffNum = Number(writeOffAmount) || 0;
  const unallocatedAmount = paidNum - totalAllocated - writeOffNum;

  const handleAutoAllocate = () => {
    let rem = paidNum;
    if (rem <= 0) { setErrorMsg('Enter Amount Paid first to auto-allocate.'); return; }
    setErrorMsg('');
    setAllocations((prev) =>
      prev.map((row) => {
        const alloc = Math.min(rem, Number(row.outstandingAmount) || 0);
        rem = Math.max(0, rem - alloc);
        return { ...row, allocatedAmount: alloc > 0 ? alloc : '' };
      })
    );
  };

  const handleSubmit = async (status) => {
    if (!supplier) { setErrorMsg('Please select a Supplier Name before saving.'); return; }
    if (paidNum <= 0) { setErrorMsg('Amount Paid must be greater than 0.'); return; }
    if (unallocatedAmount < 0) { setErrorMsg('Total allocated + write-off cannot exceed Amount Paid.'); return; }
    setErrorMsg('');
    setSaving(true);
    const suppObj = supplierOptions.find((s) => s.value === supplier);
    const payload = {
      supplierCode: supplier, supplierName: suppObj?.label || supplier,
      postingDate, modeOfPayment, currency, paidFrom, paidTo,
      amountPaid: paidNum, referenceNo, referenceDate,
      writeOffAmount: writeOffNum, remarks, status, allocations,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendPurchasePayment(editDocNo, payload, cancelReason)
        : await updatePurchasePayment(editDocNo, payload)
      : await createPurchasePayment(payload);
    setSaving(false);
    if (!result.ok) { setErrorMsg(result.error || 'Failed to save Purchase Payment.'); return; }
    onSave?.(result.data);
  };

  const columns = [
    { key: 'referenceType', label: 'Type', width: '130px', render: (row) => <ReadOnlyCell bare size="sm" value={row.referenceType} /> },
    { key: 'invoiceNo', label: 'Bill No', required: true, minWidth: '200px', render: (row, idx) => <SearchableDropdown size="sm" options={supplierInvoices} value={row.invoiceNo || null} onChange={(val) => setAllocations((prev) => prev.map((r, i) => (i === idx ? { ...r, invoiceNo: val || '' } : r)))} placeholder="Select bill..." /> },
    { key: 'dueDate', label: 'Due Date', width: '112px', render: (row) => <ReadOnlyCell bare size="sm" value={row.dueDate} /> },
    { key: 'totalAmount', label: 'Total Amount', width: '130px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" value={formatMoney(row.totalAmount, currency)} /> },
    { key: 'outstandingAmount', label: 'Outstanding', width: '130px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney(row.outstandingAmount, currency)} /> },
    { key: 'allocatedAmount', label: 'Allocate', width: '130px', align: 'right', render: (row, idx) => <TextBox size="sm" type="number" min="0" align="right" error={(Number(row.allocatedAmount) || 0) > (Number(row.outstandingAmount) || 0)} value={row.allocatedAmount} onChange={(e) => setAllocations((prev) => prev.map((r, i) => (i === idx ? { ...r, allocatedAmount: e.target.value } : r)))} placeholder="0.00" /> },
    { key: 'actions', label: '', width: '40px', align: 'center', render: (_row, idx) => <ActionButton size="sm" variant="ghost" iconOnly title="Remove row" icon={<Trash2 size={14} />} onClick={() => setAllocations((prev) => prev.filter((_, i) => i !== idx))} /> },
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
    return <div className="erp-empty-workspace">Loading {editDocNo || prefillSource?.sourceDocNo}...</div>;
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise Purchase Payment' : isEditMode ? 'Edit Purchase Payment' : 'New Purchase Payment'}
        subtitle={isReviseMode ? `Original: ${displayDocNo} (restores bill balances & cancels)` : isEditMode ? `Document: ${displayDocNo}` : `Auto ID: ${displayDocNo}`}
        status={docStatus}
        statusTone={docStatus === 'Submitted' ? 'submitted' : docStatus === 'Cancelled' ? 'warning' : 'draft'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row">
            <AlertCircle size={16} />
            <span>Saving changes to submitted payment <strong>{editDocNo}</strong> will restore bill balances, cancel it, and create a new linked revision (<code>/1</code>, <code>/2</code>, <code>/3</code>).</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: amount or UTR correction..." />
        </div>
      )}

      {isLocked && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>This document is Cancelled and cannot be edited.</span></div>}
      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Payment Details" columns={3}>
        <LabelDropdown
          label="Supplier Name"
          required
          options={supplierOptions}
          loading={suppliersLoading}
          value={supplier}
          onChange={(val, opt) => { setSupplier(val); setErrorMsg(''); if (opt) { setCurrency(opt.currency || 'INR'); setPaidTo(opt.currency === 'USD' ? '2020' : '2010'); } }}
          placeholder="Select supplier..."
          emptyMessage="No suppliers yet. Click + to add one."
          createNewLabel="New Supplier"
          onCreateNew={(query) => setQuickSupplierQuery(query)}
        />
        <ReadOnlyCell label="Payment No" value={displayDocNo} emphasis="strong" />
        <ReadOnlyCell label="Payment Type" value="Pay" emphasis="accent" />

        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelDropdown label="Mode of Payment" required options={MODES_OF_PAYMENT} value={modeOfPayment} clearable={false} onChange={(val) => { const n = val || 'Bank Transfer'; setModeOfPayment(n); if (n === 'Cash') setPaidFrom('1010'); else if (paidFrom === '1010') setPaidFrom('1020'); }} />
        <LabelDropdown label="Currency" options={CURRENCIES} value={currency} clearable={false} onChange={(val) => setCurrency(val || 'INR')} />

        <LabelDropdown label="Paid From (Cash / Bank)" required options={DEPOSIT_ACCOUNTS} value={paidFrom} clearable={false} onChange={(val) => setPaidFrom(val || '1020')} />
        <LabelDropdown label="Paid To (Payable Account)" required options={PAYABLE_ACCOUNTS} value={paidTo} clearable={false} onChange={(val) => setPaidTo(val || '2010')} />
        <LabelTextBox label="Amount Paid" required type="number" min="0" align="right" value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} placeholder="0.00" />

        <LabelTextBox label="Reference / UTR / Cheque No" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} />
        <LabelTextBox label="Reference Date" type="date" value={referenceDate} onChange={(e) => setReferenceDate(e.target.value)} />
      </FormSection>

      <FormSection
        title="Bill Allocation"
        description="Allocate payment across open supplier bills."
        headerRight={<ActionButton size="sm" variant="secondary" icon={<Wand2 size={14} />} label="Auto-Allocate" onClick={handleAutoAllocate} />}
      >
        <EditableGrid
          columns={columns}
          rows={allocations}
          onAddRow={() => setAllocations((prev) => [...prev, { id: `alloc-${Date.now()}`, referenceType: 'Purchase Invoice', invoiceNo: '', dueDate: '—', totalAmount: 0, outstandingAmount: 0, allocatedAmount: '' }])}
          addRowLabel="Add Bill Row"
          emptyMessage="Click Make Purchase Payment on a submitted bill, or add a row manually."
          footerLeft={<span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>Total Allocated: <strong>{formatMoney(totalAllocated, currency)}</strong></span>}
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Remarks" columns={1}>
          <LabelTextArea label="Payment Notes" rows={4} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FormSection>
        <FormSection title="Allocation Summary" columns={1}>
          <LabelTextBox label="Deduction / Write-Off" size="sm" type="number" min="0" align="right" value={writeOffAmount} onChange={(e) => setWriteOffAmount(e.target.value)} placeholder="0.00" />
          <TotalsSummary
            rows={[
              { label: 'Amount Paid', value: formatMoney(paidNum, currency) },
              { label: 'Total Allocated', value: formatMoney(totalAllocated, currency) },
              { label: 'Write-Off', value: formatMoney(writeOffNum, currency) },
              { label: 'Unallocated / Advance', value: formatMoney(unallocatedAmount, currency), emphasis: 'accent', divider: true },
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
            if (opt) { setSupplier(opt.value); setCurrency(opt.currency || 'INR'); setPaidTo(opt.currency === 'USD' ? '2020' : '2010'); }
            setQuickSupplierQuery(null);
          }}
        />
      )}
    </div>
  );
}
