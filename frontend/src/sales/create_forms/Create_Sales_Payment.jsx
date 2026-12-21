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
  RECEIVABLE_ACCOUNTS,
  DEPOSIT_ACCOUNTS,
  MOCK_OPEN_INVOICES,
  getTodayISO,
  formatMoney,
} from '../salesMockData.js';
import {
  createSalesPayment,
  updateSalesPayment,
  amendSalesPayment,
  fetchSalesPaymentDetail,
  fetchSalesOrderDetail,
  fetchSalesDeliveryDetail,
  fetchSalesInvoiceDetail,
} from '../../components/sales.js';
import { useCustomers } from '../../customer/useCustomers.js';
import CreateCustomer from '../../customer/create_forms/Create_Customer.jsx';

export default function CreateSalesPayment({
  onCancel,
  onSave,
  editDocNo = null,
  prefillSource = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;
  const [customer, setCustomer] = useState(null);
  const { customerOptions, loading: customersLoading, upsertCustomer } = useCustomers();
  const [quickCustomerQuery, setQuickCustomerQuery] = useState(null);
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [modeOfPayment, setModeOfPayment] = useState('Bank Transfer');
  const [paidFrom, setPaidFrom] = useState('1200');
  const [paidTo, setPaidTo] = useState('1020');
  const [amountReceived, setAmountReceived] = useState('');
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
    if (editDocNo || !prefillSource?.sourceDocNo) return;
    let active = true;
    const loader =
      prefillSource.sourceType === 'invoice'
        ? fetchSalesInvoiceDetail(prefillSource.sourceDocNo)
        : prefillSource.sourceType === 'delivery'
          ? fetchSalesDeliveryDetail(prefillSource.sourceDocNo)
          : fetchSalesOrderDetail(prefillSource.sourceDocNo);

    loader.then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || `Could not load ${prefillSource.sourceDocNo}.`);
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setCurrency(d.currency || 'INR');
      setPaidFrom(d.currency === 'USD' ? '1210' : '1200');
      const amt =
        prefillSource.sourceType === 'invoice'
          ? Number(d.outstanding_amount ?? d.grand_total) || 0
          : Number(d.grand_total) || 0;
      setAmountReceived(amt > 0 ? String(amt) : '');
      setRemarks(`Payment for ${d.doc_no}`);

      if (prefillSource.sourceType === 'invoice') {
        setAllocations([
          {
            id: `prefill-sp-${d.doc_no}`,
            referenceType: 'Sales Invoice',
            invoiceNo: d.doc_no,
            dueDate: d.due_date || '—',
            totalAmount: Number(d.grand_total) || 0,
            outstandingAmount: amt,
            allocatedAmount: amt > 0 ? String(amt) : '',
          },
        ]);
      }
      setLoadingDoc(false);
    });
    return () => {
      active = false;
    };
  }, [editDocNo, prefillSource]);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchSalesPaymentDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Sales Payment for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setPostingDate(d.posting_date || getTodayISO());
      setModeOfPayment(d.mode_of_payment || 'Bank Transfer');
      setPaidFrom(d.paid_from_account || '1200');
      setPaidTo(d.paid_to_account || '1020');
      setAmountReceived(Number(d.amount_received) > 0 ? String(d.amount_received) : '');
      setCurrency(d.currency || 'INR');
      setReferenceNo(d.reference_no || '');
      setReferenceDate(d.reference_date || '');
      setWriteOffAmount(Number(d.write_off_amount) > 0 ? String(d.write_off_amount) : '');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      setAllocations(
        (d.details || []).map((it) => ({
          id: it.id || `sp-${it.idx}`,
          referenceType: it.reference_type || 'Sales Invoice',
          invoiceNo: it.reference_doc_no || '',
          dueDate: it.due_date || '—',
          totalAmount: Number(it.total_amount) || 0,
          outstandingAmount: Number(it.outstanding_amount) || 0,
          allocatedAmount: Number(it.allocated_amount) > 0 ? String(it.allocated_amount) : '',
        }))
      );
      setLoadingDoc(false);
    });
    return () => {
      active = false;
    };
  }, [editDocNo]);

  const customerInvoices = useMemo(() => {
    const base = !customer
      ? MOCK_OPEN_INVOICES
      : MOCK_OPEN_INVOICES.filter((inv) => inv.customer === customer);
    const extras = allocations
      .filter((a) => a.invoiceNo && !base.some((b) => b.value === a.invoiceNo))
      .map((a) => ({
        value: a.invoiceNo,
        label: a.invoiceNo,
        subtitle: `Outstanding ${formatMoney(a.outstandingAmount, currency)}`,
      }));
    return extras.length > 0 ? [...extras, ...base] : base;
  }, [customer, allocations, currency]);

  const handleCustomerChange = (val, opt) => {
    setCustomer(val);
    setErrorMsg('');
    if (opt) {
      setCurrency(opt.currency || 'INR');
      setPaidFrom(opt.currency === 'USD' ? '1210' : '1200');
      const openInvs = MOCK_OPEN_INVOICES.filter((inv) => inv.customer === val);
      setAllocations(
        openInvs.map((inv) => ({
          id: inv.value,
          referenceType: 'Sales Invoice',
          invoiceNo: inv.value,
          dueDate: inv.dueDate,
          totalAmount: inv.totalAmount,
          outstandingAmount: inv.outstandingAmount,
          allocatedAmount: '',
        }))
      );
    } else {
      setAllocations([]);
    }
  };

  const handleAllocationChange = (idx, field, value) => {
    setAllocations((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'invoiceNo') {
          const inv = MOCK_OPEN_INVOICES.find((x) => x.value === value);
          if (!inv) return { ...row, invoiceNo: value || '' };
          return {
            ...row,
            invoiceNo: inv.value,
            dueDate: inv.dueDate,
            totalAmount: inv.totalAmount,
            outstandingAmount: inv.outstandingAmount,
            allocatedAmount: '',
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const handleAddAllocationRow = () => {
    setAllocations((prev) => [
      ...prev,
      {
        id: `alloc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        referenceType: 'Sales Invoice',
        invoiceNo: '',
        dueDate: '—',
        totalAmount: 0,
        outstandingAmount: 0,
        allocatedAmount: '',
      },
    ]);
  };

  const handleRemoveAllocationRow = (idx) => {
    setAllocations((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAutoAllocate = () => {
    let remaining = Number(amountReceived) || 0;
    if (remaining <= 0) {
      setErrorMsg('Enter Amount Received first to auto-allocate across invoices.');
      return;
    }
    setErrorMsg('');
    setAllocations((prev) =>
      prev.map((row) => {
        const out = Number(row.outstandingAmount) || 0;
        const alloc = Math.min(remaining, out);
        remaining = Math.max(0, remaining - alloc);
        return { ...row, allocatedAmount: alloc > 0 ? alloc : '' };
      })
    );
  };

  const totalAllocated = useMemo(
    () => allocations.reduce((sum, r) => sum + (Number(r.allocatedAmount) || 0), 0),
    [allocations]
  );
  const receivedNum = Number(amountReceived) || 0;
  const writeOffNum = Number(writeOffAmount) || 0;
  const unallocatedAmount = receivedNum - totalAllocated - writeOffNum;

  const handleSubmit = async (status) => {
    if (!customer) {
      setErrorMsg('Please select a Customer Name before saving.');
      return;
    }
    if (receivedNum <= 0) {
      setErrorMsg('Amount Received must be greater than 0.');
      return;
    }
    const overAllocated = allocations.find(
      (r) => (Number(r.allocatedAmount) || 0) > (Number(r.outstandingAmount) || 0)
    );
    if (overAllocated) {
      setErrorMsg(
        `Allocated amount exceeds outstanding balance on ${overAllocated.invoiceNo || 'an invoice'}.`
      );
      return;
    }
    if (unallocatedAmount < 0) {
      setErrorMsg('Total allocated + write-off cannot exceed Amount Received.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const customerObj = customerOptions.find((c) => c.value === customer);
    const payload = {
      customerCode: customer,
      customerName: customerObj?.label || customer,
      postingDate,
      modeOfPayment,
      currency,
      paidFrom,
      paidTo,
      amountReceived: receivedNum,
      referenceNo,
      referenceDate,
      writeOffAmount: writeOffNum,
      remarks,
      status,
      allocations,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendSalesPayment(editDocNo, payload, cancelReason)
        : await updateSalesPayment(editDocNo, payload)
      : await createSalesPayment(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save Sales Payment.');
      return;
    }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'referenceType',
      label: 'Type',
      width: '120px',
      render: (row) => <ReadOnlyCell bare size="sm" value={row.referenceType} />,
    },
    {
      key: 'invoiceNo',
      label: 'Invoice No',
      required: true,
      minWidth: '200px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={customerInvoices}
          value={row.invoiceNo || null}
          onChange={(val) => handleAllocationChange(idx, 'invoiceNo', val)}
          placeholder="Select invoice..."
          emptyMessage="No open invoices for customer"
        />
      ),
    },
    {
      key: 'dueDate',
      label: 'Due Date',
      width: '112px',
      render: (row) => <ReadOnlyCell bare size="sm" value={row.dueDate} />,
    },
    {
      key: 'totalAmount',
      label: 'Total Amount',
      width: '130px',
      align: 'right',
      render: (row) => (
        <ReadOnlyCell
          bare
          size="sm"
          align="right"
          value={formatMoney(row.totalAmount, currency)}
        />
      ),
    },
    {
      key: 'outstandingAmount',
      label: 'Outstanding',
      width: '130px',
      align: 'right',
      render: (row) => (
        <ReadOnlyCell
          bare
          size="sm"
          align="right"
          emphasis="strong"
          value={formatMoney(row.outstandingAmount, currency)}
        />
      ),
    },
    {
      key: 'allocatedAmount',
      label: 'Allocate',
      width: '130px',
      align: 'right',
      render: (row, idx) => {
        const isOver = (Number(row.allocatedAmount) || 0) > (Number(row.outstandingAmount) || 0);
        return (
          <TextBox
            size="sm"
            type="number"
            min="0"
            align="right"
            error={isOver}
            value={row.allocatedAmount}
            onChange={(e) => handleAllocationChange(idx, 'allocatedAmount', e.target.value)}
            placeholder="0.00"
          />
        );
      },
    },
    {
      key: 'actions',
      label: '',
      width: '40px',
      align: 'center',
      render: (_row, idx) => (
        <ActionButton
          size="sm"
          variant="ghost"
          iconOnly
          title="Remove row"
          icon={<Trash2 size={14} />}
          onClick={() => handleRemoveAllocationRow(idx)}
        />
      ),
    },
  ];

  const isReviseMode = isEditMode && docStatus === 'Submitted';
  const isLocked = isEditMode && docStatus === 'Cancelled';

  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton
        variant="secondary"
        icon={<Save size={15} />}
        label={isReviseMode ? 'Cancel & Save Draft' : 'Save Draft'}
        loading={saving}
        disabled={isLocked}
        onClick={() => handleSubmit('Draft')}
      />
      <ActionButton
        variant="primary"
        icon={<Send size={15} />}
        label={isReviseMode ? 'Cancel & Submit Revision' : 'Submit'}
        loading={saving}
        disabled={isLocked}
        onClick={() => handleSubmit('Submitted')}
      />
    </>
  );

  if (loadingDoc) {
    return (
      <div className="erp-empty-workspace">
        Loading {editDocNo || prefillSource?.sourceDocNo}...
      </div>
    );
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={
          isReviseMode
            ? 'Revise Sales Payment'
            : isEditMode
              ? 'Edit Sales Payment'
              : 'New Sales Payment'
        }
        subtitle={
          isReviseMode
            ? `Original: ${displayDocNo} (restores invoice balances & cancels)`
            : isEditMode
              ? `Document: ${displayDocNo}`
              : `Payment Entry · Auto ID: ${displayDocNo}`
        }
        status={docStatus}
        statusTone={
          docStatus === 'Submitted'
            ? 'submitted'
            : docStatus === 'Cancelled'
              ? 'warning'
              : 'draft'
        }
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row">
            <AlertCircle size={16} />
            <span>
              Saving changes to submitted payment <strong>{editDocNo}</strong> will restore linked
              invoice balances, cancel it, and create a new linked revision (<code>/1</code>,{' '}
              <code>/2</code>, <code>/3</code>).
            </span>
          </div>
          <LabelTextBox
            label="Reason for Revision"
            size="sm"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Optional: amount correction, reference update..."
          />
        </div>
      )}

      {isLocked && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>This document is Cancelled and cannot be edited.</span>
        </div>
      )}

      {errorMsg && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      <FormSection title="Payment Details" columns={3}>
        <LabelDropdown
          label="Customer Name"
          required
          options={customerOptions}
          loading={customersLoading}
          value={customer}
          onChange={handleCustomerChange}
          placeholder="Select customer..."
          searchPlaceholder="Search customer..."
          emptyMessage="No customers yet. Click + to add one."
          createNewLabel="New Customer"
          onCreateNew={(query) => setQuickCustomerQuery(query)}
        />
        <ReadOnlyCell label="Payment Entry No" value={displayDocNo} emphasis="strong" />
        <ReadOnlyCell label="Payment Type" value="Receive" emphasis="accent" />

        <LabelTextBox
          label="Posting Date"
          required
          type="date"
          value={postingDate}
          onChange={(e) => setPostingDate(e.target.value)}
        />
        <LabelDropdown
          label="Mode of Payment"
          required
          options={MODES_OF_PAYMENT}
          value={modeOfPayment}
          clearable={false}
          onChange={(val) => {
            const next = val || 'Bank Transfer';
            setModeOfPayment(next);
            if (next === 'Cash') setPaidTo('1010');
            else if (paidTo === '1010') setPaidTo('1020');
          }}
        />
        <LabelDropdown
          label="Currency"
          options={CURRENCIES}
          value={currency}
          clearable={false}
          onChange={(val) => setCurrency(val || 'INR')}
        />

        <LabelDropdown
          label="Paid From (Receivable Account)"
          required
          options={RECEIVABLE_ACCOUNTS}
          value={paidFrom}
          clearable={false}
          onChange={(val) => setPaidFrom(val || '1200')}
        />
        <LabelDropdown
          label="Paid To (Cash / Bank Account)"
          required
          options={DEPOSIT_ACCOUNTS}
          value={paidTo}
          clearable={false}
          onChange={(val) => setPaidTo(val || '1020')}
        />
        <LabelTextBox
          label="Amount Received"
          required
          type="number"
          min="0"
          align="right"
          value={amountReceived}
          onChange={(e) => setAmountReceived(e.target.value)}
          placeholder="0.00"
        />

        <LabelTextBox
          label="Reference / UTR / Cheque No"
          value={referenceNo}
          onChange={(e) => setReferenceNo(e.target.value)}
          placeholder="Bank txn or cheque number"
        />
        <LabelTextBox
          label="Reference Date"
          type="date"
          value={referenceDate}
          onChange={(e) => setReferenceDate(e.target.value)}
        />
      </FormSection>

      <FormSection
        title="Invoice Allocation"
        description="Open invoices load automatically when a customer is selected."
        headerRight={
          <ActionButton
            size="sm"
            variant="secondary"
            icon={<Wand2 size={14} />}
            label="Auto-Allocate"
            onClick={handleAutoAllocate}
          />
        }
      >
        <EditableGrid
          columns={columns}
          rows={allocations}
          onAddRow={handleAddAllocationRow}
          addRowLabel="Add Invoice Row"
          emptyMessage="Select a customer to load open invoices, or click Add Invoice Row."
          footerLeft={
            <span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>
              Total Allocated: <strong>{formatMoney(totalAllocated, currency)}</strong>
            </span>
          }
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Remarks" columns={1}>
          <LabelTextArea
            label="Notes / Payment Remarks"
            rows={4}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Receipt note, bank branch, settlement details..."
          />
        </FormSection>

        <FormSection title="Allocation Summary" columns={1}>
          <LabelTextBox
            label="Deduction / Write-Off"
            size="sm"
            type="number"
            min="0"
            align="right"
            value={writeOffAmount}
            onChange={(e) => setWriteOffAmount(e.target.value)}
            placeholder="0.00"
          />

          <TotalsSummary
            rows={[
              { label: 'Amount Received', value: formatMoney(receivedNum, currency) },
              { label: 'Total Allocated', value: formatMoney(totalAllocated, currency) },
              { label: 'Deduction / Write-Off', value: formatMoney(writeOffNum, currency) },
              {
                label: 'Unallocated / Advance',
                value: formatMoney(unallocatedAmount, currency),
                emphasis: 'accent',
                divider: true,
              },
            ]}
          />
        </FormSection>
      </div>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>

      {quickCustomerQuery !== null && (
        <CreateCustomer
          quickMode
          initialName={quickCustomerQuery}
          onCancel={() => setQuickCustomerQuery(null)}
          onSave={(created) => {
            const opt = upsertCustomer(created);
            if (opt) handleCustomerChange(opt.value, opt);
            setQuickCustomerQuery(null);
          }}
        />
      )}
    </div>
  );
}
