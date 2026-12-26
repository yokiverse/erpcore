import { useState } from 'react';
import { AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { decideLeave } from '../../components/hrm.js';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateLeave from '../create_forms/Create_Leave.jsx';
import ViewLeave from '../view_forms/View_Leave.jsx';

const STATUS_FILTERS = ['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'];

export default function TabLeave() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('hrm.leave');
  const canEditDoc = canEdit('hrm.leave');

  const [showCreate, setShowCreate] = useState(false);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['hrm', 'leaves'],
    endpoint: '/hrm/leaves/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate) {
    return (
      <CreateLeave
        onCancel={() => setShowCreate(false)}
        onSave={() => { setShowCreate(false); list.invalidate(); }}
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
        {canCreateDoc && <TransactionFormButton label="New Leave Request" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search request no. or employee..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{list.error || 'Could not load leave requests.'}</span></div>}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading leave requests...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No leave requests match your filter.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr><th>Request No</th><th>Employee</th><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                    <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                    <td><strong>{rec.employee_name}</strong> ({rec.employee_code})</td>
                    <td>{rec.leave_type}</td>
                    <td>{rec.from_date}</td>
                    <td>{rec.to_date}</td>
                    <td>{Number(rec.total_days || 0)}</td>
                    <td><span className={`erp-status-badge erp-status-${rec.status === 'Approved' ? 'submitted' : rec.status === 'Rejected' || rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {canEditDoc && rec.status === 'Pending' && (
                        <div className="erp-row-actions">
                          <ActionButton size="sm" variant="outline" icon={<CheckCircle2 size={13} />} label="Approve" onClick={async () => { await decideLeave(rec.doc_no, 'Approve'); list.invalidate(); }} />
                          <ActionButton size="sm" variant="ghost" icon={<XCircle size={13} />} label="Reject" onClick={async () => { await decideLeave(rec.doc_no, 'Reject'); list.invalidate(); }} />
                        </div>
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

      {selectedDocNo && (
        <ViewLeave docNo={selectedDocNo} onClose={() => setSelectedDocNo(null)} onUpdated={list.invalidate} />
      )}
    </div>
  );
}
