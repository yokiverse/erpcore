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
  PAYMENT_TERMS,
  UOM_OPTIONS,
  TAX_RATE_OPTIONS,
  RECEIVABLE_ACCOUNTS,
  INCOME_ACCOUNTS,
  MOCK_OPEN_ORDERS,
  getTodayISO,
  getDueDateFromTerms,
  formatMoney,
  makeEmptyItemRow,
  computeLineAmounts,
  computeDocumentTotals,
} from '../salesMockData.js';
import { useInventoryItems } from '../../inventory/useInventoryItems.js';
import CreateItems from '../../inventory/create_forms/Create_Items.jsx';
import { useCustomers } from '../../customer/useCustomers.js';
import CreateCustomer from '../../customer/create_forms/Create_Customer.jsx';
import {
  createSalesInvoice,
  updateSalesInvoice,
  amendSalesInvoice,
  fetchSalesInvoiceDetail,
  fetchSalesOrderDetail,
  fetchSalesDeliveryDetail,
} from '../../components/sales.js';

export default function CreateSalesInvoice({
  onCancel,
  onSave,
  editDocNo = null,
  prefillSource = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;
  const [customer, setCustomer] = useState(null);
  const [referenceOrder, setReferenceOrder] = useState(null);
  const [referenceDelivery, setReferenceDelivery] = useState(null);
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [dueDate, setDueDate] = useState(() => getDueDateFromTerms(getTodayISO(), 'Net 30'));
  const [updateStock, setUpdateStock] = useState(false);
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [warehouse, setWarehouse] = useState('WH-MAIN');
  const [currency, setCurrency] = useState('INR');
  const [debitTo, setDebitTo] = useState('1200');
  const [poNo, setPoNo] = useState('');
  const [poDate, setPoDate] = useState('');

  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [terms, setTerms] = useState('');
  const [remarks, setRemarks] = useState('');

  const [applyDiscountOn, setApplyDiscountOn] = useState('Grand Total');
  const [additionalDiscountPct, setAdditionalDiscountPct] = useState('');
  const [additionalDiscountAmt, setAdditionalDiscountAmt] = useState('');

  const [rows, setRows] = useState(() => [makeEmptyItemRow('WH-MAIN')]);
  const { itemOptions, loading: itemsLoading, upsertItem } = useInventoryItems('selling');
  const { customerOptions, loading: customersLoading, upsertCustomer } = useCustomers();
  const [quickItemState, setQuickItemState] = useState(null);
  const [quickCustomerQuery, setQuickCustomerQuery] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo || prefillSource?.sourceDocNo));
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (editDocNo || !prefillSource?.sourceDocNo) return;
    let active = true;
    const loader =
      prefillSource.sourceType === 'delivery'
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
      const isFromDelivery = prefillSource.sourceType === 'delivery';
      setCustomer(d.customer_code || null);
      setReferenceOrder(isFromDelivery ? d.against_order_no || null : d.doc_no || null);
      setReferenceDelivery(isFromDelivery ? d.doc_no || null : null);
      const nextTerms = d.payment_terms || 'Net 30';
      setPaymentTerms(nextTerms);
      setDueDate(getDueDateFromTerms(getTodayISO(), nextTerms));
      setWarehouse(d.source_warehouse || d.warehouse || 'WH-MAIN');
      setCurrency(d.currency || 'INR');
      setDebitTo(d.currency === 'USD' ? '1210' : '1200');
      setPoNo(d.po_no || '');
      setPoDate(d.po_date || '');
      setBillingAddress(d.billing_address || '');
      setShippingAddress(d.shipping_address || '');
      setTerms(d.terms || '');
      setRemarks(d.remarks || '');
      if (d.apply_discount_on) setApplyDiscountOn(d.apply_discount_on);
      if (Number(d.additional_discount_pct) > 0) {
        setAdditionalDiscountPct(String(d.additional_discount_pct));
      }
      if (Number(d.additional_discount_amt) > 0) {
        setAdditionalDiscountAmt(String(d.additional_discount_amt));
      }
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => {
              const delivered = Number(it.delivered_qty ?? it.qty) || 0;
              const invoiced = Number(it.qty_invoiced) || 0;
              const remaining = isFromDelivery
                ? it.remaining_qty !== undefined
                  ? Math.max(0, Number(it.remaining_qty) || 0)
                  : Math.max(0, delivered - invoiced)
                : delivered;
              return {
                id: `prefill-si-${it.idx || it.id}`,
                salesDeliveryDetailId: isFromDelivery ? it.id || null : null,
                itemCode: it.item_code || '',
                description: it.description || '',
                pendingInvoiceQty: isFromDelivery ? remaining : undefined,
                qty: remaining,
                uom: it.uom || 'Nos',
                rate: Number(it.rate) || 0,
                discountPct: Number(it.discount_pct) || 0,
                taxRate: Number(it.tax_rate) || 0,
                incomeAccount: it.income_account || '4010',
                warehouse: it.warehouse || d.source_warehouse || d.warehouse || 'WH-MAIN',
              };
            })
          : [makeEmptyItemRow(d.source_warehouse || d.warehouse || 'WH-MAIN')]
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
    fetchSalesInvoiceDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Sales Invoice for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setReferenceOrder(d.reference_order_no || null);
      setReferenceDelivery(d.reference_delivery_no || null);
      setPostingDate(d.posting_date || getTodayISO());
      setPaymentTerms(d.payment_terms || 'Net 30');
      setDueDate(d.due_date || getTodayISO());
      setUpdateStock(Boolean(d.update_stock));
      setTaxInclusive(Boolean(d.tax_inclusive));
      setWarehouse(d.source_warehouse || 'WH-MAIN');
      setCurrency(d.currency || 'INR');
      setDebitTo(d.debit_to_account || '1200');
      setPoNo(d.po_no || '');
      setPoDate(d.po_date || '');
      setBillingAddress(d.billing_address || '');
      setShippingAddress(d.shipping_address || '');
      setTerms(d.terms || '');
      setRemarks(d.remarks || '');
      setApplyDiscountOn(d.apply_discount_on || 'Grand Total');
      setAdditionalDiscountPct(Number(d.additional_discount_pct) > 0 ? String(d.additional_discount_pct) : '');
      setAdditionalDiscountAmt(Number(d.additional_discount_amt) > 0 ? String(d.additional_discount_amt) : '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `si-${it.idx}`,
              salesDeliveryDetailId: it.sales_delivery_detail_id || null,
              itemCode: it.item_code || '',
              description: it.description || '',
              qty: Number(it.qty) || 0,
              uom: it.uom || 'Nos',
              rate: Number(it.rate) || 0,
              discountPct: Number(it.discount_pct) || 0,
              taxRate: Number(it.tax_rate) || 0,
              incomeAccount: it.income_account || '4010',
              warehouse: it.warehouse || d.source_warehouse || 'WH-MAIN',
            }))
          : [makeEmptyItemRow(d.source_warehouse || 'WH-MAIN')]
      );
      setLoadingDoc(false);
    });
    return () => {
      active = false;
    };
  }, [editDocNo]);

  const customerOrders = useMemo(() => {
    const base = !customer
      ? MOCK_OPEN_ORDERS
      : MOCK_OPEN_ORDERS.filter((o) => o.customer === customer);
    if (referenceOrder && !base.some((o) => o.value === referenceOrder)) {
      return [
        { value: referenceOrder, label: referenceOrder, subtitle: 'Linked Source Document' },
        ...base,
      ];
    }
    return base;
  }, [customer, referenceOrder]);

  const handleCustomerChange = (val, opt) => {
    setCustomer(val);
    setReferenceOrder(null);
    setErrorMsg('');
    if (opt) {
      const nextTerms = opt.paymentTerms || 'Net 30';
      setCurrency(opt.currency || 'INR');
      setPaymentTerms(nextTerms);
      setDueDate(getDueDateFromTerms(postingDate, nextTerms));
      setBillingAddress(opt.billingAddress || '');
      setShippingAddress(opt.shippingAddress || '');
      setDebitTo(opt.currency === 'USD' ? '1210' : '1200');
    } else {
      setBillingAddress('');
      setShippingAddress('');
    }
  };

  const handleOrderPull = (val) => {
    setReferenceOrder(val);
    const order = MOCK_OPEN_ORDERS.find((o) => o.value === val);
    if (!order) return;
    if (!customer) {
      const cust = customerOptions.find((c) => c.value === order.customer);
      if (cust) handleCustomerChange(cust.value, cust);
    }
    setCurrency(order.currency || 'INR');
    setWarehouse(order.warehouse || 'WH-MAIN');
    setRows(
      order.items.map((item, i) => ({
        id: `${order.value}-inv-${i}`,
        incomeAccount: '4010',
        ...item,
      }))
    );
  };

  const handleRowChange = (idx, field, value) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'itemCode') {
          const item = itemOptions.find((it) => it.value === value);
          if (!item) return { ...row, itemCode: value || '' };
          return {
            ...row,
            itemCode: item.value,
            description: item.description,
            uom: item.uom,
            rate: item.rate,
            taxRate: item.taxRate,
            warehouse: row.warehouse || item.warehouse || warehouse,
            incomeAccount: item.incomeAccount || '4010',
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, makeEmptyItemRow(warehouse)]);
  };

  const handleRemoveRow = (idx) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const totals = useMemo(
    () =>
      computeDocumentTotals(rows, {
        additionalDiscountPct,
        additionalDiscountAmt,
        applyDiscountOn,
        taxInclusive,
      }),
    [rows, additionalDiscountPct, additionalDiscountAmt, applyDiscountOn, taxInclusive]
  );

  const handleSubmit = async (status) => {
    if (!customer) {
      setErrorMsg('Please select a Customer Name before saving.');
      return;
    }
    const validRows = rows.filter((r) => r.itemCode && Number(r.qty) > 0);
    if (validRows.length === 0) {
      setErrorMsg('Add at least one item with quantity greater than 0.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const customerObj = customerOptions.find((c) => c.value === customer);
    const payload = {
      customerCode: customer,
      customerName: customerObj?.label || customer,
      referenceOrder,
      referenceDelivery,
      postingDate,
      paymentTerms,
      dueDate,
      currency,
      debitTo,
      poNo,
      poDate,
      updateStock,
      taxInclusive,
      warehouse,
      billingAddress,
      shippingAddress,
      terms,
      remarks,
      applyDiscountOn,
      additionalDiscountPct,
      additionalDiscountAmt,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendSalesInvoice(editDocNo, payload, cancelReason)
        : await updateSalesInvoice(editDocNo, payload)
      : await createSalesInvoice(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save Sales Invoice.');
      return;
    }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'itemCode',
      label: 'Item Code',
      required: true,
      minWidth: '230px',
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
      key: 'description',
      label: 'Description',
      minWidth: '155px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.description}
          onChange={(e) => handleRowChange(idx, 'description', e.target.value)}
        />
      ),
    },
    ...(referenceDelivery
      ? [
          {
            key: 'pendingInvoiceQty',
            label: 'Remaining',
            width: '84px',
            align: 'right',
            render: (row) => (
              <ReadOnlyCell
                bare
                size="sm"
                align="right"
                value={row.pendingInvoiceQty ?? '—'}
              />
            ),
          },
        ]
      : []),
    {
      key: 'qty',
      label: 'Qty',
      required: true,
      width: '78px',
      align: 'right',
      render: (row, idx) => (
        <TextBox
          size="sm"
          type="number"
          min="0"
          align="right"
          value={row.qty}
          onChange={(e) => handleRowChange(idx, 'qty', e.target.value)}
        />
      ),
    },
    {
      key: 'uom',
      label: 'UOM',
      width: '86px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={UOM_OPTIONS}
          value={row.uom}
          clearable={false}
          onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')}
        />
      ),
    },
    {
      key: 'rate',
      label: 'Rate',
      required: true,
      width: '104px',
      align: 'right',
      render: (row, idx) => (
        <TextBox
          size="sm"
          type="number"
          min="0"
          align="right"
          value={row.rate}
          onChange={(e) => handleRowChange(idx, 'rate', e.target.value)}
        />
      ),
    },
    {
      key: 'discountPct',
      label: 'Disc %',
      width: '74px',
      align: 'right',
      render: (row, idx) => (
        <TextBox
          size="sm"
          type="number"
          min="0"
          max="100"
          align="right"
          value={row.discountPct}
          onChange={(e) => handleRowChange(idx, 'discountPct', e.target.value)}
        />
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
      key: 'incomeAccount',
      label: 'Income Account',
      minWidth: '170px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={INCOME_ACCOUNTS}
          value={row.incomeAccount || '4010'}
          clearable={false}
          onChange={(val) => handleRowChange(idx, 'incomeAccount', val || '4010')}
        />
      ),
    },
    ...(updateStock
      ? [
          {
            key: 'warehouse',
            label: 'Warehouse',
            minWidth: '145px',
            render: (row, idx) => (
              <SearchableDropdown
                size="sm"
                options={WAREHOUSES}
                value={row.warehouse}
                onChange={(val) => handleRowChange(idx, 'warehouse', val || '')}
              />
            ),
          },
        ]
      : []),
    {
      key: 'amount',
      label: 'Amount',
      width: '114px',
      align: 'right',
      render: (row) => (
        <ReadOnlyCell
          bare
          size="sm"
          align="right"
          emphasis="strong"
          value={formatMoney(computeLineAmounts(row, taxInclusive).total, currency)}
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
          disabled={rows.length <= 1}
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
            ? 'Revise Sales Invoice'
            : isEditMode
              ? 'Edit Sales Invoice'
              : 'New Sales Invoice'
        }
        subtitle={
          isReviseMode
            ? `Original: ${displayDocNo} (will be cancelled on save)`
            : isEditMode
              ? `Document: ${displayDocNo}`
              : `Auto ID: ${displayDocNo}`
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
              Saving changes to submitted invoice <strong>{editDocNo}</strong> will cancel it and
              create a new linked revision (<code>/1</code>, <code>/2</code>, <code>/3</code>).
              Active linked payments must be revised first.
            </span>
          </div>
          <LabelTextBox
            label="Reason for Revision"
            size="sm"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Optional: billing correction, tax change..."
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

      <FormSection title="Invoice Details" columns={3}>
        <LabelDropdown
          label="Customer Name"
          required
          options={customerOptions}
          loading={customersLoading}
          value={customer}
          onChange={handleCustomerChange}
          placeholder="Select customer..."
          searchPlaceholder="Search customer name or GSTIN..."
          emptyMessage="No customers yet. Click + to add one."
          createNewLabel="New Customer"
          onCreateNew={(query) => setQuickCustomerQuery(query)}
        />
        <ReadOnlyCell label="Invoice No" value={displayDocNo} emphasis="strong" />
        {referenceDelivery && (
          <ReadOnlyCell label="Reference Delivery" value={referenceDelivery} emphasis="strong" />
        )}
        <LabelDropdown
          label="Reference Sales Order"
          options={customerOrders}
          value={referenceOrder}
          onChange={handleOrderPull}
          placeholder="Optional: Pull from Order..."
          emptyMessage="No open orders for customer"
        />

        <LabelTextBox
          label="Posting Date"
          required
          type="date"
          value={postingDate}
          onChange={(e) => {
            const nextDate = e.target.value;
            setPostingDate(nextDate);
            setDueDate(getDueDateFromTerms(nextDate, paymentTerms));
          }}
        />
        <LabelDropdown
          label="Payment Terms"
          options={PAYMENT_TERMS}
          value={paymentTerms}
          onChange={(val) => {
            const nextTerms = val || 'Net 30';
            setPaymentTerms(nextTerms);
            setDueDate(getDueDateFromTerms(postingDate, nextTerms));
          }}
        />
        <LabelTextBox
          label="Due Date"
          required
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />

        <LabelDropdown
          label="Currency"
          required
          options={CURRENCIES}
          value={currency}
          clearable={false}
          onChange={(val) => setCurrency(val || 'INR')}
        />
        <LabelDropdown
          label="Debit To (Receivable Account)"
          required
          options={RECEIVABLE_ACCOUNTS}
          value={debitTo}
          clearable={false}
          onChange={(val) => setDebitTo(val || '1200')}
        />
        <LabelTextBox
          label="Customer PO No"
          value={poNo}
          onChange={(e) => setPoNo(e.target.value)}
          placeholder="e.g. PO-2026-445"
        />

        <LabelTextBox
          label="Customer PO Date"
          type="date"
          value={poDate}
          onChange={(e) => setPoDate(e.target.value)}
        />
        <CheckBox
          checked={updateStock}
          onChange={setUpdateStock}
          label="Update Stock"
          description="Deduct inventory directly on submit (skip Delivery Note)"
        />
        <CheckBox
          checked={taxInclusive}
          onChange={setTaxInclusive}
          label="Tax Inclusive Rates"
          description="Item rates already include GST / tax"
        />

        {updateStock && (
          <LabelDropdown
            label="Source Warehouse"
            required
            options={WAREHOUSES}
            value={warehouse}
            onChange={(val) => {
              setWarehouse(val || 'WH-MAIN');
              if (val) setRows((prev) => prev.map((r) => ({ ...r, warehouse: val })));
            }}
          />
        )}
      </FormSection>

      <FormSection
        title="Invoice Items"
        description={
          updateStock
            ? 'Stock will be deducted from the selected warehouse per row.'
            : 'Enable "Update Stock" above to deduct inventory directly from this invoice.'
        }
      >
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={handleAddRow}
          addRowLabel="Add Item Row"
          footerLeft={
            <span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>
              Total Qty: <strong>{totals.totalQty}</strong>
            </span>
          }
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Address & Notes" columns={2}>
          <LabelTextArea
            label="Billing Address"
            rows={2}
            value={billingAddress}
            onChange={(e) => setBillingAddress(e.target.value)}
          />
          <LabelTextArea
            label="Shipping Address"
            rows={2}
            value={shippingAddress}
            onChange={(e) => setShippingAddress(e.target.value)}
          />
          <LabelTextArea
            label="Terms & Conditions"
            rows={2}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
          />
          <LabelTextArea
            label="Remarks"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </FormSection>

        <FormSection title="Discount & Totals" columns={1}>
          <div className="erp-form-grid erp-form-grid-3">
            <LabelDropdown
              label="Apply On"
              size="sm"
              options={['Grand Total', 'Net Total']}
              value={applyDiscountOn}
              clearable={false}
              onChange={(val) => setApplyDiscountOn(val || 'Grand Total')}
            />
            <LabelTextBox
              label="Addl Disc %"
              size="sm"
              type="number"
              min="0"
              max="100"
              align="right"
              value={additionalDiscountPct}
              onChange={(e) => {
                setAdditionalDiscountPct(e.target.value);
                setAdditionalDiscountAmt('');
              }}
              placeholder="0"
            />
            <LabelTextBox
              label="Addl Disc Amt"
              size="sm"
              type="number"
              min="0"
              align="right"
              value={additionalDiscountAmt}
              onChange={(e) => {
                setAdditionalDiscountAmt(e.target.value);
                setAdditionalDiscountPct('');
              }}
              placeholder="0.00"
            />
          </div>

          <TotalsSummary
            rows={[
              { label: 'Total Quantity', value: totals.totalQty },
              { label: 'Net Subtotal', value: formatMoney(totals.netSubtotal, currency) },
              {
                label: 'Additional Discount',
                value: `-${formatMoney(totals.additionalDiscount, currency)}`,
              },
              { label: 'Total Taxes & Charges', value: formatMoney(totals.taxTotal, currency) },
              {
                label: 'Rounding Adjustment',
                value: formatMoney(totals.roundingAdjustment, currency),
              },
              {
                label: 'Grand Total',
                value: formatMoney(totals.grandTotal, currency),
                emphasis: 'accent',
                divider: true,
              },
              {
                label: 'Outstanding Amount',
                value: formatMoney(totals.grandTotal, currency),
                emphasis: 'strong',
              },
            ]}
          />
        </FormSection>
      </div>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>

      {quickItemState && (
        <CreateItems
          quickMode
          initialName={quickItemState.initialName}
          defaultWarehouseOverride={warehouse}
          onCancel={() => setQuickItemState(null)}
          onSave={(created) => {
            const opt = upsertItem(created);
            if (opt) {
              const targetIdx = quickItemState.rowIdx;
              setRows((prev) =>
                prev.map((r, i) =>
                  i === targetIdx
                    ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, rate: opt.rate, taxRate: opt.taxRate, warehouse: r.warehouse || opt.warehouse || warehouse, incomeAccount: opt.incomeAccount || '4010' }
                    : r
                )
              );
            }
            setQuickItemState(null);
          }}
        />
      )}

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
