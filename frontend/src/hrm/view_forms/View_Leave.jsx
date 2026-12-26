import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, LabelTextBox, ActionButton } from '../../components/commonItems.tsx';
import { fetchLeaveDetail, decideLeave } from '../../components/hrm.js';
import { usePermissions } from '../../components/permissions.js';

export default function ViewLeave({ docNo, onClose, onUpdated }) {
  const { canEdit } = usePermissions();
  const canEditDoc = canEdit('hrm.leave');
  const [doc, setDoc] = useState(null);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(Boolean(docNo));
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchLeaveDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) { setDoc(res.data); setError(''); } else { setError(res.error || 'Could not load leave request.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  const handleDecision = async (action) => {
    setActing(true);
    setError('');
    const res = await decideLeave(docNo, action, note);
    setActing(false);
    if (!res.ok) { setError(res.error || 'Could not update leave request.'); return; }
    onUpdated?.();
    onClose?.();
  };

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      width={660}
      title={doc?.doc_no || docNo}
      subtitle="Leave Request"
      status={doc?.status}
      statusTone={doc?.status === 'Approved' ? 'submitted' : doc?.status === 'Rejected' || doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group">
            {canEditDoc && doc && doc.status === 'Pending' && (
              <>
                <ActionButton size="sm" variant="primary" icon={<CheckCircle2 size={14} />} label="Approve" loading={acting} onClick={() => handleDecision('Approve')} />
                <ActionButton size="sm" variant="danger" icon={<XCircle size={14} />} label="Reject" loading={acting} onClick={() => handleDecision('Reject')} />
              </>
            )}
            {canEditDoc && doc && doc.status === 'Approved' && (
              <ActionButton size="sm" variant="danger" icon={<XCircle size={14} />} label="Cancel Leave" loading={acting} onClick={() => handleDecision('Cancel')} />
            )}
          </div>
          <div className="erp-modal-footer-group">
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading leave request...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!loading && doc && (
        <>
          <FormSection title="Request Details" columns={2}>
            <ReadOnlyCell label="Employee" value={`${doc.employee_code} · ${doc.employee_name}`} emphasis="strong" />
            <ReadOnlyCell label="Leave Type" value={doc.leave_type} />
            <ReadOnlyCell label="From Date" value={doc.from_date} />
            <ReadOnlyCell label="To Date" value={doc.to_date} />
            <ReadOnlyCell label="Working Days" value={Number(doc.total_days || 0)} emphasis="accent" />
            <ReadOnlyCell label="Status" value={doc.status} />
          </FormSection>
          <FormSection title="Reason & Notes" columns={1}>
            <ReadOnlyCell label="Reason" value={doc.reason || '—'} />
            {doc.decision_note && <ReadOnlyCell label="Decision Note" value={doc.decision_note} />}
            {(doc.status === 'Pending' || doc.status === 'Approved') && (
              <LabelTextBox label="Decision / Approval Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional comment..." />
            )}
          </FormSection>
        </>
      )}
    </Modal>
  );
}
