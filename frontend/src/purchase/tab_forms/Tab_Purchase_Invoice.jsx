import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil, CreditCard, RotateCcw } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { fetchPurchaseInvoices } from '../../components/purchase.js';
import CreatePurchaseInvoice from '../create_forms/Create_Purchase_Invoice.jsx';
import ViewPurchaseInvoice from '../view_forms/View_Purchase_Invoice.jsx';
import { formatMoney } from '../purchaseMockData.js';

export default function TabPurchaseInvoice({ onMakeAction, prefill, onClearPrefill }) {
  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchPurchaseInvoices();
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load purchase invoices.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchPurchaseInvoices().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load purchase invoices.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingDocNo || prefill) {
    return (
      <CreatePurchaseInvoice
        key={prefill?.token || editingDocNo || 'new'}
        editDocNo={editingDocNo}
        prefillSource={prefill}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); loadRecords(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Purchase Invoice</h2>
          <p className="erp-tab-desc">Record and manage supplier bills.</p>
        </div>
        <TransactionFormButton label="Create Purchase Invoice" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading purchase invoices...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No purchase invoices yet. Click <strong>Create Purchase Invoice</strong> to add one.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Invoice No</th><th>Supplier</th><th>Date</th><th>Due Date</th><th>Grand Total</th><th>Outstanding</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                  <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                  <td>{rec.supplier_name}</td>
                  <td>{rec.posting_date}</td>
                  <td>{rec.due_date || '—'}</td>
                  <td>{formatMoney(rec.grand_total, rec.currency)}</td>
                  <td>{formatMoney(rec.outstanding_amount, rec.currency)}</td>
                  <td><span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="erp-row-actions">
                      <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />
                      <ActionMenu
                        label="Make"
                        disabled={rec.status !== 'Submitted'}
                        items={[
                          { key: 'payment', label: 'Make Purchase Payment', icon: <CreditCard size={14} />, onClick: () => onMakeAction?.('payment', rec.doc_no, 'invoice') },
                          { key: 'return', label: 'Make Purchase Return', icon: <RotateCcw size={14} />, onClick: () => onMakeAction?.('return', rec.doc_no, 'invoice') },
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
        <ViewPurchaseInvoice
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onMakeAction={(targetTabId, docNo) => { setSelectedDocNo(null); onMakeAction?.(targetTabId, docNo, 'invoice'); }}
          onEdit={(docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); }}
        />
      )}
    </div>
  );
}
