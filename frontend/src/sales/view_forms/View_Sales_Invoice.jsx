import { useEffect, useState } from 'react';
import { AlertCircle, Pencil, CreditCard, RotateCcw } from 'lucide-react';
import {
  Modal,
  FormSection,
  ReadOnlyCell,
  TotalsSummary,
  ActionButton,
  RevisionHistoryBar,
} from '../../components/commonItems.tsx';
import { fetchSalesInvoiceDetail } from '../../components/sales.js';
import { formatMoney } from '../salesMockData.js';

export default function ViewSalesInvoice({ docNo, onClose, onEdit, onSelectDoc, onMakeAction }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchSalesInvoiceDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) {
        setDoc(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load Sales Invoice details.');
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
      subtitle="Sales Invoice"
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
                  icon={<CreditCard size={14} />}
                  label="Make Sales Payment"
                  disabled={doc.status !== 'Submitted'}
                  title={
                    doc.status === 'Submitted'
                      ? 'Record Sales Payment for this invoice'
                      : 'Submit this invoice first'
                  }
                  onClick={() => onMakeAction?.('payment', doc.doc_no)}
                />
                <ActionButton
                  size="sm"
                  variant="outline"
                  icon={<RotateCcw size={14} />}
                  label="Make Sales Return"
                  disabled={doc.status !== 'Submitted'}
                  title={
                    doc.status === 'Submitted'
                      ? 'Create Sales Return / Credit Note for this invoice'
                      : 'Submit this invoice first'
                  }
                  onClick={() => onMakeAction?.('return', doc.doc_no)}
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
          <FormSection title="Invoice Details" columns={3}>
            <ReadOnlyCell label="Customer Name" value={doc.customer_name} emphasis="strong" />
            <ReadOnlyCell label="Invoice No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Reference Order" value={doc.reference_order_no || '—'} />
            <ReadOnlyCell label="Reference Delivery" value={doc.reference_delivery_no || '—'} />
            <ReadOnlyCell label="Posting Date" value={doc.posting_date} />
            <ReadOnlyCell label="Due Date" value={doc.due_date || '—'} />
            <ReadOnlyCell label="Payment Terms" value={doc.payment_terms || '—'} />
            <ReadOnlyCell label="Currency" value={doc.currency} />
            <ReadOnlyCell label="Debit To Account" value={doc.debit_to_account || '—'} />
            <ReadOnlyCell label="Update Stock" value={doc.update_stock ? 'Yes' : 'No'} />
            <ReadOnlyCell label="Tax Inclusive" value={doc.tax_inclusive ? 'Yes' : 'No'} />
            <ReadOnlyCell label="Source Warehouse" value={doc.source_warehouse || '—'} />
            <ReadOnlyCell label="Customer PO No" value={doc.po_no || '—'} />
          </FormSection>

          <FormSection title="Invoice Items">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Item Code</th>
                    <th>Description</th>
                    <th>Qty</th>
                    <th>Returned</th>
                    <th>Returnable</th>
                    <th>UOM</th>
                    <th>Rate</th>
                    <th>Tax %</th>
                    <th>Account</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr>
                      <td colSpan={11} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>
                        No invoice items.
                      </td>
                    </tr>
                  ) : (
                    doc.details.map((row) => {
                      const billed = Number(row.qty || 0);
                      const returned = Number(row.qty_returned || 0);
                      const returnable =
                        row.remaining_return_qty !== undefined
                          ? Math.max(0, Number(row.remaining_return_qty) || 0)
                          : Math.max(0, billed - returned);
                      return (
                        <tr key={row.id || row.idx}>
                          <td>{row.idx}</td>
                          <td><strong>{row.item_code}</strong></td>
                          <td>{row.description || '—'}</td>
                          <td>{billed}</td>
                          <td>{returned}</td>
                          <td><strong>{returnable}</strong></td>
                          <td>{row.uom}</td>
                          <td>{formatMoney(row.rate, doc.currency)}</td>
                          <td>{Number(row.tax_rate || 0)}%</td>
                          <td>{row.income_account || '—'}</td>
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
                {
                  label: 'Outstanding Amount',
                  value: formatMoney(doc.outstanding_amount, doc.currency),
                  emphasis: 'strong',
                },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
