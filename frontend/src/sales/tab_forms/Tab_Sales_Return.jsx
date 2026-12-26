import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateSalesReturn from '../create_forms/Create_Sales_Return.jsx';
import ViewSalesReturn from '../view_forms/View_Sales_Return.jsx';
import { formatMoney } from '../salesMockData.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Cancelled'];

export default function TabSalesReturn({ prefill, onClearPrefill }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('sales.return');
  const canEditDoc = canEdit('sales.return');

  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['sales', 'returns'],
    endpoint: '/sales/returns/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo || prefill) {
    return (
      <CreateSalesReturn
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
          <h2 className="erp-tab-title">Sales Return</h2>
          <p className="erp-tab-desc">Process credit notes and returned items.</p>
        </div>
        {canCreateDoc && (
          <TransactionFormButton
            label="Create Sales Return"
            onClick={() => setShowCreate(true)}
          />
        )}
      </div>

      <ListFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search credit note no. or customer..."
        statusOptions={STATUS_FILTERS}
        statusValue={status}
        onStatusChange={setStatus}
        total={list.total}
        isFetching={list.isFetching && !list.isFetchingNextPage}
      />

      {list.isError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} />
          <span>{list.error || 'Could not load sales returns.'}</span>
        </div>
      )}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading sales returns...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">
          No sales returns match your filter. Click <strong>Create Sales Return</strong> to add one.
        </div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Credit Note No</th>
                  <th>Customer</th>
                  <th>Return Against</th>
                  <th>Date</th>
                  <th>Qty</th>
                  <th>Credit Total</th>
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
                    <td>{rec.return_against_no}</td>
                    <td>{rec.posting_date}</td>
                    <td>{Number(rec.total_qty || 0)}</td>
                    <td>{formatMoney(rec.grand_total, rec.currency)}</td>
                    <td>
                      <span
                        className={`erp-status-badge erp-status-${
                          rec.status === 'Submitted'
                            ? 'submitted'
                            : rec.status === 'Cancelled'
                              ? 'cancelled'
                              : 'warning'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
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
        <ViewSalesReturn
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={(docNo) => setSelectedDocNo(docNo)}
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
