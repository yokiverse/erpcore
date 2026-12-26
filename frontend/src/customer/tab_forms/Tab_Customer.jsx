import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateCustomer from '../create_forms/Create_Customer.jsx';
import ViewCustomer from '../view_forms/View_Customer.jsx';

const STATUS_FILTERS = ['All', 'Active', 'Frozen', 'Disabled'];

export default function TabCustomer() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('crm.customers');
  const canEditDoc = canEdit('crm.customers');

  const [showCreate, setShowCreate] = useState(false);
  const [editingCode, setEditingCode] = useState(null);
  const [selectedCode, setSelectedCode] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['crm', 'customers'],
    endpoint: '/customers/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingCode) {
    return (
      <CreateCustomer
        editCustomerCode={editingCode}
        onCancel={() => { setShowCreate(false); setEditingCode(null); }}
        onSave={() => { setShowCreate(false); setEditingCode(null); list.invalidate(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Customers</h2>
          <p className="erp-tab-desc">Manage customers, payment terms, addresses, and primary contacts.</p>
        </div>
        {canCreateDoc && <TransactionFormButton label="Create Customer" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search customer code or name..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} /><span>{list.error || 'Could not load customers.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading customers...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No customers match your filter.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Code</th><th>Customer Name</th><th>Type</th><th>Group</th><th>Primary Contact</th><th>Mobile / Email</th><th>Currency</th><th>Contacts</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.customer_code} className="erp-list-row-clickable" onClick={() => setSelectedCode(rec.customer_code)}>
                    <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedCode(rec.customer_code); }}>{rec.customer_code}</button></td>
                    <td><strong>{rec.customer_name}</strong></td>
                    <td>{rec.customer_type}</td>
                    <td>{rec.customer_group}</td>
                    <td>{rec.primary_contact_name || '—'}</td>
                    <td>{[rec.primary_mobile || rec.primary_phone, rec.primary_email].filter(Boolean).join(' · ') || '—'}</td>
                    <td>{rec.currency}</td>
                    <td>{rec.contacts_count ?? 0}</td>
                    <td><span className={`erp-status-badge erp-status-${rec.disabled || rec.is_frozen ? 'cancelled' : 'submitted'}`}>{rec.disabled ? 'Disabled' : rec.is_frozen ? 'Frozen' : 'Active'}</span></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" onClick={() => setEditingCode(rec.customer_code)} />}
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
        <ViewCustomer customerCode={selectedCode} onClose={() => setSelectedCode(null)} onEdit={canEditDoc ? (code) => { setSelectedCode(null); setEditingCode(code); } : undefined} />
      )}
    </div>
  );
}
