import { useState } from 'react';
import { AlertCircle, Pencil, CreditCard, RotateCcw } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateSalesInvoice from '../create_forms/Create_Sales_Invoice.jsx';
import ViewSalesInvoice from '../view_forms/View_Sales_Invoice.jsx';
import { formatMoney } from '../salesMockData.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabSalesInvoice({ onMakeAction, prefill, onClearPrefill }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('sales.invoice');
  const canEditDoc = canEdit('sales.invoice');
  const makeItems = [
    canCreate('sales.payment') && { key: 'payment', label: 'Make Sales Payment', icon: <CreditCard size={14} />, onClick: (docNo) => onMakeAction?.('payment', docNo, 'invoice') },
    canCreate('sales.return') && { key: 'return', label: 'Make Sales Return', icon: <RotateCcw size={14} />, onClick: (docNo) => onMakeAction?.('return', docNo, 'invoice') },
  ].filter(Boolean);

  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['sales', 'invoices'],
    endpoint: '/sales/invoices/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo || prefill) {
    return (
      <CreateSalesInvoice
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
          <h2 className="erp-tab-title">Sales Invoice</h2>
          <p className="erp-tab-desc">Issue and manage customer invoices.</p>
        </div>
        {canCreateDoc && (
          <TransactionFormButton
            label="Create Sales Invoice"
            onClick={() => setShowCreate(true)}
          />
        )}
      </div>

      <ListFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search invoice no. or customer..."
        statusOptions={STATUS_FILTERS}
        statusValue={status}
        onStatusChange={setStatus}
        total={list.total}
        isFetching={list.isFetching && !list.isFetchingNextPage}
      />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} />
          <span>{list.error || 'Could not load sales invoices.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading sales invoices...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">
          No sales invoices match your filter. Click <strong>Create Sales Invoice</strong> to add one.
        </div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Invoice No</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Due Date</th>
                  <th>Grand Total</th>
                  <th>Outstanding</th>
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
                    <td>{rec.posting_date}</td>
                    <td>{rec.due_date || '—'}</td>
                    <td>{formatMoney(rec.grand_total, rec.currency)}</td>
                    <td>{formatMoney(rec.outstanding_amount, rec.currency)}</td>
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
        <ViewSalesInvoice
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={(docNo) => setSelectedDocNo(docNo)}
          onMakeAction={(targetTabId, docNo) => {
            setSelectedDocNo(null);
            onMakeAction?.(targetTabId, docNo, 'invoice');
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
