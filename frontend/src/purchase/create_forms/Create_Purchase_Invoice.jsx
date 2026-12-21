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
  PAYABLE_ACCOUNTS,
  EXPENSE_ACCOUNTS,
  MOCK_OPEN_PURCHASE_ORDERS,
  getTodayISO,
  getDueDateFromTerms,
  formatMoney,
  makeEmptyItemRow,
  computeLineAmounts,
  computeDocumentTotals,
} from '../purchaseMockData.js';
import { useInventoryItems } from '../../inventory/useInventoryItems.js';
import CreateItems from '../../inventory/create_forms/Create_Items.jsx';
import { useSuppliers } from '../../supplier/useSuppliers.js';
import CreateSupplier from '../../supplier/create_forms/Create_Supplier.jsx';
import {
  createPurchaseInvoice,
  updatePurchaseInvoice,
  amendPurchaseInvoice,
  fetchPurchaseInvoiceDetail,
  fetchPurchaseOrderDetail,
  fetchPurchaseReceiptDetail,
} from '../../components/purchase.js';

export default function CreatePurchaseInvoice({
  onCancel,
  onSave,
  editDocNo = null,
  prefillSource = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [supplier, setSupplier] = useState(null);
  const [referenceOrder, setReferenceOrder] = useState(null);
  const [referenceReceipt, setReferenceReceipt] = useState(null);
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [dueDate, setDueDate] = useState(() => getDueDateFromTerms(getTodayISO(), 'Net 30'));
  const [updateStock, setUpdateStock] = useState(false);
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [warehouse, setWarehouse] = useState('WH-MAIN');
  const [currency, setCurrency] = useState('INR');
  const [creditTo, setCreditTo] = useState('2010');
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState('');

  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [terms, setTerms] = useState('');
  const [remarks, setRemarks] = useState('');

  const [applyDiscountOn, setApplyDiscountOn] = useState('Grand Total');
  const [additionalDiscountPct, setAdditionalDiscountPct] = useState('');
  const [additionalDiscountAmt, setAdditionalDiscountAmt] = useState('');

  const [rows, setRows] = useState(() => [{ ...makeEmptyItemRow('WH-MAIN'), expenseAccount: '5010' }]);
  const { itemOptions, loading: itemsLoading, upsertItem } = useInventoryItems('cost');
  const { supplierOptions, loading: suppliersLoading, upsertSupplier } = useSuppliers();
  const [quickItemState, setQuickItemState] = useState(null);
  const [quickSupplierQuery, setQuickSupplierQuery] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo || prefillSource?.sourceDocNo));
  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchPurchaseInvoiceDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Purchase Invoice for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSupplier(d.supplier_code || null);
      setReferenceOrder(d.reference_order_no || null);
      setReferenceReceipt(d.reference_receipt_no || null);
      setPostingDate(d.posting_date || getTodayISO());
      setPaymentTerms(d.payment_terms || 'Net 30');
      setDueDate(d.due_date || getTodayISO());
      setUpdateStock(Boolean(d.update_stock));
      setTaxInclusive(Boolean(d.tax_inclusive));
      setWarehouse(d.target_warehouse || 'WH-MAIN');
      setCurrency(d.currency || 'INR');
      setCreditTo(d.credit_to_account || '2010');
      setBillNo(d.bill_no || '');
      setBillDate(d.bill_date || '');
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
              id: it.id || `pi-${it.idx}`,
              purchaseReceiptDetailId: it.purchase_receipt_detail_id || null,
              itemCode: it.item_code || '',
              description: it.description || '',
              qty: Number(it.qty) || 0,
              uom: it.uom || 'Nos',
              rate: Number(it.rate) || 0,
              discountPct: Number(it.discount_pct) || 0,
              taxRate: Number(it.tax_rate) || 0,
              expenseAccount: it.expense_account || '5010',
              warehouse: it.warehouse || d.target_warehouse || 'WH-MAIN',
            }))
          : [{ ...makeEmptyItemRow(d.target_warehouse || 'WH-MAIN'), expenseAccount: '5010' }]
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  useEffect(() => {
    if (editDocNo || !prefillSource?.sourceDocNo) return;
    let active = true;
    const isFromReceipt = prefillSource.sourceType === 'receipt';
    const loader = isFromReceipt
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
      setReferenceOrder(isFromReceipt ? d.against_order_no || null : d.doc_no || null);
      setReferenceReceipt(isFromReceipt ? d.doc_no || null : null);
      const nextTerms = d.payment_terms || 'Net 30';
      setPaymentTerms(nextTerms);
      setDueDate(getDueDateFromTerms(getTodayISO(), nextTerms));
      setWarehouse(d.target_warehouse || d.warehouse || 'WH-MAIN');
      setCurrency(d.currency || 'INR');
      setCreditTo(d.currency === 'USD' ? '2020' : '2010');
      setBillNo(d.supplier_ref_no || '');
      setBillingAddress(d.billing_address || '');
      setShippingAddress(d.shipping_address || '');
      setTerms(d.terms || '');
      setRemarks(d.remarks || '');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => {
              const received = Number(it.received_qty ?? it.qty) || 0;
              const invoiced = Number(it.qty_invoiced) || 0;
              const remaining = isFromReceipt
                ? it.remaining_qty !== undefined
                  ? Math.max(0, Number(it.remaining_qty) || 0)
                  : Math.max(0, received - invoiced)
                : received;
              return {
                id: `prefill-pi-${it.idx || it.id}`,
                purchaseReceiptDetailId: isFromReceipt ? it.id || null : null,
                itemCode: it.item_code || '',
                description: it.description || '',
                pendingInvoiceQty: isFromReceipt ? remaining : undefined,
                qty: remaining,
                uom: it.uom || 'Nos',
                rate: Number(it.rate) || 0,
                discountPct: Number(it.discount_pct) || 0,
                taxRate: Number(it.tax_rate) || 0,
                expenseAccount: '5010',
                warehouse: it.warehouse || d.target_warehouse || d.warehouse || 'WH-MAIN',
              };
            })
          : [{ ...makeEmptyItemRow(d.target_warehouse || d.warehouse || 'WH-MAIN'), expenseAccount: '5010' }]
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo, prefillSource]);

  const supplierOrders = useMemo(() => {
    const base = !supplier ? MOCK_OPEN_PURCHASE_ORDERS : MOCK_OPEN_PURCHASE_ORDERS.filter((o) => o.supplier === supplier);
    if (referenceOrder && !base.some((o) => o.value === referenceOrder)) {
      return [{ value: referenceOrder, label: referenceOrder, subtitle: 'Linked Purchase Order' }, ...base];
    }
    return base;
  }, [supplier, referenceOrder]);

  const handleSupplierChange = (val, opt) => {
    setSupplier(val);
    setErrorMsg('');
    if (opt) {
      const nextTerms = opt.paymentTerms || 'Net 30';
      setCurrency(opt.currency || 'INR');
      setPaymentTerms(nextTerms);
      setDueDate(getDueDateFromTerms(postingDate, nextTerms));
      setBillingAddress(opt.billingAddress || '');
      setShippingAddress(opt.shippingAddress || '');
      setCreditTo(opt.currency === 'USD' ? '2020' : '2010');
    } else {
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
          return { ...row, itemCode: item.value, description: item.description, uom: item.uom, rate: item.rate, taxRate: item.taxRate, warehouse: row.warehouse || item.warehouse || warehouse, expenseAccount: row.expenseAccount || item.expenseAccount || '5010' };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const totals = useMemo(
    () => computeDocumentTotals(rows, { additionalDiscountPct, additionalDiscountAmt, applyDiscountOn, taxInclusive }),
    [rows, additionalDiscountPct, additionalDiscountAmt, applyDiscountOn, taxInclusive]
  );

  const handleSubmit = async (status) => {
    if (!supplier) { setErrorMsg('Please select a Supplier Name before saving.'); return; }
    const validRows = rows.filter((r) => r.itemCode && Number(r.qty) > 0);
    if (validRows.length === 0) { setErrorMsg('Add at least one item with quantity greater than 0.'); return; }
    setErrorMsg('');
    setSaving(true);
    const suppObj = supplierOptions.find((s) => s.value === supplier);
    const payload = {
      supplierCode: supplier, supplierName: suppObj?.label || supplier,
      referenceOrder, referenceReceipt, postingDate, paymentTerms, dueDate,
      currency, creditTo, billNo, billDate, updateStock, taxInclusive,
      warehouse, billingAddress, shippingAddress, terms, remarks,
      applyDiscountOn, additionalDiscountPct, additionalDiscountAmt, status, items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendPurchaseInvoice(editDocNo, payload, cancelReason)
        : await updatePurchaseInvoice(editDocNo, payload)
      : await createPurchaseInvoice(payload);
    setSaving(false);
    if (!result.ok) { setErrorMsg(result.error || 'Failed to save Purchase Invoice.'); return; }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'itemCode', label: 'Item Code', required: true, minWidth: '230px',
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
    { key: 'description', label: 'Description', minWidth: '155px', render: (row, idx) => <TextBox size="sm" value={row.description} onChange={(e) => handleRowChange(idx, 'description', e.target.value)} /> },
    ...(referenceReceipt ? [{ key: 'pendingInvoiceQty', label: 'Remaining', width: '84px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" value={row.pendingInvoiceQty ?? '—'} /> }] : []),
    { key: 'qty', label: 'Qty', required: true, width: '78px', align: 'right', render: (row, idx) => <TextBox size="sm" type="number" min="0" align="right" value={row.qty} onChange={(e) => handleRowChange(idx, 'qty', e.target.value)} /> },
    { key: 'uom', label: 'UOM', width: '86px', render: (row, idx) => <SearchableDropdown size="sm" options={UOM_OPTIONS} value={row.uom} clearable={false} onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')} /> },
    { key: 'rate', label: 'Rate', required: true, width: '104px', align: 'right', render: (row, idx) => <TextBox size="sm" type="number" min="0" align="right" value={row.rate} onChange={(e) => handleRowChange(idx, 'rate', e.target.value)} /> },
    { key: 'discountPct', label: 'Disc %', width: '74px', align: 'right', render: (row, idx) => <TextBox size="sm" type="number" min="0" max="100" align="right" value={row.discountPct} onChange={(e) => handleRowChange(idx, 'discountPct', e.target.value)} /> },
    { key: 'taxRate', label: 'Tax', width: '84px', render: (row, idx) => <SearchableDropdown size="sm" options={TAX_RATE_OPTIONS} value={row.taxRate} clearable={false} onChange={(val) => handleRowChange(idx, 'taxRate', Number(val) || 0)} /> },
    { key: 'expenseAccount', label: 'Expense Account', minWidth: '175px', render: (row, idx) => <SearchableDropdown size="sm" options={EXPENSE_ACCOUNTS} value={row.expenseAccount || '5010'} clearable={false} onChange={(val) => handleRowChange(idx, 'expenseAccount', val || '5010')} /> },
    ...(updateStock ? [{ key: 'warehouse', label: 'Warehouse', minWidth: '145px', render: (row, idx) => <SearchableDropdown size="sm" options={WAREHOUSES} value={row.warehouse} onChange={(val) => handleRowChange(idx, 'warehouse', val || '')} /> }] : []),
    { key: 'amount', label: 'Amount', width: '114px', align: 'right', render: (row) => <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney(computeLineAmounts(row, taxInclusive).total, currency)} /> },
    { key: 'actions', label: '', width: '40px', align: 'center', render: (_row, idx) => <ActionButton size="sm" variant="ghost" iconOnly disabled={rows.length <= 1} title="Remove row" icon={<Trash2 size={14} />} onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))} /> },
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
        title={isReviseMode ? 'Revise Purchase Invoice' : isEditMode ? 'Edit Purchase Invoice' : 'New Purchase Invoice'}
        subtitle={isReviseMode ? `Original: ${displayDocNo} (will be cancelled on save)` : isEditMode ? `Document: ${displayDocNo}` : `Auto ID: ${displayDocNo}`}
        status={docStatus}
        statusTone={docStatus === 'Submitted' ? 'submitted' : docStatus === 'Cancelled' ? 'warning' : 'draft'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row">
            <AlertCircle size={16} />
            <span>Saving changes to submitted bill <strong>{editDocNo}</strong> will cancel it and create a new linked revision (<code>/1</code>, <code>/2</code>, <code>/3</code>). Active linked payments must be revised first.</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: bill amount or tax correction..." />
        </div>
      )}

      {isLocked && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>This document is Cancelled and cannot be edited.</span></div>}
      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Invoice Details" columns={3}>
        <LabelDropdown
          label="Supplier Name"
          required
          options={supplierOptions}
          loading={suppliersLoading}
          value={supplier}
          onChange={handleSupplierChange}
          placeholder="Select supplier..."
          emptyMessage="No suppliers yet. Click + to add one."
          createNewLabel="New Supplier"
          onCreateNew={(query) => setQuickSupplierQuery(query)}
        />
        <ReadOnlyCell label="Invoice No" value={displayDocNo} emphasis="strong" />
        {referenceReceipt && <ReadOnlyCell label="Reference Receipt" value={referenceReceipt} emphasis="strong" />}
        <LabelDropdown label="Reference Purchase Order" options={supplierOrders} value={referenceOrder} onChange={setReferenceOrder} placeholder="Optional: Linked order..." />

        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => { setPostingDate(e.target.value); setDueDate(getDueDateFromTerms(e.target.value, paymentTerms)); }} />
        <LabelDropdown label="Payment Terms" options={PAYMENT_TERMS} value={paymentTerms} onChange={(val) => { const t = val || 'Net 30'; setPaymentTerms(t); setDueDate(getDueDateFromTerms(postingDate, t)); }} />
        <LabelTextBox label="Due Date" required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />

        <LabelDropdown label="Currency" required options={CURRENCIES} value={currency} clearable={false} onChange={(val) => setCurrency(val || 'INR')} />
        <LabelDropdown label="Credit To (Payable Account)" required options={PAYABLE_ACCOUNTS} value={creditTo} clearable={false} onChange={(val) => setCreditTo(val || '2010')} />
        <LabelTextBox label="Supplier Bill No" value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="e.g. INV-SUP-2026-99" />

        <LabelTextBox label="Supplier Bill Date" type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
        <CheckBox checked={updateStock} onChange={setUpdateStock} label="Update Stock" description="Receive inventory directly on submit (skip Receipt)" />
        <CheckBox checked={taxInclusive} onChange={setTaxInclusive} label="Tax Inclusive Rates" description="Item rates already include GST / tax" />
        {updateStock && <LabelDropdown label="Target Warehouse" required options={WAREHOUSES} value={warehouse} onChange={(val) => { setWarehouse(val || 'WH-MAIN'); if (val) setRows((prev) => prev.map((r) => ({ ...r, warehouse: val }))); }} />}
      </FormSection>

      <FormSection title="Invoice Items" description={referenceReceipt ? 'Pre-filled with remaining uninvoiced quantity from Purchase Receipt (hard cap enforced).' : 'Add purchased items to bill.'}>
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, { ...makeEmptyItemRow(warehouse), expenseAccount: '5010' }])}
          addRowLabel="Add Item Row"
          footerLeft={<span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>Total Qty: <strong>{totals.totalQty}</strong></span>}
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Address & Notes" columns={2}>
          <LabelTextArea label="Billing Address" rows={2} value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} />
          <LabelTextArea label="Shipping Address" rows={2} value={shippingAddress} onChange={(e) => setShippingAddress(e.target.value)} />
          <LabelTextArea label="Terms & Conditions" rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} />
          <LabelTextArea label="Remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FormSection>

        <FormSection title="Discount & Totals" columns={1}>
          <div className="erp-form-grid erp-form-grid-3">
            <LabelDropdown label="Apply On" size="sm" options={['Grand Total', 'Net Total']} value={applyDiscountOn} clearable={false} onChange={(val) => setApplyDiscountOn(val || 'Grand Total')} />
            <LabelTextBox label="Addl Disc %" size="sm" type="number" min="0" max="100" align="right" value={additionalDiscountPct} onChange={(e) => { setAdditionalDiscountPct(e.target.value); setAdditionalDiscountAmt(''); }} placeholder="0" />
            <LabelTextBox label="Addl Disc Amt" size="sm" type="number" min="0" align="right" value={additionalDiscountAmt} onChange={(e) => { setAdditionalDiscountAmt(e.target.value); setAdditionalDiscountPct(''); }} placeholder="0.00" />
          </div>
          <TotalsSummary
            rows={[
              { label: 'Total Quantity', value: totals.totalQty },
              { label: 'Net Subtotal', value: formatMoney(totals.netSubtotal, currency) },
              { label: 'Additional Discount', value: `-${formatMoney(totals.additionalDiscount, currency)}` },
              { label: 'Total Taxes & Charges', value: formatMoney(totals.taxTotal, currency) },
              { label: 'Rounding Adjustment', value: formatMoney(totals.roundingAdjustment, currency) },
              { label: 'Grand Total', value: formatMoney(totals.grandTotal, currency), emphasis: 'accent', divider: true },
              { label: 'Outstanding Payable', value: formatMoney(totals.grandTotal, currency), emphasis: 'strong' },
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
                    ? { ...r, itemCode: opt.value, description: opt.description, uom: opt.uom, rate: opt.rate, taxRate: opt.taxRate, warehouse: r.warehouse || opt.warehouse || warehouse, expenseAccount: opt.expenseAccount || '5010' }
                    : r
                )
              );
            }
            setQuickItemState(null);
          }}
        />
      )}

      {quickSupplierQuery !== null && (
        <CreateSupplier
          quickMode
          initialName={quickSupplierQuery}
          onCancel={() => setQuickSupplierQuery(null)}
          onSave={(created) => {
            const opt = upsertSupplier(created);
            if (opt) handleSupplierChange(opt.value, opt);
            setQuickSupplierQuery(null);
          }}
        />
      )}
    </div>
  );
}
