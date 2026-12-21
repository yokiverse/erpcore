import { useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, TotalsSummary, ActionButton, RevisionHistoryBar } from '../../components/commonItems.tsx';
import { fetchDisposalDetail } from '../../components/inventory.js';
import { formatMoney } from '../inventoryMockData.js';

export default function ViewDisposal({ docNo, onClose, onEdit, onSelectDoc }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchDisposalDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) {
        setDoc(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load disposal details.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Inventory Disposal"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group" />
          <div className="erp-modal-footer-group">
            {doc && onEdit && (
              <ActionButton
                variant="secondary"
                icon={<Pencil size={14} />}
                label={doc.status === 'Submitted' ? 'Revise' : 'Edit'}
                disabled={doc.status === 'Cancelled'}
                onClick={() => onEdit(doc.doc_no)}
              />
            )}
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading details...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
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
          <FormSection title="Disposal Details" columns={3}>
            <ReadOnlyCell label="Disposal No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Source Warehouse" value={doc.source_warehouse} />
            <ReadOnlyCell label="Disposal Reason" value={doc.disposal_reason} />
            <ReadOnlyCell label="Posting Date" value={doc.posting_date} />
            <ReadOnlyCell label="Posting Time" value={doc.posting_time || '—'} />
            <ReadOnlyCell label="Write-Off Account" value={doc.write_off_account || '—'} />
            <ReadOnlyCell label="Approved By" value={doc.approved_by || '—'} />
          </FormSection>

          <FormSection title="Disposed Items">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Item Code</th>
                    <th>Warehouse</th>
                    <th>Available Qty</th>
                    <th>Disposed Qty</th>
                    <th>UOM</th>
                    <th>Unit Rate</th>
                    <th>Loss Value</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No items.</td></tr>
                  ) : (
                    doc.details.map((row) => (
                      <tr key={row.id || row.idx}>
                        <td>{row.idx}</td>
                        <td><strong>{row.item_code}</strong></td>
                        <td>{row.warehouse}</td>
                        <td>{Number(row.available_qty || 0)}</td>
                        <td style={{ color: 'var(--erp-danger-text, #b91c1c)', fontWeight: 600 }}>-{Number(row.dispose_qty || 0)}</td>
                        <td>{row.uom}</td>
                        <td>{formatMoney(row.unit_rate, 'INR')}</td>
                        <td><strong>{formatMoney(row.loss_value, 'INR')}</strong></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </FormSection>

          <div className="erp-form-split-bottom">
            <FormSection title="Notes" columns={1}>
              <ReadOnlyCell label="Remarks" value={doc.remarks || '—'} />
            </FormSection>
            <TotalsSummary
              rows={[
                { label: 'Total Disposed Qty', value: Number(doc.total_qty || 0) },
                { label: 'Total Loss Value', value: formatMoney(doc.total_value, 'INR'), emphasis: 'accent', divider: true },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
