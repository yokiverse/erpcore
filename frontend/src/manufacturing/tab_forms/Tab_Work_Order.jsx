import { useState } from 'react';
import { AlertCircle, Pencil, PackageMinus, Factory } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateWorkOrder from '../create_forms/Create_Work_Order.jsx';
import ViewWorkOrder from '../view_forms/View_Work_Order.jsx';
import { formatMoney } from '../manufacturingConstants.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabWorkOrder({ prefillBomNo = null, onClearPrefill, onMakeAction }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('manufacturing.work_order');
  const canEditDoc = canEdit('manufacturing.work_order');
  const makeItems = [
    canCreate('manufacturing.material_issue') && { key: 'issue', label: 'Make Material Issue', icon: <PackageMinus size={14} />, onClick: (docNo) => onMakeAction?.('material-issue', docNo) },
    canCreate('manufacturing.production_entry') && { key: 'produce', label: 'Make Production Entry', icon: <Factory size={14} />, onClick: (docNo) => onMakeAction?.('production-entry', docNo) },
  ].filter(Boolean);

  const [showCreate, setShowCreate] = useState(Boolean(prefillBomNo));
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['manufacturing', 'work-orders'],
    endpoint: '/manufacturing/work-orders/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo || prefillBomNo) {
    return (
      <CreateWorkOrder
        editDocNo={editingDocNo}
        prefillBomNo={prefillBomNo}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); list.invalidate(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Work Order</h2>
          <p className="erp-tab-desc">Plan and track production of Manufactured items from Raw Materials.</p>
        </div>
        {canCreateDoc && <TransactionFormButton label="Create Work Order" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search work order no..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{list.error || 'Could not load Work Orders.'}</span></div>}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading Work Orders...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No Work Orders match your filter. Click <strong>Create Work Order</strong> to start production.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr><th>Work Order</th><th>Manufactured Item</th><th>BOM</th><th>Target Qty</th><th>Produced</th><th>Planned Cost</th><th>Start Date</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                    <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                    <td><strong>{rec.production_item}</strong> {rec.item_name ? `· ${rec.item_name}` : ''}</td>
                    <td>{rec.bom_no || '—'}</td>
                    <td>{Number(rec.qty_to_produce || 0)} {rec.uom}</td>
                    <td><strong>{Number(rec.qty_produced || 0)}</strong></td>
                    <td>{formatMoney(rec.total_planned_cost, 'INR')}</td>
                    <td>{rec.planned_start_date}</td>
                    <td><span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="erp-row-actions">
                        {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />}
                        {makeItems.length > 0 && (
                          <ActionMenu label="Make" disabled={rec.status !== 'Submitted'} items={makeItems.map((it) => ({ ...it, onClick: () => it.onClick(rec.doc_no) }))} />
                        )}
                      </div>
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
        <ViewWorkOrder
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={canEditDoc ? (docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); } : undefined}
          onMakeAction={(targetTab, woNo) => { setSelectedDocNo(null); onMakeAction?.(targetTab, woNo); }}
        />
      )}
    </div>
  );
}
