import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateDisposal from '../create_forms/Create_Disposal.jsx';
import ViewDisposal from '../view_forms/View_Disposal.jsx';
import { formatMoney } from '../inventoryMockData.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabDisposal() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('inventory.disposal');
  const canEditDoc = canEdit('inventory.disposal');

  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['inventory', 'disposals'],
    endpoint: '/inventory/disposals/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo) {
    return (
      <CreateDisposal
        editDocNo={editingDocNo}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); list.invalidate(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Disposal</h2>
          <p className="erp-tab-desc">Write off damaged, expired, or scrapped inventory with Stock Moves audit entries.</p>
        </div>
        {canCreateDoc && <TransactionFormButton label="Create Disposal" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search disposal no..."
        statusOptions={STATUS_FILTERS}
        statusValue={status}
        onStatusChange={setStatus}
        total={list.total}
        isFetching={list.isFetching && !list.isFetchingNextPage}
      />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} /><span>{list.error || 'Could not load stock disposals.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading stock disposals...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">
          No stock disposals match your filter. Click <strong>Create Disposal</strong> to add one.
        </div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Disposal No</th>
                  <th>Warehouse</th>
                  <th>Reason</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th>Disposed Qty</th>
                  <th>Loss Value</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                    <td>
                      <button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>
                        {rec.doc_no}
                      </button>
                    </td>
                    <td>{rec.source_warehouse}</td>
                    <td>{rec.disposal_reason}</td>
                    <td>{rec.posting_date}</td>
                    <td>{rec.details_count ?? 0}</td>
                    <td style={{ color: 'var(--erp-danger-text, #b91c1c)', fontWeight: 600 }}>-{Number(rec.total_qty || 0)}</td>
                    <td>{formatMoney(rec.total_value, 'INR')}</td>
                    <td>
                      <span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>
                        {rec.status}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />}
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
        <ViewDisposal
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={canEditDoc ? (docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); } : undefined}
        />
      )}
    </div>
  );
}
