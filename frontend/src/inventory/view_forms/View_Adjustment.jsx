import { useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, TotalsSummary, ActionButton, RevisionHistoryBar } from '../../components/commonItems.tsx';
import { fetchAdjustmentDetail } from '../../components/inventory.js';
import { formatMoney } from '../inventoryMockData.js';

export default function ViewAdjustment({ docNo, onClose, onEdit, onSelectDoc }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchAdjustmentDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) {
        setDoc(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load adjustment details.');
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
      subtitle="Inventory Adjustment"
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
          <FormSection title="Adjustment Details" columns={3}>
            <ReadOnlyCell label="Adjustment No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Adjustment Type" value={doc.adjustment_type} />
            <ReadOnlyCell label="Warehouse" value={doc.warehouse} />
            <ReadOnlyCell label="Posting Date" value={doc.posting_date} />
            <ReadOnlyCell label="Posting Time" value={doc.posting_time || '—'} />
            <ReadOnlyCell label="Adjustment Account" value={doc.adjustment_account || '—'} />
          </FormSection>

          <FormSection title="Adjusted Items">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Item Code</th>
                    <th>Warehouse</th>
                    <th>Current Qty</th>
                    <th>New Qty</th>
                    <th>Diff Qty</th>
                    <th>UOM</th>
                    <th>Unit Rate</th>
                    <th>Value Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr><td colSpan={9} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No items.</td></tr>
                  ) : (
                    doc.details.map((row) => {
                      const diff = Number(row.qty_diff || 0);
                      return (
                        <tr key={row.id || row.idx}>
                          <td>{row.idx}</td>
                          <td><strong>{row.item_code}</strong></td>
                          <td>{row.warehouse}</td>
                          <td>{Number(row.current_qty || 0)}</td>
                          <td>{Number(row.new_qty || 0)}</td>
                          <td style={{ fontWeight: 600, color: diff > 0 ? 'var(--erp-success-text, #15803d)' : diff < 0 ? 'var(--erp-danger-text, #b91c1c)' : 'inherit' }}>
                            {diff > 0 ? `+${diff}` : diff}
                          </td>
                          <td>{row.uom}</td>
                          <td>{formatMoney(row.unit_rate, 'INR')}</td>
                          <td><strong>{formatMoney(row.value_diff, 'INR')}</strong></td>
                        </tr>
                      );
                    })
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
                { label: 'Total Items', value: doc.total_items ?? (doc.details || []).length },
                { label: 'Net Qty Difference', value: Number(doc.net_qty_diff || 0) > 0 ? `+${Number(doc.net_qty_diff)}` : Number(doc.net_qty_diff || 0) },
                { label: 'Total Value Diff', value: formatMoney(doc.total_value_diff, 'INR'), emphasis: 'accent', divider: true },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
