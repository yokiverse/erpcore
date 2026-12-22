import { useEffect, useState } from 'react';
import { Save, AlertCircle } from 'lucide-react';
import {
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  ActionButton,
  FormHeader,
  FormSection,
} from '../../components/commonItems.tsx';
import { LEAVE_TYPES, getTodayISO } from '../hrmConstants.js';
import { fetchEmployees, createLeave } from '../../components/hrm.js';

export default function CreateLeave({ onCancel, onSave }) {
  const [employees, setEmployees] = useState([]);
  const [employeeCode, setEmployeeCode] = useState(null);
  const [leaveType, setLeaveType] = useState('Casual');
  const [fromDate, setFromDate] = useState(getTodayISO());
  const [toDate, setToDate] = useState(getTodayISO());
  const [reason, setReason] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchEmployees().then((res) => {
      if (!active) return;
      if (res.ok) setEmployees(res.data || []);
    });
    return () => { active = false; };
  }, []);

  const empOptions = employees.map((e) => ({
    value: e.employee_code,
    label: `${e.employee_code} · ${e.full_name}`,
    subtitle: e.department || '',
  }));

  const handleSubmit = async () => {
    if (!employeeCode) { setErrorMsg('Please select an Employee.'); return; }
    if (!fromDate || !toDate) { setErrorMsg('Please select From and To dates.'); return; }
    if (toDate < fromDate) { setErrorMsg('To Date cannot be earlier than From Date.'); return; }
    setErrorMsg('');
    setSaving(true);
    const res = await createLeave({
      employee_code: employeeCode,
      leave_type: leaveType,
      from_date: fromDate,
      to_date: toDate,
      reason,
    });
    setSaving(false);
    if (!res.ok) { setErrorMsg(res.error || 'Could not submit leave request.'); return; }
    onSave?.(res.data);
  };

  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton variant="primary" icon={<Save size={15} />} label="Submit Leave Request" loading={saving} onClick={handleSubmit} />
    </>
  );

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title="New Leave Request"
        subtitle="Approving a leave automatically marks those working days as On Leave in Attendance."
        onBack={onCancel}
        actions={actionButtons}
      />

      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Leave Details" columns={2}>
        <LabelDropdown label="Employee" required options={empOptions} value={employeeCode} onChange={setEmployeeCode} placeholder="Select employee..." />
        <LabelDropdown label="Leave Type" required options={LEAVE_TYPES} value={leaveType} clearable={false} onChange={(val) => setLeaveType(val || 'Casual')} />
        <LabelTextBox label="From Date" required type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); if (toDate < e.target.value) setToDate(e.target.value); }} />
        <LabelTextBox label="To Date" required type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
      </FormSection>

      <FormSection title="Reason" columns={1}>
        <LabelTextArea label="Reason for Leave" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional explanation..." />
      </FormSection>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>
    </div>
  );
}
