import { useState } from 'react';
import { AlertCircle, Users, Trash2, RefreshCw } from 'lucide-react';
import { TransactionFormButton, ActionButton, LabelTextBox, LabelDropdown } from '../../components/commonItems.tsx';
import { deleteAttendance } from '../../components/hrm.js';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter } from '../../components/InfiniteScrollFooter.jsx';
import CreateAttendance from '../create_forms/Create_Attendance.jsx';
import { ATTENDANCE_STATUSES } from '../hrmConstants.js';

export default function TabAttendance() {
  const { canCreate, canDelete } = usePermissions();
  const canCreateDoc = canCreate('hrm.attendance');
  const canDeleteDoc = canDelete('hrm.attendance');

  const [formMode, setFormMode] = useState(null); // null | 'single' | 'bulk'
  const [filterDate, setFilterDate] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['hrm', 'attendance'],
    endpoint: '/hrm/attendance/',
    params: {
      attendance_date: filterDate,
      status: filterStatus,
      q: debouncedSearch,
    },
    getItemId: (r) => String(r.id),
  });

  if (formMode) {
    return (
      <CreateAttendance
        initialMode={formMode}
        onCancel={() => setFormMode(null)}
        onSave={() => { setFormMode(null); list.invalidate(); }}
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
        {canCreateDoc && (
          <div style={{ display: 'flex', gap: '8px' }}>
            <ActionButton variant="outline" icon={<Users size={15} />} label="Bulk Mark" onClick={() => setFormMode('bulk')} />
            <TransactionFormButton label="Mark Attendance" onClick={() => setFormMode('single')} />
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 230px))', gap: '12px', marginTop: '14px', alignItems: 'end' }}>
        <LabelTextBox label="Employee" size="sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or code..." />
        <LabelTextBox label="Date" size="sm" type="date" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} />
        <LabelDropdown label="Status" size="sm" options={ATTENDANCE_STATUSES} value={filterStatus || null} onChange={(val) => setFilterStatus(val || '')} placeholder="All statuses" />
        <ActionButton size="sm" variant="secondary" icon={<RefreshCw size={14} />} label="Refresh" onClick={() => list.invalidate()} />
      </div>

      {list.isError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{list.error || 'Could not load attendance.'}</span></div>}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading attendance...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No attendance entries match your filter.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr><th>Date</th><th>Code</th><th>Employee</th><th>Status</th><th>Check In</th><th>Check Out</th><th>Hours</th><th>Remarks</th><th></th></tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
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
                      {canDeleteDoc && (
                        <ActionButton
                          size="sm"
                          variant="ghost"
                          iconOnly
                          title="Delete entry"
                          icon={<Trash2 size={14} />}
                          onClick={async () => {
                            await deleteAttendance(rec.id);
                            list.invalidate();
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />
        </>
      )}
    </div>
  );
}
