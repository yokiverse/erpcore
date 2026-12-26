import { useState } from 'react';
import { AlertCircle, Pencil, ClipboardList } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateBOM from '../create_forms/Create_BOM.jsx';
import ViewBOM from '../view_forms/View_BOM.jsx';
import { formatMoney } from '../manufacturingConstants.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabBOM({ onMakeWorkOrder }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('manufacturing.bom');
  const canEditDoc = canEdit('manufacturing.bom');
  const canCreateWo = canCreate('manufacturing.work_order');

  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['manufacturing', 'boms'],
    endpoint: '/manufacturing/boms/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo) {
    return (
      <CreateBOM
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
          <h2 className="erp-tab-title">Bill of Materials (BOM)</h2>
          <p className="erp-tab-desc">Define recipes linking Raw Materials to Manufactured items.</p>
        </div>
        {canCreateDoc && <TransactionFormButton label="Create BOM" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search BOM no..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{list.error || 'Could not load BOMs.'}</span></div>}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading BOMs...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No BOMs match your filter. Click <strong>Create BOM</strong> to define a recipe.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr><th>BOM No</th><th>Manufactured Item</th><th>Base Qty</th><th>Components</th><th>Total Cost</th><th>Unit Cost</th><th>Default</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                    <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                    <td><strong>{rec.output_item_code}</strong> {rec.output_item_name ? `· ${rec.output_item_name}` : ''}</td>
                    <td>{Number(rec.base_qty || 1)} {rec.uom}</td>
                    <td>{rec.details_count ?? 0}</td>
                    <td>{formatMoney(rec.total_cost, 'INR')}</td>
                    <td>{formatMoney(rec.cost_per_unit, 'INR')}</td>
                    <td>{rec.is_default ? 'Yes' : '—'}</td>
                    <td><span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="erp-row-actions">
                        {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />}
                        {canCreateWo && <ActionButton size="sm" variant="outline" icon={<ClipboardList size={13} />} label="Make WO" disabled={rec.status !== 'Submitted'} onClick={() => onMakeWorkOrder?.(rec.doc_no)} />}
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
        <ViewBOM
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={canEditDoc ? (docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); } : undefined}
          onMakeWorkOrder={canCreateWo ? (bomNo) => { setSelectedDocNo(null); onMakeWorkOrder?.(bomNo); } : undefined}
        />
      )}
    </div>
  );
}
