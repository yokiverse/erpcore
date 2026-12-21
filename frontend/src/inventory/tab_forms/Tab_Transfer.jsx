import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchTransfers } from '../../components/inventory.js';
import CreateTransfer from '../create_forms/Create_Transfer.jsx';
import ViewTransfer from '../view_forms/View_Transfer.jsx';
import { formatMoney } from '../inventoryMockData.js';

export default function TabTransfer() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchTransfers();
    if (res.ok) {
      setRecords(res.data);
      setLoadError('');
    } else {
      setLoadError(res.error || 'Could not load stock transfers.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchTransfers().then((res) => {
      if (!active) return;
      if (res.ok) {
        setRecords(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error || 'Could not load stock transfers.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingDocNo) {
    return (
      <CreateTransfer
        editDocNo={editingDocNo}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); loadRecords(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Transfer</h2>
          <p className="erp-tab-desc">Move stock between warehouses with paired outbound/inbound Stock Moves.</p>
        </div>
        <TransactionFormButton label="Create Transfer" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} /><span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="erp-empty-workspace">Loading stock transfers...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">
          No stock transfers yet. Click <strong>Create Transfer</strong> to add one.
        </div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr>
                <th>Transfer No</th>
                <th>From Warehouse</th>
                <th>To Warehouse</th>
                <th>Date</th>
                <th>Items</th>
                <th>Qty</th>
                <th>Value</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                  <td>
                    <button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>
                      {rec.doc_no}
                    </button>
                  </td>
                  <td>{rec.source_warehouse}</td>
                  <td>{rec.target_warehouse}</td>
                  <td>{rec.posting_date}</td>
                  <td>{rec.details_count ?? 0}</td>
                  <td><strong>{Number(rec.total_qty || 0)}</strong></td>
                  <td>{formatMoney(rec.total_value, 'INR')}</td>
                  <td>
                    <span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>
                      {rec.status}
                    </span>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedDocNo && (
        <ViewTransfer
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={(docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); }}
        />
      )}
    </div>
  );
}
