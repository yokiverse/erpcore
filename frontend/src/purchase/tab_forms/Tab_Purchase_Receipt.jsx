import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil, FileText, CreditCard } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { fetchPurchaseReceipts } from '../../components/purchase.js';
import CreatePurchaseReceipt from '../create_forms/Create_Purchase_Receipt.jsx';
import ViewPurchaseReceipt from '../view_forms/View_Purchase_Receipt.jsx';
import { formatMoney } from '../purchaseMockData.js';

export default function TabPurchaseReceipt({ onMakeAction, prefill, onClearPrefill }) {
  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchPurchaseReceipts();
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load purchase receipts.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchPurchaseReceipts().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load purchase receipts.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingDocNo || prefill) {
    return (
      <CreatePurchaseReceipt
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
          <h2 className="erp-tab-title">Purchase Receipt</h2>
          <p className="erp-tab-desc">Track goods received notes (GRN) from suppliers.</p>
        </div>
        <TransactionFormButton label="Create Purchase Receipt" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading purchase receipts...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No purchase receipts yet. Click <strong>Create Purchase Receipt</strong> to add one.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Receipt No</th><th>Supplier</th><th>Against Order</th><th>Date</th><th>Items</th><th>Qty</th><th>Grand Total</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                  <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                  <td>{rec.supplier_name}</td>
                  <td>{rec.against_order_no || '—'}</td>
                  <td>{rec.posting_date}</td>
                  <td>{rec.details_count ?? 0}</td>
                  <td>{Number(rec.total_qty || 0)}</td>
                  <td>{formatMoney(rec.grand_total, rec.currency)}</td>
                  <td><span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="erp-row-actions">
                      <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />
                      <ActionMenu
                        label="Make"
                        disabled={rec.status !== 'Submitted'}
                        items={[
                          { key: 'invoice', label: 'Make Purchase Invoice', icon: <FileText size={14} />, onClick: () => onMakeAction?.('invoice', rec.doc_no, 'receipt') },
                          { key: 'payment', label: 'Make Purchase Payment', icon: <CreditCard size={14} />, onClick: () => onMakeAction?.('payment', rec.doc_no, 'receipt') },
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
        <ViewPurchaseReceipt
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onMakeAction={(targetTabId, docNo) => { setSelectedDocNo(null); onMakeAction?.(targetTabId, docNo, 'receipt'); }}
          onEdit={(docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); }}
        />
      )}
    </div>
  );
}
