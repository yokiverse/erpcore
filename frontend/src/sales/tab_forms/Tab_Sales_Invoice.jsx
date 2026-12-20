import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil, CreditCard, RotateCcw } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { fetchSalesInvoices } from '../../components/sales.js';
import CreateSalesInvoice from '../create_forms/Create_Sales_Invoice.jsx';
import ViewSalesInvoice from '../view_forms/View_Sales_Invoice.jsx';
import { formatMoney } from '../salesMockData.js';

export default function TabSalesInvoice({ onMakeAction, prefill, onClearPrefill }) {
  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchSalesInvoices();
    if (res.ok) {
      setRecords(res.data);
      setLoadError('');
    } else {
      setLoadError(res.error || 'Could not load sales invoices.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchSalesInvoices().then((res) => {
      if (!active) return;
      if (res.ok) {
        setRecords(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error || 'Could not load sales invoices.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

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
          loadRecords();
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
        <TransactionFormButton
          label="Create Sales Invoice"
          onClick={() => setShowCreate(true)}
        />
      </div>

      {loadError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="erp-empty-workspace">Loading sales invoices...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">
          No sales invoices yet. Click <strong>Create Sales Invoice</strong> to add one.
        </div>
      ) : (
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
              {records.map((rec) => (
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
                      <ActionMenu
                        label="Make"
                        disabled={rec.status !== 'Submitted'}
                        title={
                          rec.status === 'Submitted'
                            ? 'Create follow-up document'
                            : 'Submit this invoice to create follow-up entries'
                        }
                        items={[
                          {
                            key: 'payment',
                            label: 'Make Sales Payment',
                            icon: <CreditCard size={14} />,
                            onClick: () => onMakeAction?.('payment', rec.doc_no, 'invoice'),
                          },
                          {
                            key: 'return',
                            label: 'Make Sales Return',
                            icon: <RotateCcw size={14} />,
                            onClick: () => onMakeAction?.('return', rec.doc_no, 'invoice'),
                          },
                        ]}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
          onEdit={(docNo) => {
            setSelectedDocNo(null);
            setEditingDocNo(docNo);
          }}
        />
      )}
    </div>
  );
}
