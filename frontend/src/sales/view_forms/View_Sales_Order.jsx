import { useEffect, useState } from 'react';
import { AlertCircle, Pencil, Truck, FileText, CreditCard } from 'lucide-react';
import {
  Modal,
  FormSection,
  ReadOnlyCell,
  TotalsSummary,
  ActionButton,
  RevisionHistoryBar,
} from '../../components/commonItems.tsx';
import { fetchSalesOrderDetail } from '../../components/sales.js';
import { formatMoney } from '../salesMockData.js';

export default function ViewSalesOrder({ docNo, onClose, onEdit, onSelectDoc, onMakeAction }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchSalesOrderDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) {
        setDoc(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load Sales Order details.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [docNo]);

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Sales Order"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group">
            {doc && (
              <>
                <ActionButton
                  size="sm"
                  variant="outline"
                  icon={<Truck size={14} />}
                  label="Make Sales Delivery"
                  disabled={doc.status !== 'Submitted'}
                  title={
                    doc.status === 'Submitted'
                      ? 'Create Sales Delivery from this order'
                      : 'Submit this order first'
                  }
                  onClick={() => onMakeAction?.('delivery', doc.doc_no)}
                />
                <ActionButton
                  size="sm"
                  variant="outline"
                  icon={<FileText size={14} />}
                  label="Make Sales Invoice"
                  disabled={doc.status !== 'Submitted'}
                  title={
                    doc.status === 'Submitted'
                      ? 'Create Sales Invoice from this order'
                      : 'Submit this order first'
                  }
                  onClick={() => onMakeAction?.('invoice', doc.doc_no)}
                />
                <ActionButton
                  size="sm"
                  variant="outline"
                  icon={<CreditCard size={14} />}
                  label="Make Sales Payment"
                  disabled={doc.status !== 'Submitted'}
                  title={
                    doc.status === 'Submitted'
                      ? 'Record Sales Payment for this order'
                      : 'Submit this order first'
                  }
                  onClick={() => onMakeAction?.('payment', doc.doc_no)}
                />
              </>
            )}
          </div>
          <div className="erp-modal-footer-group">
            {doc && onEdit && (
              <ActionButton
                variant="secondary"
                icon={<Pencil size={14} />}
                label={doc.status === 'Submitted' ? 'Revise' : 'Edit'}
                disabled={doc.status === 'Cancelled'}
                title={
                  doc.status === 'Cancelled'
                    ? 'Cancelled documents cannot be edited'
                    : doc.status === 'Submitted'
                      ? 'Cancel and create a new /1, /2, /3 revision'
                      : 'Edit draft'
                }
                onClick={() => onEdit(doc.doc_no)}
              />
            )}
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading details...</div>}

      {!loading && error && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {!loading && doc && (
        <>
          <RevisionHistoryBar
            chain={doc.revision_chain}
            currentDocNo={doc.doc_no}
            amendedFrom={doc.amended_from}
            amendedTo={doc.amended_to}
            cancelReason={doc.cancel_reason}
            onSelectDoc={onSelectDoc}
          />
          <FormSection title="Order Details" columns={3}>
            <ReadOnlyCell label="Customer Name" value={doc.customer_name} emphasis="strong" />
            <ReadOnlyCell label="Order No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Order Type" value={doc.order_type} />
            <ReadOnlyCell label="Transaction Date" value={doc.transaction_date} />
            <ReadOnlyCell label="Expected Delivery" value={doc.expected_delivery_date || '—'} />
            <ReadOnlyCell label="Warehouse" value={doc.warehouse || '—'} />
            <ReadOnlyCell label="Customer PO No" value={doc.po_no || '—'} />
            <ReadOnlyCell label="Currency" value={doc.currency} />
            <ReadOnlyCell label="Payment Terms" value={doc.payment_terms || '—'} />
            <ReadOnlyCell label="Contact Person" value={doc.contact_person || '—'} />
            <ReadOnlyCell label="Price List" value={doc.price_list || '—'} />
          </FormSection>

          <FormSection title="Items">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Item Code</th>
                    <th>Description</th>
                    <th>Qty</th>
                    <th>Delivered</th>
                    <th>Remaining</th>
                    <th>UOM</th>
                    <th>Rate</th>
                    <th>Disc %</th>
                    <th>Tax %</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr>
                      <td colSpan={11} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>
                        No line items.
                      </td>
                    </tr>
                  ) : (
                    doc.details.map((row) => {
                      const ordered = Number(row.qty || 0);
                      const delivered = Number(row.qty_received || 0);
                      const remaining =
                        row.remaining_qty !== undefined
                          ? Math.max(0, Number(row.remaining_qty) || 0)
                          : Math.max(0, ordered - delivered);
                      const over = Math.max(0, delivered - ordered);
                      return (
                        <tr key={row.id || row.idx}>
                          <td>{row.idx}</td>
                          <td><strong>{row.item_code}</strong></td>
                          <td>{row.description || '—'}</td>
                          <td>{ordered}</td>
                          <td>
                            {delivered}
                            {over > 0 && (
                              <span
                                style={{
                                  marginLeft: '6px',
                                  fontSize: '0.72rem',
                                  color: 'var(--erp-warning-text)',
                                  fontWeight: 600,
                                }}
                              >
                                (+{over} over)
                              </span>
                            )}
                          </td>
                          <td><strong>{remaining}</strong></td>
                          <td>{row.uom}</td>
                          <td>{formatMoney(row.rate, doc.currency)}</td>
                          <td>{Number(row.discount_pct || 0)}%</td>
                          <td>{Number(row.tax_rate || 0)}%</td>
                          <td><strong>{formatMoney(row.line_amount, doc.currency)}</strong></td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </FormSection>

          <div className="erp-form-split-bottom">
            <FormSection title="Address & Notes" columns={2}>
              <ReadOnlyCell label="Billing Address" value={doc.billing_address || '—'} />
              <ReadOnlyCell label="Shipping Address" value={doc.shipping_address || '—'} />
              <ReadOnlyCell label="Terms & Conditions" value={doc.terms || '—'} />
              <ReadOnlyCell label="Remarks" value={doc.remarks || '—'} />
            </FormSection>

            <TotalsSummary
              rows={[
                { label: 'Total Quantity', value: Number(doc.total_qty || 0) },
                { label: 'Net Subtotal', value: formatMoney(doc.net_subtotal, doc.currency) },
                { label: 'Tax Total', value: formatMoney(doc.tax_total, doc.currency) },
                { label: 'Rounding Adjustment', value: formatMoney(doc.rounding_adjustment, doc.currency) },
                {
                  label: 'Grand Total',
                  value: formatMoney(doc.grand_total, doc.currency),
                  emphasis: 'accent',
                  divider: true,
                },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
