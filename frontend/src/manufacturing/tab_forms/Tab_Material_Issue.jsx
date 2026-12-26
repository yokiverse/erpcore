import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateMaterialIssue from '../create_forms/Create_Material_Issue.jsx';
import ViewMaterialIssue from '../view_forms/View_Material_Issue.jsx';
import { formatMoney } from '../manufacturingConstants.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabMaterialIssue({ prefillWorkOrderNo = null, onClearPrefill }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('manufacturing.material_issue');
  const canEditDoc = canEdit('manufacturing.material_issue');

  const [showCreate, setShowCreate] = useState(Boolean(prefillWorkOrderNo));
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['manufacturing', 'material-issues'],
    endpoint: '/manufacturing/material-issues/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo || prefillWorkOrderNo) {
    return (
      <CreateMaterialIssue
        editDocNo={editingDocNo}
        prefillWorkOrderNo={prefillWorkOrderNo}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); list.invalidate(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Material Issue</h2>
          <p className="erp-tab-desc">Issue Raw Materials from stock for active Work Orders.</p>
        </div>
        {canCreateDoc && <TransactionFormButton label="Create Material Issue" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search issue no..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{list.error || 'Could not load Material Issues.'}</span></div>}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading Material Issues...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No Material Issues match your filter. Click <strong>Create Material Issue</strong> to issue raw materials.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr><th>Issue No</th><th>Work Order</th><th>Warehouse</th><th>Date</th><th>Total Qty</th><th>Total Cost</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                    <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                    <td>{rec.work_order_no}</td>
                    <td>{rec.source_warehouse}</td>
                    <td>{rec.posting_date}</td>
                    <td style={{ color: 'var(--erp-danger-text, #b91c1c)', fontWeight: 600 }}>-{Number(rec.total_qty || 0)}</td>
                    <td>{formatMoney(rec.total_cost, 'INR')}</td>
                    <td><span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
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
        <ViewMaterialIssue docNo={selectedDocNo} onClose={() => setSelectedDocNo(null)} onSelectDoc={setSelectedDocNo} onEdit={canEditDoc ? (docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); } : undefined} />
      )}
    </div>
  );
}
