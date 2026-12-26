import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateSupplier from '../create_forms/Create_Supplier.jsx';
import ViewSupplier from '../view_forms/View_Supplier.jsx';

const STATUS_FILTERS = ['All', 'Active', 'On Hold', 'Disabled'];

export default function TabSupplier() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('supplier.suppliers');
  const canEditDoc = canEdit('supplier.suppliers');

  const [showCreate, setShowCreate] = useState(false);
  const [editingCode, setEditingCode] = useState(null);
  const [selectedCode, setSelectedCode] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['supplier', 'suppliers'],
    endpoint: '/suppliers/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingCode) {
    return (
      <CreateSupplier
        editSupplierCode={editingCode}
        onCancel={() => { setShowCreate(false); setEditingCode(null); }}
        onSave={() => { setShowCreate(false); setEditingCode(null); list.invalidate(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Suppliers</h2>
          <p className="erp-tab-desc">Manage suppliers, payment terms, addresses, and primary contacts.</p>
        </div>
        {canCreateDoc && <TransactionFormButton label="Create Supplier" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search supplier code or name..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} /><span>{list.error || 'Could not load suppliers.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading suppliers...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No suppliers match your filter.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Code</th><th>Supplier Name</th><th>Type</th><th>Group</th><th>Primary Contact</th><th>Mobile / Email</th><th>Currency</th><th>Contacts</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.supplier_code} className="erp-list-row-clickable" onClick={() => setSelectedCode(rec.supplier_code)}>
                    <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedCode(rec.supplier_code); }}>{rec.supplier_code}</button></td>
                    <td><strong>{rec.supplier_name}</strong></td>
                    <td>{rec.supplier_type}</td>
                    <td>{rec.supplier_group}</td>
                    <td>{rec.primary_contact_name || '—'}</td>
                    <td>{[rec.primary_mobile || rec.primary_phone, rec.primary_email].filter(Boolean).join(' · ') || '—'}</td>
                    <td>{rec.currency}</td>
                    <td>{rec.contacts_count ?? 0}</td>
                    <td><span className={`erp-status-badge erp-status-${rec.disabled || rec.on_hold ? 'cancelled' : 'submitted'}`}>{rec.disabled ? 'Disabled' : rec.on_hold ? 'On Hold' : 'Active'}</span></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" onClick={() => setEditingCode(rec.supplier_code)} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />
        </>
      )}

      {selectedCode && (
        <ViewSupplier supplierCode={selectedCode} onClose={() => setSelectedCode(null)} onEdit={canEditDoc ? (code) => { setSelectedCode(null); setEditingCode(code); } : undefined} />
      )}
    </div>
  );
}
