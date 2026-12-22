import { useEffect, useState } from 'react';
import { AlertCircle, Pencil, ClipboardList } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, TotalsSummary, ActionButton, RevisionHistoryBar } from '../../components/commonItems.tsx';
import { fetchBomDetail } from '../../components/manufacturing.js';
import { formatMoney } from '../manufacturingConstants.js';

export default function ViewBOM({ docNo, onClose, onEdit, onSelectDoc, onMakeWorkOrder }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchBomDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) { setDoc(res.data); setError(''); } else { setError(res.error || 'Could not load BOM.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Bill of Materials"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group">
            {doc && onMakeWorkOrder && (
              <ActionButton size="sm" variant="outline" icon={<ClipboardList size={14} />} label="Make Work Order" disabled={doc.status !== 'Submitted'} onClick={() => onMakeWorkOrder(doc.doc_no)} />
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
          <FormSection title="BOM Details" columns={3}>
            <ReadOnlyCell label="BOM No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Manufactured Item" value={`${doc.output_item_code} · ${doc.output_item_name}`} emphasis="strong" />
            <ReadOnlyCell label="Base Qty" value={`${Number(doc.base_qty || 1)} ${doc.uom}`} />
            <ReadOnlyCell label="Source Warehouse" value={doc.source_warehouse} />
            <ReadOnlyCell label="FG Warehouse" value={doc.fg_warehouse} />
            <ReadOnlyCell label="Flags" value={[doc.is_active ? 'Active' : 'Inactive', doc.is_default ? 'Default' : null].filter(Boolean).join(' · ')} />
          </FormSection>

          <FormSection title="Raw Material Components">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr><th>#</th><th>Item Code</th><th>Description</th><th>Qty</th><th>UOM</th><th>Warehouse</th><th>Unit Cost</th><th>Amount</th></tr>
                </thead>
                <tbody>
                  {(doc.details || []).map((row) => (
                    <tr key={row.id || row.idx}>
                      <td>{row.idx}</td>
                      <td><strong>{row.item_code}</strong></td>
                      <td>{row.description || row.item_name || '—'}</td>
                      <td>{Number(row.qty || 0)}</td>
                      <td>{row.uom}</td>
                      <td>{row.source_warehouse}</td>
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
                { label: 'Raw Material Cost', value: formatMoney(doc.raw_material_cost, 'INR') },
                { label: 'Additional Cost', value: formatMoney(doc.additional_cost, 'INR') },
                { label: 'Total BOM Cost', value: formatMoney(doc.total_cost, 'INR'), emphasis: 'strong', divider: true },
                { label: 'Cost Per Unit', value: formatMoney(doc.cost_per_unit, 'INR'), emphasis: 'accent' },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
