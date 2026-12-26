import { useEffect, useState } from 'react';
import { Eye, Pencil, ShoppingBag } from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import { convertQuotationToSalesOrder } from '../../components/customer.js';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import { CRM_STATUS_STYLES, formatMoney } from '../customerConstants.js';

const STATUS_FILTERS = ['All', 'Draft', 'Sent', 'Accepted', 'Ordered', 'Lost', 'Cancelled'];

export default function TabQuotation({ onCreate, onView, onEdit, refreshKey = 0 }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('crm.quotations');
  const canEditDoc = canEdit('crm.quotations');
  const canCreateSO = canCreate('sales.order');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [actionError, setActionError] = useState('');
  const [msg, setMsg] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['crm', 'quotations'],
    endpoint: '/crm/quotations/',
    params: { q: debouncedSearch, status },
  });

  const { invalidate } = list;
  useEffect(() => {
    if (refreshKey > 0) invalidate();
  }, [refreshKey, invalidate]);

  const handleConvertSO = async (docNo) => {
    setActionError('');
    setMsg('');
    const res = await convertQuotationToSalesOrder(docNo);
    if (res.ok) {
      setMsg(`Created Draft Sales Order ${res.data.sales_order_no}`);
      invalidate();
    } else setActionError(res.error);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Quotations</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>Prepare formal price quotes and convert accepted quotes straight to Sales Orders.</p>
        </div>
        {canCreateDoc && <TransactionFormButton onClick={onCreate}>Create Quotation</TransactionFormButton>}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search quote no. or party..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {msg && <div style={{ padding: '10px 14px', borderRadius: 6, background: '#ecfdf5', color: '#047857', fontSize: '0.85rem' }}>{msg}</div>}
      {(actionError || list.error) && <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>{actionError || list.error}</div>}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '780px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '10px 12px' }}>Quote No.</th>
              <th style={{ padding: '10px 12px' }}>Party</th>
              <th style={{ padding: '10px 12px' }}>Date</th>
              <th style={{ padding: '10px 12px' }}>Valid Till</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Total</th>
              <th style={{ padding: '10px 12px' }}>Status</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.isLoading ? (
              <tr><td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading quotations...</td></tr>
            ) : list.items.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>No quotations match your filter.</td></tr>
            ) : (
              list.items.map((q) => {
                const badge = CRM_STATUS_STYLES[q.status] || CRM_STATUS_STYLES.Draft;
                return (
                  <tr key={q.doc_no} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', fontWeight: 600, color: '#4338ca', cursor: 'pointer' }} onClick={() => onView?.(q.doc_no)}>{q.doc_no}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: 600 }}>{q.party_name}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{q.quotation_to}</div>
                    </td>
                    <td style={{ padding: '9px 12px' }}>{q.transaction_date}</td>
                    <td style={{ padding: '9px 12px' }}>{q.valid_till || '—'}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>{formatMoney(q.grand_total, q.currency)}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>{q.status}</span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '5px' }}>
                        <ActionButton size="sm" variant="secondary" onClick={() => onView?.(q.doc_no)} title="View"><Eye size={13} /></ActionButton>
                        {canEditDoc && q.status === 'Draft' && <ActionButton size="sm" variant="secondary" onClick={() => onEdit?.(q.doc_no)} title="Edit"><Pencil size={13} /></ActionButton>}
                        {canCreateSO && !q.converted_sales_order_no && q.status !== 'Lost' && q.status !== 'Cancelled' && (
                          <ActionButton size="sm" variant="secondary" onClick={() => handleConvertSO(q.doc_no)} title="Convert to Sales Order"><ShoppingBag size={13} /></ActionButton>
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
