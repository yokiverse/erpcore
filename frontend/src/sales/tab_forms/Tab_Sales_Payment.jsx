import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchSalesPayments } from '../../components/sales.js';
import CreateSalesPayment from '../create_forms/Create_Sales_Payment.jsx';
import ViewSalesPayment from '../view_forms/View_Sales_Payment.jsx';
import { formatMoney } from '../salesMockData.js';

export default function TabSalesPayment({ prefill, onClearPrefill }) {
  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchSalesPayments();
    if (res.ok) {
      setRecords(res.data);
      setLoadError('');
    } else {
      setLoadError(res.error || 'Could not load sales payments.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchSalesPayments().then((res) => {
      if (!active) return;
      if (res.ok) {
        setRecords(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error || 'Could not load sales payments.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  if (showCreate || editingDocNo || prefill) {
    return (
      <CreateSalesPayment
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
          <h2 className="erp-tab-title">Sales Payment</h2>
          <p className="erp-tab-desc">Record incoming customer payments.</p>
        </div>
        <TransactionFormButton
          label="Create Sales Payment"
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
        <div className="erp-empty-workspace">Loading sales payments...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">
          No sales payments yet. Click <strong>Create Sales Payment</strong> to add one.
        </div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr>
                <th>Payment No</th>
                <th>Customer</th>
                <th>Date</th>
                <th>Mode</th>
                <th>Received</th>
                <th>Allocated</th>
                <th>Unallocated</th>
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
                  <td>{rec.mode_of_payment}</td>
                  <td>{formatMoney(rec.amount_received, rec.currency)}</td>
                  <td>{formatMoney(rec.total_allocated, rec.currency)}</td>
                  <td>{formatMoney(rec.unallocated_amount, rec.currency)}</td>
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedDocNo && (
        <ViewSalesPayment
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={(docNo) => setSelectedDocNo(docNo)}
          onEdit={(docNo) => {
            setSelectedDocNo(null);
            setEditingDocNo(docNo);
          }}
        />
      )}
    </div>
  );
}
