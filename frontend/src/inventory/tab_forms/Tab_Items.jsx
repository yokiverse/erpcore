import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateItems from '../create_forms/Create_Items.jsx';
import ViewItems from '../view_forms/View_Items.jsx';
import { formatMoney } from '../inventoryMockData.js';

const STATUS_FILTERS = ['All', 'Active', 'Disabled'];

export default function TabItems() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('inventory.items');
  const canEditDoc = canEdit('inventory.items');

  const [showCreate, setShowCreate] = useState(false);
  const [editingItemCode, setEditingItemCode] = useState(null);
  const [selectedItemCode, setSelectedItemCode] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['inventory', 'items'],
    endpoint: '/inventory/items/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingItemCode) {
    return (
      <CreateItems
        editItemCode={editingItemCode}
        onCancel={() => { setShowCreate(false); setEditingItemCode(null); }}
        onSave={() => { setShowCreate(false); setEditingItemCode(null); list.invalidate(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Items</h2>
          <p className="erp-tab-desc">Manage inventory items, UOMs, valuation rates, and live total stock.</p>
        </div>
        {canCreateDoc && <TransactionFormButton label="Create Item" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search item code, name, or group..."
        statusOptions={STATUS_FILTERS}
        statusValue={status}
        onStatusChange={setStatus}
        total={list.total}
        isFetching={list.isFetching && !list.isFetchingNextPage}
      />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} /><span>{list.error || 'Could not load items.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading items...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">
          No items match your filter. Click <strong>Create Item</strong> to add one.
        </div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Item Code</th>
                  <th>Item Name</th>
                  <th>Group</th>
                  <th>UOM</th>
                  <th>Default WH</th>
                  <th>Selling Rate</th>
                  <th>Valuation Rate</th>
                  <th>On-Hand Stock</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr key={rec.id || rec.item_code} className="erp-list-row-clickable" onClick={() => setSelectedItemCode(rec.item_code)}>
                    <td>
                      <button
                        type="button"
                        className="erp-list-doc-link"
                        onClick={(e) => { e.stopPropagation(); setSelectedItemCode(rec.item_code); }}
                      >
                        {rec.item_code}
                      </button>
                    </td>
                    <td>{rec.item_name}</td>
                    <td>{rec.item_group}</td>
                    <td>{rec.base_uom}</td>
                    <td>{rec.default_warehouse || '—'}</td>
                    <td>{formatMoney(rec.standard_selling_rate, 'INR')}</td>
                    <td>{formatMoney(rec.valuation_rate, 'INR')}</td>
                    <td><strong>{Number(rec.total_stock || 0)}</strong></td>
                    <td>
                      <span className={`erp-status-badge erp-status-${rec.disabled ? 'cancelled' : 'submitted'}`}>
                        {rec.disabled ? 'Disabled' : 'Active'}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" onClick={() => setEditingItemCode(rec.item_code)} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />
        </>
      )}

      {selectedItemCode && (
        <ViewItems
          itemCode={selectedItemCode}
          onClose={() => setSelectedItemCode(null)}
          onEdit={canEditDoc ? (code) => { setSelectedItemCode(null); setEditingItemCode(code); } : undefined}
        />
      )}
    </div>
  );
}
