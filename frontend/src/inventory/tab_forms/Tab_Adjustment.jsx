import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchAdjustments } from '../../components/inventory.js';
import CreateAdjustment from '../create_forms/Create_Adjustment.jsx';
import ViewAdjustment from '../view_forms/View_Adjustment.jsx';
import { formatMoney } from '../inventoryMockData.js';

export default function TabAdjustment() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdjustments();
    if (res.ok) {
      setRecords(res.data);
      setLoadError('');
    } else {
      setLoadError(res.error || 'Could not load stock adjustments.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchAdjustments().then((res) => {
      if (!active) return;
      if (res.ok) {
        setRecords(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error || 'Could not load stock adjustments.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingDocNo) {
    return (
      <CreateAdjustment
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
          <h2 className="erp-tab-title">Adjustment</h2>
          <p className="erp-tab-desc">Reconcile physical stock counts and post delta adjustments to Stock Moves.</p>
        </div>
        <TransactionFormButton label="Create Adjustment" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} /><span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="erp-empty-workspace">Loading stock adjustments...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">
          No stock adjustments yet. Click <strong>Create Adjustment</strong> to add one.
        </div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr>
                <th>Adjustment No</th>
                <th>Type</th>
                <th>Warehouse</th>
                <th>Date</th>
                <th>Items</th>
                <th>Net Qty Diff</th>
                <th>Value Diff</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => {
                const diff = Number(rec.net_qty_diff || 0);
                return (
                  <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                    <td>
                      <button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>
                        {rec.doc_no}
                      </button>
                    </td>
                    <td>{rec.adjustment_type}</td>
                    <td>{rec.warehouse}</td>
                    <td>{rec.posting_date}</td>
                    <td>{rec.total_items ?? rec.details_count ?? 0}</td>
                    <td style={{ fontWeight: 600, color: diff > 0 ? 'var(--erp-success-text, #15803d)' : diff < 0 ? 'var(--erp-danger-text, #b91c1c)' : 'inherit' }}>
                      {diff > 0 ? `+${diff}` : diff}
                    </td>
                    <td>{formatMoney(rec.total_value_diff, 'INR')}</td>
                    <td>
                      <span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>
                        {rec.status}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedDocNo && (
        <ViewAdjustment
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={(docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); }}
        />
      )}
    </div>
  );
}
