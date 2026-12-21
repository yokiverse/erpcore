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
  MOCK_OPEN_INVOICES,
  getTodayISO,
  formatMoney,
  computeLineAmounts,
  computeDocumentTotals,
} from '../salesMockData.js';
import {
  createSalesReturn,
  updateSalesReturn,
  amendSalesReturn,
  fetchSalesReturnDetail,
  fetchSalesInvoiceDetail,
} from '../../components/sales.js';
import { useCustomers } from '../../customer/useCustomers.js';
import CreateCustomer from '../../customer/create_forms/Create_Customer.jsx';

export default function CreateSalesReturn({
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
  const [returnAgainst, setReturnAgainst] = useState(null);
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [restockInventory, setRestockInventory] = useState(true);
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
    if (editDocNo || !prefillSource?.sourceDocNo) return;
    let active = true;
    fetchSalesInvoiceDetail(prefillSource.sourceDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || `Could not load ${prefillSource.sourceDocNo}.`);
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setReturnAgainst(d.doc_no || null);
      setCurrency(d.currency || 'INR');
      if (d.source_warehouse) setWarehouse(d.source_warehouse);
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
            id: `prefill-sr-${it.idx || it.id}`,
            salesInvoiceDetailId: it.id || null,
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
    return () => {
      active = false;
    };
  }, [editDocNo, prefillSource]);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchSalesReturnDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Sales Return for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setReturnAgainst(d.return_against_no || null);
      setPostingDate(d.posting_date || getTodayISO());
      setRestockInventory(Boolean(d.restock_inventory));
      setWarehouse(d.return_warehouse || 'WH-RETURN');
      setReturnReason(d.return_reason || 'Damaged Goods');
      setCurrency(d.currency || 'INR');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      setRows(
        (d.details || []).map((it) => ({
          id: it.id || `sr-${it.idx}`,
          salesInvoiceDetailId: it.sales_invoice_detail_id || null,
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
    return () => {
      active = false;
    };
  }, [editDocNo]);

  const customerInvoices = useMemo(() => {
    const base = !customer
      ? MOCK_OPEN_INVOICES
      : MOCK_OPEN_INVOICES.filter((inv) => inv.customer === customer);
    if (returnAgainst && !base.some((inv) => inv.value === returnAgainst)) {
      return [
        { value: returnAgainst, label: returnAgainst, subtitle: 'Linked Sales Invoice' },
        ...base,
      ];
    }
    return base;
  }, [customer, returnAgainst]);

  const handleCustomerChange = (val, opt) => {
    setCustomer(val);
    setReturnAgainst(null);
    setRows([]);
    setErrorMsg('');
    if (opt) {
      setCurrency(opt.currency || 'INR');
    }
  };

  const handleReturnAgainstChange = (val) => {
    setReturnAgainst(val);
    setErrorMsg('');
    const inv = MOCK_OPEN_INVOICES.find((x) => x.value === val);
    if (!inv) {
      setRows([]);
      return;
    }
    if (!customer) {
      const cust = customerOptions.find((c) => c.value === inv.customer);
      if (cust) {
        setCustomer(cust.value);
        setCurrency(cust.currency || 'INR');
      }
    }
    setCurrency(inv.currency || 'INR');
    setRows(
      inv.items.map((item, i) => ({
        id: `${inv.value}-ret-${i}`,
        ...item,
        maxReturnQty: Math.max(0, (item.originalQty || 0) - (item.returnedQty || 0)),
      }))
    );
  };

  const handleRowChange = (idx, field, value) => {
    setRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveRow = (idx) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const totals = useMemo(() => computeDocumentTotals(rows), [rows]);

  const handleSubmit = async (status) => {
    if (!customer) {
      setErrorMsg('Please select a Customer Name before saving.');
      return;
    }
    if (!returnAgainst) {
      setErrorMsg('Please select the original Invoice under "Return Against".');
      return;
    }
    const invalidRow = rows.find((r) => (Number(r.qty) || 0) > (r.maxReturnQty ?? 0));
    if (invalidRow) {
      setErrorMsg(
        `Return Qty for ${invalidRow.itemCode} cannot exceed returnable qty (${invalidRow.maxReturnQty}).`
      );
      return;
    }
    const returnedRows = rows.filter((r) => (Number(r.qty) || 0) > 0);
    if (returnedRows.length === 0) {
      setErrorMsg('Enter a Return Qty greater than 0 for at least one item.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const customerObj = customerOptions.find((c) => c.value === customer);
    const payload = {
      customerCode: customer,
      customerName: customerObj?.label || customer,
      returnAgainst,
      postingDate,
      returnReason,
      currency,
      restockInventory,
      warehouse,
      remarks,
      status,
      items: returnedRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendSalesReturn(editDocNo, payload, cancelReason)
        : await updateSalesReturn(editDocNo, payload)
      : await createSalesReturn(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save Sales Return.');
      return;
    }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'itemCode',
      label: 'Item Code',
      minWidth: '150px',
      render: (row) => <ReadOnlyCell bare size="sm" emphasis="strong" value={row.itemCode} />,
    },
    {
      key: 'description',
      label: 'Description',
      minWidth: '190px',
      render: (row) => <ReadOnlyCell bare size="sm" value={row.description} />,
    },
    {
      key: 'originalQty',
      label: 'Original Qty',
      width: '96px',
      align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={row.originalQty} />,
    },
    {
      key: 'maxReturnQty',
      label: 'Returnable',
      width: '92px',
      align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={row.maxReturnQty} />,
    },
    {
      key: 'qty',
      label: 'Return Qty',
      required: true,
      width: '98px',
      align: 'right',
      render: (row, idx) => {
        const isOver = (Number(row.qty) || 0) > (row.maxReturnQty ?? 0);
        return (
          <TextBox
            size="sm"
            type="number"
            min="0"
            max={row.maxReturnQty}
            align="right"
            error={isOver}
            value={row.qty}
            onChange={(e) => handleRowChange(idx, 'qty', e.target.value)}
          />
        );
      },
    },
    {
      key: 'uom',
      label: 'UOM',
      width: '72px',
      render: (row) => <ReadOnlyCell bare size="sm" value={row.uom} />,
    },
    {
      key: 'rate',
      label: 'Rate',
      width: '104px',
      align: 'right',
      render: (row) => (
        <ReadOnlyCell bare size="sm" align="right" value={formatMoney(row.rate, currency)} />
      ),
    },
    {
      key: 'taxRate',
      label: 'Tax',
      width: '84px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={TAX_RATE_OPTIONS}
          value={row.taxRate}
          clearable={false}
          onChange={(val) => handleRowChange(idx, 'taxRate', Number(val) || 0)}
        />
      ),
    },
    {
      key: 'amount',
      label: 'Credit Amount',
      width: '126px',
      align: 'right',
      render: (row) => (
        <ReadOnlyCell
          bare
          size="sm"
          align="right"
          emphasis="strong"
          value={formatMoney(-computeLineAmounts(row).total, currency)}
        />
      ),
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
          onClick={() => handleRemoveRow(idx)}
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
        label={isReviseMode ? 'Cancel & Submit Revision' : 'Submit Credit Note'}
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
            ? 'Revise Sales Return'
            : isEditMode
              ? 'Edit Sales Return'
              : 'New Sales Return'
        }
        subtitle={
          isReviseMode
            ? `Original: ${displayDocNo} (will be cancelled on save)`
            : isEditMode
              ? `Document: ${displayDocNo}`
              : `Credit Note (is_return = 1) · Auto ID: ${displayDocNo}`
        }
        status={docStatus}
        statusTone={
          docStatus === 'Submitted'
            ? 'submitted'
            : docStatus === 'Cancelled'
              ? 'warning'
              : 'warning'
        }
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row">
            <AlertCircle size={16} />
            <span>
              Saving changes to submitted return <strong>{editDocNo}</strong> will cancel it and
              create a new linked revision (<code>/1</code>, <code>/2</code>, <code>/3</code>).
            </span>
          </div>
          <LabelTextBox
            label="Reason for Revision"
            size="sm"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Optional: returned qty correction, reason update..."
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

      <FormSection title="Return Details" columns={3}>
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
        <ReadOnlyCell label="Credit Note No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown
          label="Return Against (Invoice)"
          required
          options={customerInvoices}
          value={returnAgainst}
          onChange={handleReturnAgainstChange}
          placeholder="Select original invoice..."
          emptyMessage="No invoices found for customer"
        />

        <LabelTextBox
          label="Return Date"
          required
          type="date"
          value={postingDate}
          onChange={(e) => setPostingDate(e.target.value)}
        />
        <LabelDropdown
          label="Return Reason"
          options={RETURN_REASONS}
          value={returnReason}
          clearable={false}
          onChange={(val) => setReturnReason(val || 'Damaged Goods')}
        />
        <LabelDropdown
          label="Currency"
          options={CURRENCIES}
          value={currency}
          clearable={false}
          onChange={(val) => setCurrency(val || 'INR')}
        />

        <CheckBox
          checked={restockInventory}
          onChange={setRestockInventory}
          label="Restock Inventory (Update Stock)"
          description="Receive returned items back into warehouse stock"
        />
        {restockInventory && (
          <LabelDropdown
            label="Return Warehouse"
            required
            options={WAREHOUSES}
            value={warehouse}
            onChange={(val) => setWarehouse(val || 'WH-RETURN')}
          />
        )}
      </FormSection>

      <FormSection
        title="Returned Items"
        description={
          returnAgainst && rows.length > 0 && rows.every((r) => Number(r.maxReturnQty) === 0)
            ? 'All invoiced quantities on this invoice have already been returned.'
            : 'Pre-filled with remaining returnable quantities. Original invoice is never altered.'
        }
      >
        <EditableGrid
          columns={columns}
          rows={rows}
          emptyMessage="Select an invoice under Return Against to load returnable items."
          footerLeft={
            <span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>
              Total Return Qty: <strong>{totals.totalQty > 0 ? -totals.totalQty : 0}</strong>
            </span>
          }
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Notes & Reason Details" columns={1}>
          <LabelTextArea
            label="Credit Note Remarks"
            rows={4}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Describe inspection findings, damaged packaging, credit settlement notes..."
          />
        </FormSection>

        <FormSection title="Credit Note Summary" columns={1}>
          <TotalsSummary
            rows={[
              {
                label: 'Total Return Quantity',
                value: totals.totalQty > 0 ? -totals.totalQty : 0,
              },
              {
                label: 'Net Reversal Subtotal',
                value: formatMoney(-totals.netSubtotal, currency),
              },
              { label: 'Tax Reversal', value: formatMoney(-totals.taxTotal, currency) },
              {
                label: 'Total Credit Note',
                value: formatMoney(-totals.grandTotal, currency),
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
