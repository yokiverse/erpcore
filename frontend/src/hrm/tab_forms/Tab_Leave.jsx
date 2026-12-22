import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchLeaves, decideLeave } from '../../components/hrm.js';
import CreateLeave from '../create_forms/Create_Leave.jsx';
import ViewLeave from '../view_forms/View_Leave.jsx';

export default function TabLeave() {
  const [showCreate, setShowCreate] = useState(false);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchLeaves();
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load leave requests.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchLeaves().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load leave requests.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate) {
    return (
      <CreateLeave
        onCancel={() => setShowCreate(false)}
        onSave={() => { setShowCreate(false); loadRecords(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Leave Management</h2>
          <p className="erp-tab-desc">Approve or reject leave requests — approved leaves sync straight into Attendance.</p>
        </div>
        <TransactionFormButton label="New Leave Request" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading leave requests...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No leave requests yet. Click <strong>New Leave Request</strong> to add one.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Request No</th><th>Employee</th><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                  <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                  <td><strong>{rec.employee_name}</strong> ({rec.employee_code})</td>
                  <td>{rec.leave_type}</td>
                  <td>{rec.from_date}</td>
                  <td>{rec.to_date}</td>
                  <td>{Number(rec.total_days || 0)}</td>
                  <td><span className={`erp-status-badge erp-status-${rec.status === 'Approved' ? 'submitted' : rec.status === 'Rejected' || rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {rec.status === 'Pending' && (
                      <div className="erp-row-actions">
                        <ActionButton size="sm" variant="outline" icon={<CheckCircle2 size={13} />} label="Approve" onClick={async () => { await decideLeave(rec.doc_no, 'Approve'); loadRecords(); }} />
                        <ActionButton size="sm" variant="ghost" icon={<XCircle size={13} />} label="Reject" onClick={async () => { await decideLeave(rec.doc_no, 'Reject'); loadRecords(); }} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedDocNo && (
        <ViewLeave docNo={selectedDocNo} onClose={() => setSelectedDocNo(null)} onUpdated={loadRecords} />
      )}
    </div>
  );
}
