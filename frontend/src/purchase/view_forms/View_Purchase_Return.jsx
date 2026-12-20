import { useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, TotalsSummary, ActionButton, RevisionHistoryBar } from '../../components/commonItems.tsx';
import { fetchPurchaseReturnDetail } from '../../components/purchase.js';
import { formatMoney } from '../purchaseMockData.js';

export default function ViewPurchaseReturn({ docNo, onClose, onEdit, onSelectDoc }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchPurchaseReturnDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) { setDoc(res.data); setError(''); } else { setError(res.error || 'Could not load Purchase Return details.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Purchase Return / Debit Note"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : 'warning'}
      footer={
        <>
          {doc && onEdit && <ActionButton variant="secondary" icon={<Pencil size={14} />} label={doc.status === 'Submitted' ? 'Revise' : 'Edit'} disabled={doc.status === 'Cancelled'} onClick={() => onEdit(doc.doc_no)} />}
          <ActionButton variant="outline" label="Close" onClick={onClose} />
        </>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading details...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!loading && doc && (
        <>
          <RevisionHistoryBar chain={doc.revision_chain} currentDocNo={doc.doc_no} amendedFrom={doc.amended_from} amendedTo={doc.amended_to} cancelReason={doc.cancel_reason} onSelectDoc={onSelectDoc} />
          <FormSection title="Return Details" columns={3}>
            <ReadOnlyCell label="Supplier Name" value={doc.supplier_name} emphasis="strong" />
            <ReadOnlyCell label="Debit Note No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Return Against" value={doc.return_against_no} />
            <ReadOnlyCell label="Return Date" value={doc.posting_date} />
            <ReadOnlyCell label="Return Reason" value={doc.return_reason || '—'} />
            <ReadOnlyCell label="Currency" value={doc.currency} />
            <ReadOnlyCell label="Return Stock" value={doc.return_stock ? 'Yes' : 'No'} />
            <ReadOnlyCell label="Return Warehouse" value={doc.return_warehouse || '—'} />
          </FormSection>

          <FormSection title="Returned Items">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr><th>#</th><th>Item Code</th><th>Description</th><th>Original Qty</th><th>Return Qty</th><th>UOM</th><th>Rate</th><th>Tax %</th><th>Debit Amount</th></tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr><td colSpan={9} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No returned items.</td></tr>
                  ) : (
                    doc.details.map((row) => (
                      <tr key={row.id || row.idx}>
                        <td>{row.idx}</td><td><strong>{row.item_code}</strong></td><td>{row.description || '—'}</td>
                        <td>{Number(row.original_qty || 0)}</td><td>{Number(row.return_qty || 0)}</td><td>{row.uom}</td>
                        <td>{formatMoney(row.rate, doc.currency)}</td><td>{Number(row.tax_rate || 0)}%</td>
                        <td><strong>{formatMoney(row.line_amount, doc.currency)}</strong></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </FormSection>

          <div className="erp-form-split-bottom">
            <FormSection title="Remarks" columns={1}><ReadOnlyCell label="Debit Note Notes" value={doc.remarks || '—'} /></FormSection>
            <TotalsSummary
              rows={[
                { label: 'Total Return Qty', value: Number(doc.total_qty || 0) },
                { label: 'Net Reversal Subtotal', value: formatMoney(doc.net_subtotal, doc.currency) },
                { label: 'Tax Reversal', value: formatMoney(doc.tax_total, doc.currency) },
                { label: 'Total Debit Note', value: formatMoney(doc.grand_total, doc.currency), emphasis: 'accent', divider: true },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
