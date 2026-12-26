import { useEffect, useState } from 'react';
import { CheckCircle2, Trash2 } from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import { completeCrmActivity, deleteCrmActivity } from '../../components/customer.js';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import { CRM_STATUS_STYLES } from '../customerConstants.js';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'completed', label: 'Completed' },
];

export default function TabCrmActivities({ onCreateActivity, refreshKey = 0 }) {
  const { canCreate, canEdit, canDelete } = usePermissions();
  const canCreateDoc = canCreate('crm.activities');
  const canEditDoc = canEdit('crm.activities');
  const canDeleteDoc = canDelete('crm.activities');

  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['crm', 'activities'],
    endpoint: '/crm/activities/',
    params: { filter, q: debouncedSearch },
    getItemId: (r) => String(r.id),
  });

  const { invalidate } = list;
  useEffect(() => {
    if (refreshKey > 0) invalidate();
  }, [refreshKey, invalidate]);

  const handleDone = async (id) => {
    setActionError('');
    const res = await completeCrmActivity(id);
    if (res.ok) invalidate();
    else setActionError(res.error);
  };

  const handleDelete = async (id) => {
    setActionError('');
    const res = await deleteCrmActivity(id);
    if (res.ok) invalidate();
    else setActionError(res.error);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Activities & Follow-ups</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>Calls, meetings, emails, tasks, and notes across your entire CRM pipeline.</p>
        </div>
        {canCreateDoc && <TransactionFormButton onClick={onCreateActivity}>Log Activity</TransactionFormButton>}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search subject or related record..." statusOptions={FILTERS} statusValue={filter} onStatusChange={setFilter} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {(actionError || list.error) && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>{actionError || list.error}</div>}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '720px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '10px 12px' }}>Type</th>
              <th style={{ padding: '10px 12px' }}>Subject</th>
              <th style={{ padding: '10px 12px' }}>Related Record</th>
              <th style={{ padding: '10px 12px' }}>Due Date</th>
              <th style={{ padding: '10px 12px' }}>Owner</th>
              <th style={{ padding: '10px 12px' }}>Status</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.isLoading ? (
              <tr><td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading activities...</td></tr>
            ) : list.items.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>No activities match your filter.</td></tr>
            ) : (
              list.items.map((a) => {
                const badge = CRM_STATUS_STYLES[a.status] || CRM_STATUS_STYLES.Open;
                return (
                  <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', fontWeight: 600 }}>{a.activity_type}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: 500 }}>{a.subject}</div>
                      {a.description && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{a.description}</div>}
                    </td>
                    <td style={{ padding: '9px 12px', color: '#4338ca' }}>{a.reference_type}: {a.reference_no}</td>
                    <td style={{ padding: '9px 12px' }}>{a.due_date || '—'} {a.due_time || ''}</td>
                    <td style={{ padding: '9px 12px', color: '#64748b' }}>{a.owner || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>{a.status}</span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '5px' }}>
                        {canEditDoc && a.status === 'Open' && <ActionButton size="sm" variant="secondary" onClick={() => handleDone(a.id)} title="Mark Done"><CheckCircle2 size={13} /></ActionButton>}
                        {canDeleteDoc && <ActionButton size="sm" variant="secondary" onClick={() => handleDelete(a.id)} title="Delete"><Trash2 size={13} /></ActionButton>}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />
    </div>
  );
}
