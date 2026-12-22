import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Users, Trash2, RefreshCw } from 'lucide-react';
import { TransactionFormButton, ActionButton, LabelTextBox, LabelDropdown } from '../../components/commonItems.tsx';
import { fetchAttendance, deleteAttendance } from '../../components/hrm.js';
import CreateAttendance from '../create_forms/Create_Attendance.jsx';
import { ATTENDANCE_STATUSES } from '../hrmConstants.js';

export default function TabAttendance() {
  const [formMode, setFormMode] = useState(null); // null | 'single' | 'bulk'
  const [filterDate, setFilterDate] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async (params = {}) => {
    setLoading(true);
    const clean = {};
    if (params.attendance_date) clean.attendance_date = params.attendance_date;
    if (params.status) clean.status = params.status;
    const res = await fetchAttendance(clean);
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load attendance.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchAttendance().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load attendance.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (formMode) {
    return (
      <CreateAttendance
        initialMode={formMode}
        onCancel={() => setFormMode(null)}
        onSave={() => { setFormMode(null); loadRecords({ attendance_date: filterDate, status: filterStatus }); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Attendance</h2>
          <p className="erp-tab-desc">Track daily presence, work-from-home, half days, and approved leaves.</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <ActionButton variant="outline" icon={<Users size={15} />} label="Bulk Mark" onClick={() => setFormMode('bulk')} />
          <TransactionFormButton label="Mark Attendance" onClick={() => setFormMode('single')} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 240px))', gap: '12px', marginTop: '14px', alignItems: 'end' }}>
        <LabelTextBox label="Date" size="sm" type="date" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} />
        <LabelDropdown label="Status" size="sm" options={ATTENDANCE_STATUSES} value={filterStatus || null} onChange={(val) => setFilterStatus(val || '')} placeholder="All statuses" />
        <ActionButton size="sm" variant="secondary" icon={<RefreshCw size={14} />} label="Apply Filter" onClick={() => loadRecords({ attendance_date: filterDate, status: filterStatus })} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading attendance...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No attendance entries yet. Click <strong>Mark Attendance</strong> or <strong>Bulk Mark</strong>.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Date</th><th>Code</th><th>Employee</th><th>Status</th><th>Check In</th><th>Check Out</th><th>Hours</th><th>Remarks</th><th></th></tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id}>
                  <td>{rec.attendance_date}</td>
                  <td><strong>{rec.employee_code}</strong></td>
                  <td>{rec.employee_name}</td>
                  <td><span className={`erp-status-badge erp-status-${rec.status === 'Present' || rec.status === 'Work From Home' ? 'submitted' : rec.status === 'Absent' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                  <td>{rec.check_in || '—'}</td>
                  <td>{rec.check_out || '—'}</td>
                  <td>{Number(rec.working_hours || 0)}h</td>
                  <td>{rec.remarks || '—'}</td>
                  <td>
                    <ActionButton
                      size="sm"
                      variant="ghost"
                      iconOnly
                      title="Delete entry"
                      icon={<Trash2 size={14} />}
                      onClick={async () => {
                        await deleteAttendance(rec.id);
                        loadRecords({ attendance_date: filterDate, status: filterStatus });
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
