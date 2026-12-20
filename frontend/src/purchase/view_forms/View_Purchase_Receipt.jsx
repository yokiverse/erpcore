import { useEffect, useState } from 'react';
import { AlertCircle, Pencil, FileText, CreditCard } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, TotalsSummary, ActionButton, RevisionHistoryBar } from '../../components/commonItems.tsx';
import { fetchPurchaseReceiptDetail } from '../../components/purchase.js';
import { formatMoney } from '../purchaseMockData.js';

export default function ViewPurchaseReceipt({ docNo, onClose, onEdit, onSelectDoc, onMakeAction }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchPurchaseReceiptDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) { setDoc(res.data); setError(''); } else { setError(res.error || 'Could not load Purchase Receipt details.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Purchase Receipt"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group">
            {doc && (
              <>
                <ActionButton size="sm" variant="outline" icon={<FileText size={14} />} label="Make Purchase Invoice" disabled={doc.status !== 'Submitted'} onClick={() => onMakeAction?.('invoice', doc.doc_no)} />
                <ActionButton size="sm" variant="outline" icon={<CreditCard size={14} />} label="Make Purchase Payment" disabled={doc.status !== 'Submitted'} onClick={() => onMakeAction?.('payment', doc.doc_no)} />
              </>
            )}
          </div>
          <div className="erp-modal-footer-group">
            {doc && onEdit && <ActionButton variant="secondary" icon={<Pencil size={14} />} label={doc.status === 'Submitted' ? 'Revise' : 'Edit'} disabled={doc.status === 'Cancelled'} onClick={() => onEdit(doc.doc_no)} />}
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading details...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!loading && doc && (
        <>
          <RevisionHistoryBar chain={doc.revision_chain} currentDocNo={doc.doc_no} amendedFrom={doc.amended_from} amendedTo={doc.amended_to} cancelReason={doc.cancel_reason} onSelectDoc={onSelectDoc} />
          <FormSection title="Receipt Details" columns={3}>
            <ReadOnlyCell label="Supplier Name" value={doc.supplier_name} emphasis="strong" />
            <ReadOnlyCell label="Receipt No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Against Purchase Order" value={doc.against_order_no || '—'} />
            <ReadOnlyCell label="Posting Date" value={doc.posting_date} />
            <ReadOnlyCell label="Posting Time" value={doc.posting_time || '—'} />
            <ReadOnlyCell label="Target Warehouse" value={doc.target_warehouse || '—'} />
            <ReadOnlyCell label="Carrier" value={doc.carrier || '—'} />
            <ReadOnlyCell label="Tracking / LR No" value={doc.tracking_no || '—'} />
            <ReadOnlyCell label="Currency" value={doc.currency} />
            <ReadOnlyCell label="Supplier Ref No" value={doc.supplier_ref_no || '—'} />
            <ReadOnlyCell label="Contact Person" value={doc.contact_person || '—'} />
          </FormSection>

          <FormSection title="Received Items">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr><th>#</th><th>Item Code</th><th>Description</th><th>Received Qty</th><th>Invoiced</th><th>Remaining</th><th>UOM</th><th>Rate</th><th>Tax %</th><th>Amount</th></tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr><td colSpan={10} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No received items.</td></tr>
                  ) : (
                    doc.details.map((row) => {
                      const received = Number(row.received_qty || 0);
                      const invoiced = Number(row.qty_invoiced || 0);
                      const remaining = row.remaining_qty !== undefined ? Math.max(0, Number(row.remaining_qty) || 0) : Math.max(0, received - invoiced);
                      return (
                        <tr key={row.id || row.idx}>
                          <td>{row.idx}</td><td><strong>{row.item_code}</strong></td><td>{row.description || '—'}</td>
                          <td>{received}</td><td>{invoiced}</td><td><strong>{remaining}</strong></td><td>{row.uom}</td>
                          <td>{formatMoney(row.rate, doc.currency)}</td><td>{Number(row.tax_rate || 0)}%</td>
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
            <FormSection title="Addresses & Notes" columns={2}>
              <ReadOnlyCell label="Shipping Address" value={doc.shipping_address || '—'} />
              <ReadOnlyCell label="Billing Address" value={doc.billing_address || '—'} />
              <ReadOnlyCell label="Remarks" value={doc.remarks || '—'} />
            </FormSection>
            <TotalsSummary
              rows={[
                { label: 'Total Qty Received', value: Number(doc.total_qty || 0) },
                { label: 'Net Subtotal', value: formatMoney(doc.net_subtotal, doc.currency) },
                { label: 'Estimated Taxes', value: formatMoney(doc.tax_total, doc.currency) },
                { label: 'Grand Total', value: formatMoney(doc.grand_total, doc.currency), emphasis: 'accent', divider: true },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
