import { useEffect, useState } from 'react';
import { AlertCircle, Pencil, PackageMinus, Factory } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, TotalsSummary, ActionButton, RevisionHistoryBar } from '../../components/commonItems.tsx';
import { fetchWorkOrderDetail } from '../../components/manufacturing.js';
import { formatMoney } from '../manufacturingConstants.js';

export default function ViewWorkOrder({ docNo, onClose, onEdit, onSelectDoc, onMakeAction }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchWorkOrderDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) { setDoc(res.data); setError(''); } else { setError(res.error || 'Could not load Work Order.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Work Order"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group">
            {doc && onMakeAction && (
              <>
                <ActionButton size="sm" variant="outline" icon={<PackageMinus size={14} />} label="Make Material Issue" disabled={doc.status !== 'Submitted'} onClick={() => onMakeAction('material-issue', doc.doc_no)} />
                <ActionButton size="sm" variant="outline" icon={<Factory size={14} />} label="Make Production Entry" disabled={doc.status !== 'Submitted'} onClick={() => onMakeAction('production-entry', doc.doc_no)} />
              </>
            )}
          </div>
          <div className="erp-modal-footer-group">
            {doc && onEdit && (
              <ActionButton variant="secondary" icon={<Pencil size={14} />} label={doc.status === 'Submitted' ? 'Revise' : 'Edit'} disabled={doc.status === 'Cancelled'} onClick={() => onEdit(doc.doc_no)} />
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
          <RevisionHistoryBar chain={doc.revision_chain} currentDocNo={doc.doc_no} amendedFrom={doc.amended_from} amendedTo={doc.amended_to} cancelReason={doc.cancel_reason} onSelectDoc={onSelectDoc} />
          <FormSection title="Work Order Details" columns={3}>
            <ReadOnlyCell label="Work Order No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Manufactured Item" value={`${doc.production_item} · ${doc.item_name}`} emphasis="strong" />
            <ReadOnlyCell label="BOM No" value={doc.bom_no || '—'} />
            <ReadOnlyCell label="Qty to Produce" value={`${Number(doc.qty_to_produce || 0)} ${doc.uom}`} />
            <ReadOnlyCell label="Qty Produced" value={Number(doc.qty_produced || 0)} emphasis="accent" />
            <ReadOnlyCell label="Remaining" value={Number(doc.remaining_to_produce || 0)} />
            <ReadOnlyCell label="Source Warehouse" value={doc.source_warehouse} />
            <ReadOnlyCell label="FG Warehouse" value={doc.fg_warehouse} />
            <ReadOnlyCell label="Planned Start" value={doc.planned_start_date} />
          </FormSection>

          <FormSection title="Required Raw Materials">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr><th>#</th><th>Raw Material</th><th>Warehouse</th><th>Required</th><th>Issued</th><th>Remaining</th><th>UOM</th><th>Cost</th><th>Amount</th></tr>
                </thead>
                <tbody>
                  {(doc.details || []).map((row) => (
                    <tr key={row.id || row.idx}>
                      <td>{row.idx}</td>
                      <td><strong>{row.item_code}</strong></td>
                      <td>{row.source_warehouse}</td>
                      <td>{Number(row.required_qty || 0)}</td>
                      <td>{Number(row.qty_issued || 0)}</td>
                      <td><strong>{Number(row.remaining_to_issue || 0)}</strong></td>
                      <td>{row.uom}</td>
                      <td>{formatMoney(row.unit_rate, 'INR')}</td>
                      <td><strong>{formatMoney(row.amount, 'INR')}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </FormSection>

          <div className="erp-form-split-bottom">
            <FormSection title="Notes" columns={1}><ReadOnlyCell label="Remarks" value={doc.remarks || '—'} /></FormSection>
            <TotalsSummary
              rows={[
                { label: 'Planned Material Cost', value: formatMoney(doc.planned_material_cost, 'INR') },
                { label: 'Additional Cost', value: formatMoney(doc.additional_cost, 'INR') },
                { label: 'Total Planned Cost', value: formatMoney(doc.total_planned_cost, 'INR'), emphasis: 'accent', divider: true },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
