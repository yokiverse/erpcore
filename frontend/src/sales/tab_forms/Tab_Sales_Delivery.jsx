import { useState } from 'react';
import { AlertCircle, Pencil, FileText, CreditCard } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateSalesDelivery from '../create_forms/Create_Sales_Delivery.jsx';
import ViewSalesDelivery from '../view_forms/View_Sales_Delivery.jsx';
import { formatMoney } from '../salesMockData.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabSalesDelivery({ onMakeAction, prefill, onClearPrefill }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('sales.delivery');
  const canEditDoc = canEdit('sales.delivery');
  const makeItems = [
    canCreate('sales.invoice') && { key: 'invoice', label: 'Make Sales Invoice', icon: <FileText size={14} />, onClick: (docNo) => onMakeAction?.('invoice', docNo, 'delivery') },
    canCreate('sales.payment') && { key: 'payment', label: 'Make Sales Payment', icon: <CreditCard size={14} />, onClick: (docNo) => onMakeAction?.('payment', docNo, 'delivery') },
  ].filter(Boolean);

  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['sales', 'deliveries'],
    endpoint: '/sales/deliveries/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo || prefill) {
    return (
      <CreateSalesDelivery
        key={prefill?.token || editingDocNo || 'new'}
        editDocNo={editingDocNo}
        prefillSource={prefill}
        onCancel={() => {
          setShowCreate(false);
          setEditingDocNo(null);
          onClearPrefill?.();
        }}
        onSave={() => {
          setShowCreate(false);
          setEditingDocNo(null);
          onClearPrefill?.();
          list.invalidate();
        }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Sales Delivery</h2>
          <p className="erp-tab-desc">Track dispatches and delivery notes.</p>
        </div>
        {canCreateDoc && (
          <TransactionFormButton
            label="Create Sales Delivery"
            onClick={() => setShowCreate(true)}
          />
        )}
      </div>

      <ListFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search delivery no. or customer..."
        statusOptions={STATUS_FILTERS}
        statusValue={status}
        onStatusChange={setStatus}
        total={list.total}
        isFetching={list.isFetching && !list.isFetchingNextPage}
      />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} />
          <span>{list.error || 'Could not load sales deliveries.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading sales deliveries...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">
          No sales deliveries match your filter. Click <strong>Create Sales Delivery</strong> to add one.
        </div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Delivery No</th>
                  <th>Customer</th>
                  <th>Against Order</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th>Qty</th>
                  <th>Grand Total</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
                  <tr
                    key={rec.id || rec.doc_no}
                    className="erp-list-row-clickable"
                    onClick={() => setSelectedDocNo(rec.doc_no)}
                  >
                    <td>
                      <button
                        type="button"
                        className="erp-list-doc-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDocNo(rec.doc_no);
                        }}
                      >
                        {rec.doc_no}
                      </button>
                    </td>
                    <td>{rec.customer_name}</td>
                    <td>{rec.against_order_no || '—'}</td>
                    <td>{rec.posting_date}</td>
                    <td>{rec.details_count ?? 0}</td>
                    <td>{Number(rec.total_qty || 0)}</td>
                    <td>{formatMoney(rec.grand_total, rec.currency)}</td>
                    <td>
                      <span
                        className={`erp-status-badge erp-status-${
                          rec.status === 'Submitted'
                            ? 'submitted'
                            : rec.status === 'Cancelled'
                              ? 'cancelled'
                              : 'draft'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="erp-row-actions">
                        {canEditDoc && (
                          <ActionButton
                            size="sm"
                            variant="ghost"
                            icon={<Pencil size={13} />}
                            label="Edit"
                            disabled={rec.status === 'Cancelled'}
                            onClick={() => setEditingDocNo(rec.doc_no)}
                          />
                        )}
                        {makeItems.length > 0 && (
                          <ActionMenu
                            label="Make"
                            disabled={rec.status !== 'Submitted'}
                            items={makeItems.map((it) => ({
                              ...it,
                              onClick: () => it.onClick(rec.doc_no),
                            }))}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <InfiniteScrollFooter
            loadedCount={list.loadedCount}
            total={list.total}
            hasMore={list.hasMore}
            isFetchingNextPage={list.isFetchingNextPage}
            sentinelRef={list.sentinelRef}
          />
        </>
      )}

      {selectedDocNo && (
        <ViewSalesDelivery
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={(docNo) => setSelectedDocNo(docNo)}
          onMakeAction={(targetTabId, docNo) => {
            setSelectedDocNo(null);
            onMakeAction?.(targetTabId, docNo, 'delivery');
          }}
          onEdit={
            canEditDoc
              ? (docNo) => {
                  setSelectedDocNo(null);
                  setEditingDocNo(docNo);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
