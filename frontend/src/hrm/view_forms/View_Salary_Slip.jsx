import { useEffect, useState } from 'react';
import { AlertCircle, Pencil, CheckCircle2 } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, TotalsSummary, ActionButton, RevisionHistoryBar } from '../../components/commonItems.tsx';
import { fetchSalarySlipDetail, markSalarySlipPaid } from '../../components/hrm.js';
import { usePermissions } from '../../components/permissions.js';
import { formatMoney, getMonthName } from '../hrmConstants.js';

export default function ViewSalarySlip({ docNo, onClose, onEdit, onSelectDoc, onUpdated }) {
  const { canEdit } = usePermissions();
  const canEditDoc = canEdit('hrm.payroll');
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchSalarySlipDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) { setDoc(res.data); setError(''); } else { setError(res.error || 'Could not load Salary Slip.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  const handleMarkPaid = async () => {
    setPaying(true);
    const res = await markSalarySlipPaid(docNo, { payment_mode: doc?.payment_mode || 'Bank Transfer' });
    setPaying(false);
    if (!res.ok) { setError(res.error || 'Could not mark as paid.'); return; }
    onUpdated?.();
    onClose?.();
  };

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Salary Slip"
      status={doc?.status}
      statusTone={doc?.status === 'Paid' || doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group">
            {canEditDoc && doc && doc.status === 'Submitted' && (
              <ActionButton size="sm" variant="primary" icon={<CheckCircle2 size={14} />} label="Mark as Paid" loading={paying} onClick={handleMarkPaid} />
            )}
          </div>
          <div className="erp-modal-footer-group">
            {doc && onEdit && (
              <ActionButton variant="secondary" icon={<Pencil size={14} />} label={doc.status === 'Submitted' ? 'Revise' : 'Edit'} disabled={doc.status === 'Cancelled' || doc.status === 'Paid'} onClick={() => onEdit(doc.doc_no)} />
            )}
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading payslip...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!loading && doc && (
        <>
          <RevisionHistoryBar chain={doc.revision_chain} currentDocNo={doc.doc_no} amendedFrom={doc.amended_from} amendedTo={doc.amended_to} cancelReason={doc.cancel_reason} onSelectDoc={onSelectDoc} />
          <FormSection title="Employee & Period" columns={3}>
            <ReadOnlyCell label="Employee" value={`${doc.employee_code} · ${doc.employee_name}`} emphasis="strong" />
            <ReadOnlyCell label="Period" value={`${getMonthName(doc.payroll_month)} ${doc.payroll_year}`} emphasis="strong" />
            <ReadOnlyCell label="Department" value={doc.department || '—'} />
            <ReadOnlyCell label="Designation" value={doc.designation || '—'} />
            <ReadOnlyCell label="Payment Mode" value={doc.payment_mode || '—'} />
            <ReadOnlyCell label="Payment Date" value={doc.payment_date || '—'} />
          </FormSection>

          <FormSection title="Attendance Summary" columns={6}>
            <ReadOnlyCell label="Working" value={Number(doc.working_days || 0)} />
            <ReadOnlyCell label="Present" value={Number(doc.present_days || 0)} />
            <ReadOnlyCell label="Half Day" value={Number(doc.half_days || 0)} />
            <ReadOnlyCell label="Paid Leave" value={Number(doc.paid_leave_days || 0)} />
            <ReadOnlyCell label="Unpaid" value={Number(doc.unpaid_leave_days || 0)} />
            <ReadOnlyCell label="Absent" value={Number(doc.absent_days || 0)} />
          </FormSection>

          <FormSection title="Salary Breakdown">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead><tr><th>#</th><th>Type</th><th>Component</th><th>Amount</th></tr></thead>
                <tbody>
                  {(doc.components || []).map((c) => (
                    <tr key={c.id || c.idx}>
                      <td>{c.idx}</td>
                      <td>
                        <span className={`erp-status-badge erp-status-${c.component_type === 'Deduction' ? 'cancelled' : 'submitted'}`}>
                          {c.component_type}
                        </span>
                      </td>
                      <td>{c.component_name}</td>
                      <td><strong>{formatMoney(c.amount, doc.currency)}</strong></td>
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
                { label: 'Gross Earnings', value: formatMoney(doc.gross_earnings, doc.currency) },
                { label: 'Total Deductions', value: `-${formatMoney(doc.total_deductions, doc.currency)}` },
                { label: 'Net Pay', value: formatMoney(doc.net_pay, doc.currency), emphasis: 'accent', divider: true },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
