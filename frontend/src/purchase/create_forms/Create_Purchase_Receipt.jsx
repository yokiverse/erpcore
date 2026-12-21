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
  UOM_OPTIONS,
  TAX_RATE_OPTIONS,
  MOCK_OPEN_PURCHASE_ORDERS,
  getTodayISO,
  getNowTimeHHMM,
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
  createPurchaseReceipt,
  updatePurchaseReceipt,
  amendPurchaseReceipt,
  fetchPurchaseReceiptDetail,
  fetchPurchaseOrderDetail,
} from '../../components/purchase.js';

export default function CreatePurchaseReceipt({
  onCancel,
  onSave,
  editDocNo = null,
  prefillSource = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [supplier, setSupplier] = useState(null);
  const [againstOrder, setAgainstOrder] = useState(null);
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [postingTime, setPostingTime] = useState(getNowTimeHHMM());
  const [warehouse, setWarehouse] = useState('WH-MAIN');
  const [currency, setCurrency] = useState('INR');
  const [supplierRefNo, setSupplierRefNo] = useState('');
  const [carrier, setCarrier] = useState('');
  const [trackingNo, setTrackingNo] = useState('');

  const [contactPerson, setContactPerson] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [remarks, setRemarks] = useState('');

  const [rows, setRows] = useState(() => [makeEmptyItemRow('WH-MAIN')]);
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
    fetchPurchaseReceiptDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Purchase Receipt for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSupplier(d.supplier_code || null);
      setAgainstOrder(d.against_order_no || null);
      setPostingDate(d.posting_date || getTodayISO());
      setPostingTime(d.posting_time || getNowTimeHHMM());
      setWarehouse(d.target_warehouse || 'WH-MAIN');
      setSupplierRefNo(d.supplier_ref_no || '');
      setCarrier(d.carrier || '');
      setTrackingNo(d.tracking_no || '');
      setCurrency(d.currency || 'INR');
      setContactPerson(d.contact_person || '');
      setShippingAddress(d.shipping_address || '');
      setBillingAddress(d.billing_address || '');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => ({
              id: it.id || `pr-${it.idx}`,
              purchaseOrderDetailId: it.purchase_order_detail_id || null,
              itemCode: it.item_code || '',
              description: it.description || '',
              pendingQty: Number(it.pending_qty) || 0,
              qty: Number(it.received_qty) || 0,
              uom: it.uom || 'Nos',
              rate: Number(it.rate) || 0,
              taxRate: Number(it.tax_rate) || 0,
              warehouse: it.warehouse || d.target_warehouse || 'WH-MAIN',
            }))
          : [makeEmptyItemRow(d.target_warehouse || 'WH-MAIN')]
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  useEffect(() => {
    if (editDocNo || !prefillSource?.sourceDocNo) return;
    let active = true;
    fetchPurchaseOrderDetail(prefillSource.sourceDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || `Could not load ${prefillSource.sourceDocNo}.`);
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setSupplier(d.supplier_code || null);
      setAgainstOrder(d.doc_no || null);
      setWarehouse(d.warehouse || 'WH-MAIN');
      setSupplierRefNo(d.supplier_ref_no || '');
      setCurrency(d.currency || 'INR');
      setContactPerson(d.contact_person || '');
      setShippingAddress(d.shipping_address || '');
      setBillingAddress(d.billing_address || '');
      setRemarks(d.remarks || '');
      const details = d.details || [];
      setRows(
        details.length > 0
          ? details.map((it) => {
              const ordered = Number(it.qty) || 0;
              const received = Number(it.qty_received) || 0;
              const remaining =
                it.remaining_qty !== undefined
                  ? Math.max(0, Number(it.remaining_qty) || 0)
                  : Math.max(0, ordered - received);
              return {
                id: `prefill-pr-${it.idx || it.id}`,
                purchaseOrderDetailId: it.id || null,
                itemCode: it.item_code || '',
                description: it.description || '',
                pendingQty: remaining,
                qty: remaining,
                uom: it.uom || 'Nos',
                rate: Number(it.rate) || 0,
                taxRate: Number(it.tax_rate) || 0,
                warehouse: it.warehouse || d.warehouse || 'WH-MAIN',
              };
            })
          : [makeEmptyItemRow(d.warehouse || 'WH-MAIN')]
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo, prefillSource]);

  const supplierOrders = useMemo(() => {
    const base = !supplier
      ? MOCK_OPEN_PURCHASE_ORDERS
      : MOCK_OPEN_PURCHASE_ORDERS.filter((o) => o.supplier === supplier);
    if (againstOrder && !base.some((o) => o.value === againstOrder)) {
      return [{ value: againstOrder, label: againstOrder, subtitle: 'Linked Purchase Order' }, ...base];
    }
    return base;
  }, [supplier, againstOrder]);

  const handleSupplierChange = (val, opt) => {
    setSupplier(val);
    setAgainstOrder(null);
    setErrorMsg('');
    if (opt) {
      setCurrency(opt.currency || 'INR');
      setContactPerson(opt.contactPerson || '');
      setBillingAddress(opt.billingAddress || '');
      setShippingAddress(opt.shippingAddress || '');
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
          return { ...row, itemCode: item.value, description: item.description, uom: item.uom, rate: item.rate, taxRate: item.taxRate, warehouse: row.warehouse || item.warehouse || warehouse };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const totals = useMemo(() => computeDocumentTotals(rows), [rows]);

  const handleSubmit = async (status) => {
    if (!supplier) { setErrorMsg('Please select a Supplier Name before saving.'); return; }
    const validRows = rows.filter((r) => r.itemCode && Number(r.qty) > 0);
    if (validRows.length === 0) { setErrorMsg('Add at least one received item with quantity greater than 0.'); return; }
    setErrorMsg('');
    setSaving(true);
    const suppObj = supplierOptions.find((s) => s.value === supplier);
    const payload = {
      supplierCode: supplier, supplierName: suppObj?.label || supplier,
      againstOrder, postingDate, postingTime, warehouse, supplierRefNo,
      carrier, trackingNo, currency, contactPerson, shippingAddress, billingAddress,
      remarks, status, items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendPurchaseReceipt(editDocNo, payload, cancelReason)
        : await updatePurchaseReceipt(editDocNo, payload)
      : await createPurchaseReceipt(payload);
    setSaving(false);
    if (!result.ok) { setErrorMsg(result.error || 'Failed to save Purchase Receipt.'); return; }
    onSave?.(result.data);
  };

  const columns = [
    {
      key: 'itemCode', label: 'Item Code', required: true, minWidth: '240px',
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
      key: 'description', label: 'Description', minWidth: '165px',
      render: (row, idx) => <TextBox size="sm" value={row.description} onChange={(e) => handleRowChange(idx, 'description', e.target.value)} />,
    },
    ...(againstOrder ? [{
      key: 'pendingQty', label: 'Remaining', width: '82px', align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" value={row.pendingQty ?? '—'} />,
    }] : []),
    {
      key: 'qty', label: 'Received Qty', required: true, width: '104px', align: 'right',
      render: (row, idx) => <TextBox size="sm" type="number" min="0" align="right" value={row.qty} onChange={(e) => handleRowChange(idx, 'qty', e.target.value)} />,
    },
    {
      key: 'uom', label: 'UOM', width: '90px',
      render: (row, idx) => <SearchableDropdown size="sm" options={UOM_OPTIONS} value={row.uom} clearable={false} onChange={(val) => handleRowChange(idx, 'uom', val || 'Nos')} />,
    },
    {
      key: 'rate', label: 'Rate', width: '108px', align: 'right',
      render: (row, idx) => <TextBox size="sm" type="number" min="0" align="right" value={row.rate} onChange={(e) => handleRowChange(idx, 'rate', e.target.value)} />,
    },
    {
      key: 'taxRate', label: 'Tax', width: '86px',
      render: (row, idx) => <SearchableDropdown size="sm" options={TAX_RATE_OPTIONS} value={row.taxRate} clearable={false} onChange={(val) => handleRowChange(idx, 'taxRate', Number(val) || 0)} />,
    },
    {
      key: 'warehouse', label: 'Warehouse', minWidth: '150px',
      render: (row, idx) => <SearchableDropdown size="sm" options={WAREHOUSES} value={row.warehouse} onChange={(val) => handleRowChange(idx, 'warehouse', val || '')} />,
    },
    {
      key: 'amount', label: 'Amount', width: '116px', align: 'right',
      render: (row) => <ReadOnlyCell bare size="sm" align="right" emphasis="strong" value={formatMoney(computeLineAmounts(row).total, currency)} />,
    },
    {
      key: 'actions', label: '', width: '40px', align: 'center',
      render: (_row, idx) => <ActionButton size="sm" variant="ghost" iconOnly disabled={rows.length <= 1} title="Remove row" icon={<Trash2 size={14} />} onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))} />,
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

  if (loadingDoc) {
    return <div className="erp-empty-workspace">Loading {editDocNo || prefillSource?.sourceDocNo}...</div>;
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise Purchase Receipt' : isEditMode ? 'Edit Purchase Receipt' : 'New Purchase Receipt'}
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
            <span>Saving changes to submitted receipt <strong>{editDocNo}</strong> will cancel it and create a new linked revision (<code>/1</code>, <code>/2</code>, <code>/3</code>).</span>
          </div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Optional: received qty correction..." />
        </div>
      )}

      {isLocked && (
        <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>This document is Cancelled and cannot be edited.</span></div>
      )}
      {errorMsg && (
        <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>
      )}

      <FormSection title="Receipt Details" columns={3}>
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
        <ReadOnlyCell label="Receipt No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown label="Against Purchase Order" options={supplierOrders} value={againstOrder} onChange={(val) => setAgainstOrder(val)} placeholder="Optional: Linked order..." />

        <LabelTextBox label="Posting Date" required type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
        <LabelTextBox label="Posting Time" required type="time" value={postingTime} onChange={(e) => setPostingTime(e.target.value)} />
        <LabelDropdown label="Target Warehouse" required options={WAREHOUSES} value={warehouse} onChange={(val) => { setWarehouse(val || 'WH-MAIN'); if (val) setRows((prev) => prev.map((r) => ({ ...r, warehouse: val }))); }} />

        <LabelTextBox label="Supplier Ref / Challan No" value={supplierRefNo} onChange={(e) => setSupplierRefNo(e.target.value)} />
        <LabelTextBox label="Carrier / Transporter" value={carrier} onChange={(e) => setCarrier(e.target.value)} />
        <LabelTextBox label="Tracking / LR No" value={trackingNo} onChange={(e) => setTrackingNo(e.target.value)} />

        <LabelDropdown label="Currency" options={CURRENCIES} value={currency} clearable={false} onChange={(val) => setCurrency(val || 'INR')} />
        <LabelTextBox label="Contact Person" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
      </FormSection>

      <FormSection
        title="Received Items"
        description={
          againstOrder && rows.length > 0 && rows.every((r) => Number(r.pendingQty) === 0)
            ? 'All ordered qty has been received; enter a value above 0 only if over-receiving.'
            : 'Pre-filled with remaining unreceived quantities from the linked Purchase Order.'
        }
      >
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={() => setRows((prev) => [...prev, makeEmptyItemRow(warehouse)])}
          addRowLabel="Add Item Row"
          footerLeft={<span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>Total Received Qty: <strong>{totals.totalQty}</strong></span>}
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Addresses & Notes" columns={2}>
          <LabelTextArea label="Shipping Address" rows={2} value={shippingAddress} onChange={(e) => setShippingAddress(e.target.value)} />
          <LabelTextArea label="Billing Address" rows={2} value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} />
          <LabelTextArea label="Inspection / Remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FormSection>

        <FormSection title="Receipt Summary" columns={1}>
          <TotalsSummary
            rows={[
              { label: 'Total Qty Received', value: totals.totalQty },
              { label: 'Net Subtotal', value: formatMoney(totals.netSubtotal, currency) },
              { label: 'Estimated Taxes', value: formatMoney(totals.taxTotal, currency) },
              { label: 'Grand Total', value: formatMoney(totals.grandTotal, currency), emphasis: 'accent', divider: true },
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
