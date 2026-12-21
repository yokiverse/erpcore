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
  MOCK_OPEN_ORDERS,
  getTodayISO,
  getNowTimeHHMM,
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
  createSalesDelivery,
  updateSalesDelivery,
  amendSalesDelivery,
  fetchSalesDeliveryDetail,
  fetchSalesOrderDetail,
} from '../../components/sales.js';

export default function CreateSalesDelivery({
  onCancel,
  onSave,
  editDocNo = null,
  prefillSource = null,
  docNumber = 'Auto-generated',
}) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;
  const [customer, setCustomer] = useState(null);
  const [againstOrder, setAgainstOrder] = useState(null);
  const [postingDate, setPostingDate] = useState(getTodayISO());
  const [postingTime, setPostingTime] = useState(getNowTimeHHMM());
  const [warehouse, setWarehouse] = useState('WH-MAIN');
  const [currency, setCurrency] = useState('INR');
  const [poNo, setPoNo] = useState('');
  const [carrier, setCarrier] = useState('');
  const [trackingNo, setTrackingNo] = useState('');

  const [contactPerson, setContactPerson] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [remarks, setRemarks] = useState('');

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
    fetchSalesOrderDetail(prefillSource.sourceDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || `Could not load ${prefillSource.sourceDocNo}.`);
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setAgainstOrder(d.doc_no || null);
      setWarehouse(d.warehouse || 'WH-MAIN');
      setPoNo(d.po_no || '');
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
                id: `prefill-dn-${it.idx || it.id}`,
                salesOrderDetailId: it.id || null,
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
    return () => {
      active = false;
    };
  }, [editDocNo, prefillSource]);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchSalesDeliveryDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Sales Delivery for editing.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomer(d.customer_code || null);
      setAgainstOrder(d.against_order_no || null);
      setPostingDate(d.posting_date || getTodayISO());
      setPostingTime(d.posting_time || getNowTimeHHMM());
      setWarehouse(d.source_warehouse || 'WH-MAIN');
      setPoNo(d.po_no || '');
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
              id: it.id || `dn-${it.idx}`,
              salesOrderDetailId: it.sales_order_detail_id || null,
              itemCode: it.item_code || '',
              description: it.description || '',
              orderedQty: Number(it.ordered_qty) || 0,
              pendingQty: Number(it.pending_qty) || 0,
              qty: Number(it.delivered_qty) || 0,
              uom: it.uom || 'Nos',
              rate: Number(it.rate) || 0,
              taxRate: Number(it.tax_rate) || 0,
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
    if (againstOrder && !base.some((o) => o.value === againstOrder)) {
      return [
        { value: againstOrder, label: againstOrder, subtitle: 'Linked Sales Order' },
        ...base,
      ];
    }
    return base;
  }, [customer, againstOrder]);

  const handleCustomerChange = (val, opt) => {
    setCustomer(val);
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

  const handleOrderChange = (val) => {
    setAgainstOrder(val);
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
        id: `${order.value}-${i}`,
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

  const totals = useMemo(() => computeDocumentTotals(rows), [rows]);

  const handleSubmit = async (status) => {
    if (!customer) {
      setErrorMsg('Please select a Customer Name before saving.');
      return;
    }
    const validRows = rows.filter((r) => r.itemCode && Number(r.qty) > 0);
    if (validRows.length === 0) {
      setErrorMsg('Add at least one delivered item with quantity greater than 0.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const customerObj = customerOptions.find((c) => c.value === customer);
    const payload = {
      customerCode: customer,
      customerName: customerObj?.label || customer,
      againstOrder,
      postingDate,
      postingTime,
      warehouse,
      poNo,
      carrier,
      trackingNo,
      currency,
      contactPerson,
      shippingAddress,
      billingAddress,
      remarks,
      status,
      items: validRows,
    };
    const result = isEditMode
      ? docStatus === 'Submitted'
        ? await amendSalesDelivery(editDocNo, payload, cancelReason)
        : await updateSalesDelivery(editDocNo, payload)
      : await createSalesDelivery(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save Sales Delivery.');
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
      minWidth: '165px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.description}
          onChange={(e) => handleRowChange(idx, 'description', e.target.value)}
          placeholder="Item description"
        />
      ),
    },
    ...(againstOrder
      ? [
          {
            key: 'pendingQty',
            label: 'Pending',
            width: '74px',
            align: 'right',
            render: (row) => (
              <ReadOnlyCell
                bare
                size="sm"
                align="right"
                value={row.pendingQty ?? '—'}
              />
            ),
          },
        ]
      : []),
    {
      key: 'qty',
      label: 'Delivered Qty',
      required: true,
      width: '104px',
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
      width: '90px',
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
      width: '108px',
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
      key: 'taxRate',
      label: 'Tax',
      width: '86px',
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
      key: 'warehouse',
      label: 'Warehouse',
      minWidth: '150px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={WAREHOUSES}
          value={row.warehouse}
          onChange={(val) => handleRowChange(idx, 'warehouse', val || '')}
        />
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      width: '116px',
      align: 'right',
      render: (row) => (
        <ReadOnlyCell
          bare
          size="sm"
          align="right"
          emphasis="strong"
          value={formatMoney(computeLineAmounts(row).total, currency)}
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
            ? 'Revise Sales Delivery'
            : isEditMode
              ? 'Edit Sales Delivery'
              : 'New Sales Delivery'
        }
        subtitle={
          isReviseMode
            ? `Original: ${displayDocNo} (will be cancelled on save)`
            : isEditMode
              ? `Document: ${displayDocNo}`
              : `Delivery Note · Auto ID: ${displayDocNo}`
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
            placeholder="Optional: delivered qty correction, warehouse change..."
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

      <FormSection title="Delivery Details" columns={3}>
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
        <ReadOnlyCell label="Delivery Note No" value={displayDocNo} emphasis="strong" />
        <LabelDropdown
          label="Against Sales Order"
          options={customerOrders}
          value={againstOrder}
          onChange={handleOrderChange}
          placeholder="Optional: Pull from Order..."
          emptyMessage="No open orders for customer"
        />

        <LabelTextBox
          label="Posting Date"
          required
          type="date"
          value={postingDate}
          onChange={(e) => setPostingDate(e.target.value)}
        />
        <LabelTextBox
          label="Posting Time"
          required
          type="time"
          value={postingTime}
          onChange={(e) => setPostingTime(e.target.value)}
        />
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

        <LabelTextBox
          label="Customer PO No"
          value={poNo}
          onChange={(e) => setPoNo(e.target.value)}
          placeholder="Reference PO number"
        />
        <LabelTextBox
          label="Carrier / Ship Via"
          value={carrier}
          onChange={(e) => setCarrier(e.target.value)}
          placeholder="e.g. BlueDart, Own Fleet"
        />
        <LabelTextBox
          label="Tracking / LR No"
          value={trackingNo}
          onChange={(e) => setTrackingNo(e.target.value)}
          placeholder="Dispatch tracking ID"
        />

        <LabelDropdown
          label="Currency"
          options={CURRENCIES}
          value={currency}
          clearable={false}
          onChange={(val) => setCurrency(val || 'INR')}
        />
        <LabelTextBox
          label="Contact Person"
          value={contactPerson}
          onChange={(e) => setContactPerson(e.target.value)}
          placeholder="Receiving contact"
        />
      </FormSection>

      <FormSection
        title="Delivered Items"
        description={
          againstOrder && rows.length > 0 && rows.every((r) => Number(r.pendingQty) === 0)
            ? 'All ordered qty has been delivered; enter a value above 0 only if over-delivering.'
            : 'Pre-filled with remaining undelivered quantities from the linked Sales Order.'
        }
      >
        <EditableGrid
          columns={columns}
          rows={rows}
          onAddRow={handleAddRow}
          addRowLabel="Add Item Row"
          footerLeft={
            <span style={{ fontSize: '0.82rem', color: 'var(--erp-text-muted)' }}>
              Total Delivered Qty: <strong>{totals.totalQty}</strong>
            </span>
          }
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Addresses & Instructions" columns={2}>
          <LabelTextArea
            label="Shipping Address"
            rows={2}
            value={shippingAddress}
            onChange={(e) => setShippingAddress(e.target.value)}
            placeholder="Delivery destination..."
          />
          <LabelTextArea
            label="Billing Address"
            rows={2}
            value={billingAddress}
            onChange={(e) => setBillingAddress(e.target.value)}
            placeholder="Customer billing address..."
          />
          <LabelTextArea
            label="Delivery Instructions / Remarks"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Gate pass, unloading notes..."
          />
        </FormSection>

        <FormSection title="Delivery Summary" columns={1}>
          <TotalsSummary
            rows={[
              { label: 'Total Qty Delivered', value: totals.totalQty },
              { label: 'Net Subtotal', value: formatMoney(totals.netSubtotal, currency) },
              { label: 'Estimated Taxes', value: formatMoney(totals.taxTotal, currency) },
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
