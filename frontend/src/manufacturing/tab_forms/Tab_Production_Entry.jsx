import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchProductionEntries } from '../../components/manufacturing.js';
import CreateProductionEntry from '../create_forms/Create_Production_Entry.jsx';
import ViewProductionEntry from '../view_forms/View_Production_Entry.jsx';
import { formatMoney } from '../manufacturingConstants.js';

export default function TabProductionEntry({ prefillWorkOrderNo = null, onClearPrefill }) {
  const [showCreate, setShowCreate] = useState(Boolean(prefillWorkOrderNo));
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchProductionEntries();
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load Production Entries.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchProductionEntries().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load Production Entries.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingDocNo || prefillWorkOrderNo) {
    return (
      <CreateProductionEntry
        editDocNo={editingDocNo}
        prefillWorkOrderNo={prefillWorkOrderNo}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); loadRecords(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Production Entry</h2>
          <p className="erp-tab-desc">Record finished Manufactured output into stock and optionally auto-consume raw materials.</p>
        </div>
        <TransactionFormButton label="Create Production Entry" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading Production Entries...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No Production Entries yet. Click <strong>Create Production Entry</strong> to record finished output.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Entry No</th><th>Work Order</th><th>Manufactured Item</th><th>Qty Produced</th><th>FG Warehouse</th><th>Unit Cost</th><th>Total Cost</th><th>Date</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                  <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                  <td>{rec.work_order_no}</td>
                  <td><strong>{rec.output_item_code}</strong></td>
                  <td style={{ color: 'var(--erp-success-text, #15803d)', fontWeight: 600 }}>+{Number(rec.qty_produced || 0)} {rec.uom}</td>
                  <td>{rec.fg_warehouse}</td>
                  <td>{formatMoney(rec.unit_cost, 'INR')}</td>
                  <td>{formatMoney(rec.total_cost, 'INR')}</td>
                  <td>{rec.posting_date}</td>
                  <td><span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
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
        <ViewProductionEntry
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={(docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); }}
        />
      )}
    </div>
  );
}
