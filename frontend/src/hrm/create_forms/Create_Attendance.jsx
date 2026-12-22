import { useEffect, useState } from 'react';
import { Save, AlertCircle, Users } from 'lucide-react';
import {
  LabelTextBox,
  LabelDropdown,
  TextBox,
  SearchableDropdown,
  ActionButton,
  FormHeader,
  FormSection,
} from '../../components/commonItems.tsx';
import { ATTENDANCE_STATUSES, getTodayISO } from '../hrmConstants.js';
import { fetchEmployees, saveAttendance, saveBulkAttendance } from '../../components/hrm.js';

export default function CreateAttendance({ onCancel, onSave, initialMode = 'single' }) {
  const [mode, setMode] = useState(initialMode);
  const [employees, setEmployees] = useState([]);
  const [attendanceDate, setAttendanceDate] = useState(getTodayISO());

  // Single mode state
  const [employeeCode, setEmployeeCode] = useState(null);
  const [status, setStatus] = useState('Present');
  const [checkIn, setCheckIn] = useState('09:00');
  const [checkOut, setCheckOut] = useState('18:00');
  const [remarks, setRemarks] = useState('');

  // Bulk mode rows
  const [bulkRows, setBulkRows] = useState([]);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchEmployees().then((res) => {
      if (!active) return;
      if (res.ok) {
        const activeEmps = (res.data || []).filter((e) => e.status === 'Active' || e.status === 'On Leave');
        setEmployees(activeEmps);
        setBulkRows(
          activeEmps.map((e) => ({
            employee_code: e.employee_code,
            employee_name: e.full_name,
            department: e.department || '—',
            status: 'Present',
            check_in: '09:00',
            check_out: '18:00',
            remarks: '',
          }))
        );
      }
    });
    return () => { active = false; };
  }, []);

  const empOptions = employees.map((e) => ({
    value: e.employee_code,
    label: `${e.employee_code} · ${e.full_name}`,
    subtitle: e.department || e.designation || '',
  }));

  const handleBulkField = (idx, field, value) => {
    setBulkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    if (mode === 'single') {
      if (!employeeCode) { setErrorMsg('Please select an Employee.'); return; }
      setSaving(true);
      const res = await saveAttendance({
        employee_code: employeeCode,
        attendance_date: attendanceDate,
        status,
        check_in: checkIn,
        check_out: checkOut,
        remarks,
      });
      setSaving(false);
      if (!res.ok) { setErrorMsg(res.error || 'Could not save attendance.'); return; }
      onSave?.(res.data);
    } else {
      if (bulkRows.length === 0) { setErrorMsg('No active employees found for bulk attendance.'); return; }
      setSaving(true);
      const res = await saveBulkAttendance(
        bulkRows.map((r) => ({ ...r, attendance_date: attendanceDate }))
      );
      setSaving(false);
      if (!res.ok) { setErrorMsg(res.error || 'Could not save bulk attendance.'); return; }
      onSave?.(res.data);
    }
  };

  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton variant="primary" icon={<Save size={15} />} label={mode === 'bulk' ? `Save All (${bulkRows.length})` : 'Save Attendance'} loading={saving} onClick={handleSubmit} />
    </>
  );

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={mode === 'bulk' ? 'Bulk Mark Attendance' : 'Mark Attendance'}
        subtitle="Existing entry for the same employee & date will be updated."
        onBack={onCancel}
        actions={
          <>
            <ActionButton
              size="sm"
              variant={mode === 'bulk' ? 'secondary' : 'outline'}
              icon={<Users size={14} />}
              label={mode === 'bulk' ? 'Switch to Single' : 'Bulk Mark All'}
              onClick={() => setMode((m) => (m === 'bulk' ? 'single' : 'bulk'))}
            />
            {actionButtons}
          </>
        }
      />

      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      {mode === 'single' ? (
        <FormSection title="Attendance Entry" columns={3}>
          <LabelDropdown label="Employee" required options={empOptions} value={employeeCode} onChange={setEmployeeCode} placeholder="Select employee..." />
          <LabelTextBox label="Date" required type="date" value={attendanceDate} onChange={(e) => setAttendanceDate(e.target.value)} />
          <LabelDropdown label="Status" required options={ATTENDANCE_STATUSES} value={status} clearable={false} onChange={(val) => setStatus(val || 'Present')} />
          <LabelTextBox label="Check In" type="time" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
          <LabelTextBox label="Check Out" type="time" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
          <LabelTextBox label="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional note" />
        </FormSection>
      ) : (
        <FormSection title="Bulk Attendance Sheet" description="Pick the date and update status for each active employee.">
          <div style={{ maxWidth: '240px', marginBottom: '12px' }}>
            <LabelTextBox label="Attendance Date" required type="date" value={attendanceDate} onChange={(e) => setAttendanceDate(e.target.value)} />
          </div>
          <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
            <table className="erp-list-table">
              <thead>
                <tr><th>Code</th><th>Employee</th><th>Department</th><th>Status</th><th>Check In</th><th>Check Out</th><th>Remarks</th></tr>
              </thead>
              <tbody>
                {bulkRows.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No active employees yet. Add employees first.</td></tr>
                ) : (
                  bulkRows.map((row, idx) => (
                    <tr key={row.employee_code}>
                      <td><strong>{row.employee_code}</strong></td>
                      <td>{row.employee_name}</td>
                      <td>{row.department}</td>
                      <td style={{ minWidth: '150px' }}>
                        <SearchableDropdown size="sm" options={ATTENDANCE_STATUSES} value={row.status} clearable={false} onChange={(val) => handleBulkField(idx, 'status', val || 'Present')} />
                      </td>
                      <td style={{ width: '115px' }}><TextBox size="sm" type="time" value={row.check_in} onChange={(e) => handleBulkField(idx, 'check_in', e.target.value)} /></td>
                      <td style={{ width: '115px' }}><TextBox size="sm" type="time" value={row.check_out} onChange={(e) => handleBulkField(idx, 'check_out', e.target.value)} /></td>
                      <td style={{ minWidth: '150px' }}><TextBox size="sm" value={row.remarks} onChange={(e) => handleBulkField(idx, 'remarks', e.target.value)} placeholder="Optional" /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </FormSection>
      )}

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>
    </div>
  );
}
