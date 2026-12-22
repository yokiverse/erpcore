import { useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, ActionButton } from '../../components/commonItems.tsx';
import { fetchEmployeeDetail } from '../../components/hrm.js';
import { formatMoney } from '../hrmConstants.js';

export default function ViewEmployee({ employeeCode, onClose, onEdit }) {
  const [emp, setEmp] = useState(null);
  const [loading, setLoading] = useState(Boolean(employeeCode));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!employeeCode) return;
    let active = true;
    fetchEmployeeDetail(employeeCode).then((res) => {
      if (!active) return;
      if (res.ok) { setEmp(res.data); setError(''); } else { setError(res.error || 'Could not load employee.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [employeeCode]);

  const gross = emp ? Number(emp.basic_salary || 0) + Number(emp.hra_allowance || 0) + Number(emp.other_allowance || 0) : 0;

  return (
    <Modal
      open={Boolean(employeeCode)}
      onClose={onClose}
      title={emp ? `${emp.employee_code} · ${emp.full_name}` : employeeCode}
      subtitle="Employee Profile"
      status={emp?.status}
      statusTone={emp?.status === 'Active' ? 'submitted' : emp?.status === 'On Leave' ? 'warning' : 'draft'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group" />
          <div className="erp-modal-footer-group">
            {emp && onEdit && <ActionButton variant="secondary" icon={<Pencil size={14} />} label="Edit" onClick={() => onEdit(emp.employee_code)} />}
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading profile...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!loading && emp && (
        <>
          <FormSection title="Overview" columns={3}>
            <ReadOnlyCell label="Employee Code" value={emp.employee_code} emphasis="strong" />
            <ReadOnlyCell label="Full Name" value={emp.full_name} emphasis="strong" />
            <ReadOnlyCell label="Date of Joining" value={emp.date_of_joining} />
            <ReadOnlyCell label="Department" value={emp.department || '—'} />
            <ReadOnlyCell label="Designation" value={emp.designation || '—'} />
            <ReadOnlyCell label="Employment Type" value={emp.employment_type} />
            <ReadOnlyCell label="Mobile" value={emp.mobile || '—'} />
            <ReadOnlyCell label="Work Email" value={emp.email || '—'} />
            <ReadOnlyCell label="Reports To" value={emp.reports_to || '—'} />
            <ReadOnlyCell label="Monthly Gross" value={formatMoney(gross, emp.currency)} emphasis="accent" />
            <ReadOnlyCell label="Salary Mode" value={emp.salary_mode || '—'} />
            <ReadOnlyCell label="Bank Account" value={[emp.bank_name, emp.bank_account_no].filter(Boolean).join(' · ') || '—'} />
          </FormSection>

          <FormSection title="Emergency & Address" columns={2}>
            <ReadOnlyCell label="Emergency Contact" value={[emp.emergency_contact_name, emp.emergency_phone].filter(Boolean).join(' · ') || '—'} />
            <ReadOnlyCell label="Address" value={emp.address || '—'} />
          </FormSection>

          <FormSection title="Recent Attendance">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead><tr><th>Date</th><th>Status</th><th>Check In</th><th>Check Out</th><th>Hours</th></tr></thead>
                <tbody>
                  {(emp.recent_attendance || []).length === 0 ? (
                    <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No attendance records yet.</td></tr>
                  ) : emp.recent_attendance.map((a) => (
                    <tr key={a.id}>
                      <td>{a.attendance_date}</td>
                      <td><strong>{a.status}</strong></td>
                      <td>{a.check_in || '—'}</td>
                      <td>{a.check_out || '—'}</td>
                      <td>{Number(a.working_hours || 0)}h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </FormSection>
        </>
      )}
    </Modal>
  );
}
