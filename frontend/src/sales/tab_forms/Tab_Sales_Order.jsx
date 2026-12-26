import { useState } from 'react';
import { AlertCircle, Pencil, Truck, FileText, CreditCard } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateSalesOrder from '../create_forms/Create_Sales_Order.jsx';
import ViewSalesOrder from '../view_forms/View_Sales_Order.jsx';
import { formatMoney } from '../salesMockData.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabSalesOrder({ onMakeAction }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateOrder = canCreate('sales.order');
  const canEditOrder = canEdit('sales.order');
  const makeItems = [
    canCreate('sales.delivery') && { key: 'delivery', label: 'Make Sales Delivery', icon: <Truck size={14} />, onClick: (docNo) => onMakeAction?.('delivery', docNo, 'order') },
    canCreate('sales.invoice') && { key: 'invoice', label: 'Make Sales Invoice', icon: <FileText size={14} />, onClick: (docNo) => onMakeAction?.('invoice', docNo, 'order') },
    canCreate('sales.payment') && { key: 'payment', label: 'Make Sales Payment', icon: <CreditCard size={14} />, onClick: (docNo) => onMakeAction?.('payment', docNo, 'order') },
  ].filter(Boolean);

  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['sales', 'orders'],
    endpoint: '/sales/orders/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo) {
    return (
      <CreateSalesOrder
        editDocNo={editingDocNo}
        onCancel={() => {
          setShowCreate(false);
          setEditingDocNo(null);
        }}
        onSave={() => {
          setShowCreate(false);
          setEditingDocNo(null);
          list.invalidate();
        }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Sales Order</h2>
          <p className="erp-tab-desc">View and create customer sales orders.</p>
        </div>
        {canCreateOrder && (
          <TransactionFormButton
            label="Create Sales Order"
            onClick={() => setShowCreate(true)}
          />
        )}
      </div>

      <ListFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search order no. or customer..."
        statusOptions={STATUS_FILTERS}
        statusValue={status}
        onStatusChange={setStatus}
        total={list.total}
        isFetching={list.isFetching && !list.isFetchingNextPage}
      />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} />
          <span>{list.error || 'Could not load sales orders.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading sales orders...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">
          No sales orders match your filter. Click <strong>Create Sales Order</strong> to add one.
        </div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Order No</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Delivery Date</th>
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
                    <td>{rec.transaction_date}</td>
                    <td>{rec.expected_delivery_date || '—'}</td>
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
                        {canEditOrder && (
                          <ActionButton
                            size="sm"
                            variant="ghost"
                            icon={<Pencil size={13} />}
                            label="Edit"
                            disabled={rec.status === 'Cancelled'}
                            title={
                              rec.status === 'Cancelled'
                                ? 'Cancelled documents cannot be edited'
                                : rec.status === 'Submitted'
                                  ? 'Revise submitted document (creates /1, /2, /3)'
                                  : 'Edit draft'
                            }
                            onClick={() => setEditingDocNo(rec.doc_no)}
                          />
                        )}
                        {makeItems.length > 0 && (
                          <ActionMenu
                            label="Make"
                            disabled={rec.status !== 'Submitted'}
                            title={
                              rec.status === 'Submitted'
                                ? 'Create follow-up document'
                                : 'Submit this order to create follow-up entries'
                            }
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
        <ViewSalesOrder
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={(docNo) => setSelectedDocNo(docNo)}
          onMakeAction={(targetTabId, docNo) => {
            setSelectedDocNo(null);
            onMakeAction?.(targetTabId, docNo, 'order');
          }}
          onEdit={
            canEditOrder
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
