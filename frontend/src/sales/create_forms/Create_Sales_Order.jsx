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
  CURRENCIES,
  ORDER_TYPES,
  PRICE_LISTS,
  PAYMENT_TERMS,
  UOM_OPTIONS,
  TAX_RATE_OPTIONS,
  getTodayISO,
  addDaysISO,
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
  createSalesOrder,
  updateSalesOrder,
  amendSalesOrder,
  fetchSalesOrderDetail,
} from '../../components/sales.js';

export default function CreateSalesOrder({
  onCancel,
  onSave,
  editDocNo = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;
  const [customer, setCustomer] = useState(null);
  const [orderType, setOrderType] = useState('Sales');
  const [transactionDate, setTransactionDate] = useState(getTodayISO());
  const [deliveryDate, setDeliveryDate] = useState(() => addDaysISO(getTodayISO(), 7));
  const [poNo, setPoNo] = useState('');
  const [poDate, setPoDate] = useState('');
  const [warehouse, setWarehouse] = useState('WH-MAIN');
  const [currency, setCurrency] = useState('INR');
  const [priceList, setPriceList] = useState('Standard Selling');

  const [contactPerson, setContactPerson] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [terms, setTerms] = useState('');
  const [remarks, setRemarks] = useState('');

  const [applyDiscountOn, setApplyDiscountOn] = useState('Grand Total');
  const [additionalDiscountPct, setAdditionalDiscountPct] = useState('');
  const [additionalDiscountAmt, setAdditionalDiscountAmt] = useState('');

  const [rows, setRows] = useState(() => [
    makeEmptyItemRow('WH-MAIN', addDaysISO(getTodayISO(), 7)),
  ]);
  const { itemOptions, loading: itemsLoading, upsertItem } = useInventoryItems('selling');
  const { customerOptions, loading: customersLoading, upsertCustomer } = useCustomers();
  const [quickItemState, setQuickItemState] = useState(null);
  const [quickCustomerQuery, setQuickCustomerQuery] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo));
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchSalesOrderDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Sales Order for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setOrderType(d.order_type || 'Sales');
      setTransactionDate(d.transaction_date || getTodayISO());
      setDeliveryDate(d.expected_delivery_date || '');
      setPoNo(d.po_no || '');
      setPoDate(d.po_date || '');
      setWarehouse(d.warehouse || 'WH-MAIN');
      setCurrency(d.currency || 'INR');
      setPriceList(d.price_list || 'Standard Selling');
      setContactPerson(d.contact_person || '');
      setPaymentTerms(d.payment_terms || 'Net 30');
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
              id: it.id || `so-${it.idx}`,
              itemCode: it.item_code || '',
              description: it.description || '',
              deliveryDate: it.delivery_date || '',
              qty: Number(it.qty) || 0,
              uom: it.uom || 'Nos',
              rate: Number(it.rate) || 0,
              discountPct: Number(it.discount_pct) || 0,
              taxRate: Number(it.tax_rate) || 0,
              warehouse: it.warehouse || d.warehouse || 'WH-MAIN',
            }))
          : [makeEmptyItemRow(d.warehouse || 'WH-MAIN', d.expected_delivery_date || '')]
      );
      setLoadingDoc(false);
    });
    return () => {
      active = false;
    };
  }, [editDocNo]);

  const handleCustomerChange = (val, opt) => {
    setCustomer(val);
    setErrorMsg('');
    if (opt) {
      setCurrency(opt.currency || 'INR');
      setContactPerson(opt.contactPerson || '');
      setBillingAddress(opt.billingAddress || '');
      setShippingAddress(opt.shippingAddress || '');
      setPaymentTerms(opt.paymentTerms || 'Net 30');
    } else {
      setContactPerson('');
      setBillingAddress('');
      setShippingAddress('');
    }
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
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const handleHeaderWarehouseChange = (val) => {
    setWarehouse(val || 'WH-MAIN');
    if (val) {
      setRows((prev) => prev.map((r) => ({ ...r, warehouse: val })));
    }
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, makeEmptyItemRow(warehouse, deliveryDate)]);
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
      }),
    [rows, additionalDiscountPct, additionalDiscountAmt, applyDiscountOn]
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
      orderType,
      transactionDate,
      deliveryDate,
      poNo,
      poDate,
      warehouse,
      currency,
      priceList,
      contactPerson,
      paymentTerms,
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
        ? await amendSalesOrder(editDocNo, payload, cancelReason)
        : await updateSalesOrder(editDocNo, payload)
      : await createSalesOrder(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save Sales Order.');
      return;
    }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'itemCode',
      label: 'Item Code',
      required: true,
      minWidth: '240px',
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
      minWidth: '170px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.description}
          onChange={(e) => handleRowChange(idx, 'description', e.target.value)}
          placeholder="Item description"
        />
      ),
    },
    {
      key: 'deliveryDate',
      label: 'Delivery Date',
      width: '132px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          type="date"
          value={row.deliveryDate}
          onChange={(e) => handleRowChange(idx, 'deliveryDate', e.target.value)}
        />
      ),
    },
    {
      key: 'qty',
      label: 'Qty',
      required: true,
      width: '82px',
      align: 'right',
      render: (row, idx) => (
        <TextBox
          size="sm"
          type="number"
          min="0"
          align="right"
          value={row.qty}
          onChange={(e) => handleRowChange(idx, 'qty', e.target.value)}
          placeholder="0"
        />
      ),
    },
    {
      key: 'uom',
      label: 'UOM',
      width: '92px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={UOM_OPTIONS}
          value={row.uom}
          clearable={false}
          onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')}
          placeholder="UOM"
        />
      ),
    },
    {
      key: 'rate',
      label: 'Rate',
      required: true,
      width: '110px',
      align: 'right',
      render: (row, idx) => (
        <TextBox
          size="sm"
          type="number"
          min="0"
          align="right"
          value={row.rate}
          onChange={(e) => handleRowChange(idx, 'rate', e.target.value)}
          placeholder="0.00"
        />
      ),
    },
    {
      key: 'discountPct',
      label: 'Disc %',
      width: '78px',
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
          placeholder="0"
        />
      ),
    },
    {
      key: 'taxRate',
      label: 'Tax',
      width: '88px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={TAX_RATE_OPTIONS}
          value={row.taxRate}
          clearable={false}
          onChange={(val) => handleRowChange(idx, 'taxRate', Number(val) || 0)}
          placeholder="0%"
        />
      ),
    },
    {
      key: 'warehouse',
      label: 'Warehouse',
      minWidth: '150px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={WAREHOUSES}
          value={row.warehouse}
          onChange={(val) => handleRowChange(idx, 'warehouse', val || '')}
          placeholder="Warehouse..."
        />
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      width: '116px',
      align: 'right',
      render: (row) => {
        const { total } = computeLineAmounts(row);
        return (
          <ReadOnlyCell
            bare
            size="sm"
            align="right"
            emphasis="strong"
            value={formatMoney(total, currency)}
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
    return <div className="erp-empty-workspace">Loading {editDocNo}...</div>;
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={
          isReviseMode
            ? 'Revise Sales Order'
            : isEditMode
              ? 'Edit Sales Order'
              : 'New Sales Order'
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
              Saving changes to submitted document <strong>{editDocNo}</strong> will cancel it and
              create a new linked revision (<code>/1</code>, <code>/2</code>, <code>/3</code>).
            </span>
          </div>
          <LabelTextBox
            label="Reason for Revision"
            size="sm"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Optional: qty correction, price update, customer request..."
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

      <FormSection title="Order Details" columns={3}>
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
        <ReadOnlyCell label="Order No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown
          label="Order Type"
          required
          options={ORDER_TYPES}
          value={orderType}
          clearable={false}
          onChange={(val) => setOrderType(val || 'Sales')}
        />

        <LabelTextBox
          label="Transaction Date"
          required
          type="date"
          value={transactionDate}
          onChange={(e) => setTransactionDate(e.target.value)}
        />
        <LabelTextBox
          label="Expected Delivery Date"
          required
          type="date"
          value={deliveryDate}
          onChange={(e) => setDeliveryDate(e.target.value)}
        />
        <LabelDropdown
          label="Set Source Warehouse"
          options={WAREHOUSES}
          value={warehouse}
          onChange={handleHeaderWarehouseChange}
          placeholder="Select default warehouse..."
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
        <LabelDropdown
          label="Currency"
          required
          options={CURRENCIES}
          value={currency}
          clearable={false}
          onChange={(val) => setCurrency(val || 'INR')}
        />

        <LabelDropdown
          label="Selling Price List"
          options={PRICE_LISTS}
          value={priceList}
          clearable={false}
          onChange={(val) => setPriceList(val || 'Standard Selling')}
        />
        <LabelTextBox
          label="Contact Person"
          value={contactPerson}
          onChange={(e) => setContactPerson(e.target.value)}
          placeholder="Primary contact"
        />
        <LabelDropdown
          label="Payment Terms"
          options={PAYMENT_TERMS}
          value={paymentTerms}
          onChange={(val) => setPaymentTerms(val || 'Net 30')}
        />
      </FormSection>

      <FormSection
        title="Items"
        description="Select items to auto-fill rate, UOM, description, and tax."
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
        <FormSection title="Address & Terms" columns={2}>
          <LabelTextArea
            label="Billing Address"
            rows={2}
            value={billingAddress}
            onChange={(e) => setBillingAddress(e.target.value)}
            placeholder="Customer billing address..."
          />
          <LabelTextArea
            label="Shipping Address"
            rows={2}
            value={shippingAddress}
            onChange={(e) => setShippingAddress(e.target.value)}
            placeholder="Delivery destination address..."
          />
          <LabelTextArea
            label="Terms & Conditions"
            rows={2}
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            placeholder="Delivery terms, warranty, etc."
          />
          <LabelTextArea
            label="Remarks"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Internal or customer notes..."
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
                    ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, rate: opt.rate, taxRate: opt.taxRate, warehouse: r.warehouse || opt.warehouse || warehouse }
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
