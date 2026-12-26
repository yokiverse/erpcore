import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LayoutGrid, List, Eye, Pencil, FileText } from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import { fetchCrmStages, moveOpportunityStage } from '../../components/customer.js';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import { CRM_STATUS_STYLES, formatMoney } from '../customerConstants.js';

export default function TabOpportunity({ onCreate, onView, onEdit, onMakeQuotation, refreshKey = 0 }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('crm.opportunities');
  const canEditDoc = canEdit('crm.opportunities');
  const canCreateQuote = canCreate('crm.quotations');

  const [viewMode, setViewMode] = useState('board'); // board | list
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const stagesQuery = useQuery({
    queryKey: ['crm', 'stages'],
    queryFn: async () => {
      const res = await fetchCrmStages();
      if (!res.ok) throw new Error(res.error || 'Could not load stages.');
      return res.data?.results || [];
    },
  });

  const list = useInfiniteList({
    queryKey: ['crm', 'opportunities'],
    endpoint: '/crm/opportunities/',
    params: { q: debouncedSearch },
  });

  const { invalidate } = list;
  useEffect(() => {
    if (refreshKey > 0) invalidate();
  }, [refreshKey, invalidate]);

  const handleMoveStage = async (docNo, nextStage) => {
    setActionError('');
    const res = await moveOpportunityStage(docNo, nextStage);
    if (res.ok) invalidate();
    else setActionError(res.error);
  };

  const stages = stagesQuery.data || [];
  const opps = list.items;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Opportunities</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>Track active deals across sales stages and convert them into quotations.</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '3px', borderRadius: 7 }}>
            <button type="button" onClick={() => setViewMode('board')} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 5, border: 'none', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, background: viewMode === 'board' ? '#ffffff' : 'transparent', color: '#334155' }}><LayoutGrid size={13} /> Board</button>
            <button type="button" onClick={() => setViewMode('list')} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 5, border: 'none', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, background: viewMode === 'list' ? '#ffffff' : 'transparent', color: '#334155' }}><List size={13} /> List</button>
          </div>
          {canCreateDoc && <TransactionFormButton onClick={onCreate}>Create Opportunity</TransactionFormButton>}
        </div>
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search opportunity ID, title, or party..." total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {(actionError || list.error) && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>{actionError || list.error}</div>}

      {list.isLoading ? (
        <div style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading opportunities...</div>
      ) : viewMode === 'board' ? (
        <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', paddingBottom: '8px' }}>
          {stages.filter((s) => !s.is_lost).map((st, idx, arr) => {
            const deals = opps.filter((o) => o.sales_stage === st.stage_name);
            const colTotal = deals.reduce((sum, d) => sum + (Number(d.estimated_amount) || 0), 0);
            const nextStage = arr[idx + 1]?.stage_name;
            return (
              <div key={st.stage_name} style={{ minWidth: '250px', flex: '1 0 250px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>{st.stage_name}</span>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{deals.length} · {formatMoney(colTotal)}</span>
                </div>
                {deals.length === 0 ? (
                  <div style={{ fontSize: '0.78rem', color: '#94a3b8', textAlign: 'center', padding: '16px 0' }}>No deals</div>
                ) : (
                  deals.map((d) => (
                    <div key={d.doc_no} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.84rem', color: '#0f172a', cursor: 'pointer' }} onClick={() => onView?.(d.doc_no)}>{d.title}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{d.party_name}</div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 700 }}>
                        <span style={{ color: '#4338ca' }}>{formatMoney(d.estimated_amount, d.currency)}</span>
                        <span style={{ color: '#64748b', fontWeight: 500 }}>{Number(d.probability)}%</span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                        {canCreateQuote && <ActionButton size="sm" variant="secondary" onClick={() => onMakeQuotation?.(d)}>Quote</ActionButton>}
                        {canEditDoc && nextStage && <ActionButton size="sm" variant="secondary" onClick={() => handleMoveStage(d.doc_no, nextStage)}>→ {nextStage.split(' ')[0]}</ActionButton>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '780px' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                <th style={{ padding: '10px 12px' }}>ID</th>
                <th style={{ padding: '10px 12px' }}>Title / Party</th>
                <th style={{ padding: '10px 12px' }}>Stage</th>
                <th style={{ padding: '10px 12px' }}>Closing</th>
                <th style={{ padding: '10px 12px', textAlign: 'right' }}>Value</th>
                <th style={{ padding: '10px 12px' }}>Status</th>
                <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {opps.map((o) => {
                const badge = CRM_STATUS_STYLES[o.status] || CRM_STATUS_STYLES.Open;
                return (
                  <tr key={o.doc_no} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', fontWeight: 600, color: '#4338ca', cursor: 'pointer' }} onClick={() => onView?.(o.doc_no)}>{o.doc_no}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: 600 }}>{o.title}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{o.party_name}</div>
                    </td>
                    <td style={{ padding: '9px 12px' }}>{o.sales_stage} ({Number(o.probability)}%)</td>
                    <td style={{ padding: '9px 12px' }}>{o.expected_closing || '—'}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>{formatMoney(o.estimated_amount, o.currency)}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>{o.status}</span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '5px' }}>
                        <ActionButton size="sm" variant="secondary" onClick={() => onView?.(o.doc_no)}><Eye size={13} /></ActionButton>
                        {canEditDoc && <ActionButton size="sm" variant="secondary" onClick={() => onEdit?.(o.doc_no)}><Pencil size={13} /></ActionButton>}
                        {canCreateQuote && <ActionButton size="sm" variant="secondary" onClick={() => onMakeQuotation?.(o)}><FileText size={13} /></ActionButton>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />
    </div>
  );
}
