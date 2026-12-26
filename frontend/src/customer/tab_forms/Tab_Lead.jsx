import { useEffect, useState } from 'react';
import { Eye, Pencil, TrendingUp, UserCheck } from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import { convertLeadToCustomer } from '../../components/customer.js';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import { CRM_STATUS_STYLES, LEAD_STATUSES } from '../customerConstants.js';

export default function TabLead({ onCreate, onView, onEdit, onMakeOpportunity, refreshKey = 0 }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('crm.leads');
  const canEditDoc = canEdit('crm.leads');
  const canCreateOpp = canCreate('crm.opportunities');
  const canCreateCust = canCreate('crm.customers');

  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['crm', 'leads'],
    endpoint: '/crm/leads/',
    params: { status: statusFilter, q: debouncedSearch },
  });

  const { invalidate } = list;
  useEffect(() => {
    if (refreshKey > 0) invalidate();
  }, [refreshKey, invalidate]);

  const handleQuickConvert = async (docNo) => {
    setActionError('');
    const res = await convertLeadToCustomer(docNo);
    if (res.ok) invalidate();
    else setActionError(res.error);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Leads</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>Capture, qualify, and convert prospects into Opportunities or Customers.</p>
        </div>
        {canCreateDoc && <TransactionFormButton onClick={onCreate}>Create Lead</TransactionFormButton>}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search lead, company, email, or phone..." statusOptions={LEAD_STATUSES} statusValue={statusFilter} onStatusChange={setStatusFilter} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {(actionError || list.error) && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>{actionError || list.error}</div>}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '820px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '10px 12px' }}>Lead ID</th>
              <th style={{ padding: '10px 12px' }}>Lead / Company</th>
              <th style={{ padding: '10px 12px' }}>Contact</th>
              <th style={{ padding: '10px 12px' }}>Source</th>
              <th style={{ padding: '10px 12px' }}>Owner</th>
              <th style={{ padding: '10px 12px' }}>Follow-up</th>
              <th style={{ padding: '10px 12px' }}>Status</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.isLoading ? (
              <tr><td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading leads...</td></tr>
            ) : list.items.length === 0 ? (
              <tr><td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>No leads match your filter.</td></tr>
            ) : (
              list.items.map((l) => {
                const badge = CRM_STATUS_STYLES[l.status] || CRM_STATUS_STYLES.Lead;
                return (
                  <tr key={l.doc_no} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', fontWeight: 600, color: '#4338ca', cursor: 'pointer' }} onClick={() => onView?.(l.doc_no)}>{l.doc_no}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: 600 }}>{l.lead_name}</div>
                      {l.company_name && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{l.company_name}</div>}
                    </td>
                    <td style={{ padding: '9px 12px', color: '#475569' }}>{l.mobile || l.email || '—'}</td>
                    <td style={{ padding: '9px 12px', color: '#64748b' }}>{l.source || '—'}</td>
                    <td style={{ padding: '9px 12px', color: '#64748b' }}>{l.lead_owner || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>{l.next_followup_date || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>{l.status}</span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '5px' }}>
                        <ActionButton size="sm" variant="secondary" onClick={() => onView?.(l.doc_no)} title="View"><Eye size={13} /></ActionButton>
                        {canEditDoc && <ActionButton size="sm" variant="secondary" onClick={() => onEdit?.(l.doc_no)} title="Edit"><Pencil size={13} /></ActionButton>}
                        {l.status !== 'Converted' && (
                          <>
                            {canCreateOpp && <ActionButton size="sm" variant="secondary" onClick={() => onMakeOpportunity?.(l)} title="Create Opportunity"><TrendingUp size={13} /></ActionButton>}
                            {canCreateCust && <ActionButton size="sm" variant="secondary" onClick={() => handleQuickConvert(l.doc_no)} title="Convert to Customer"><UserCheck size={13} /></ActionButton>}
                          </>
                        )}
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
