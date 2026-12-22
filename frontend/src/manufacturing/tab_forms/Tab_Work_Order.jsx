import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil, PackageMinus, Factory } from 'lucide-react';
import { TransactionFormButton, ActionButton, ActionMenu } from '../../components/commonItems.tsx';
import { fetchWorkOrders } from '../../components/manufacturing.js';
import CreateWorkOrder from '../create_forms/Create_Work_Order.jsx';
import ViewWorkOrder from '../view_forms/View_Work_Order.jsx';
import { formatMoney } from '../manufacturingConstants.js';

export default function TabWorkOrder({ prefillBomNo = null, onClearPrefill, onMakeAction }) {
  const [showCreate, setShowCreate] = useState(Boolean(prefillBomNo));
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchWorkOrders();
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load Work Orders.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchWorkOrders().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load Work Orders.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingDocNo || prefillBomNo) {
    return (
      <CreateWorkOrder
        editDocNo={editingDocNo}
        prefillBomNo={prefillBomNo}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); onClearPrefill?.(); loadRecords(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Work Order</h2>
          <p className="erp-tab-desc">Plan and track production of Manufactured items from Raw Materials.</p>
        </div>
        <TransactionFormButton label="Create Work Order" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading Work Orders...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No Work Orders yet. Click <strong>Create Work Order</strong> to start production.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Work Order</th><th>Manufactured Item</th><th>BOM</th><th>Target Qty</th><th>Produced</th><th>Planned Cost</th><th>Start Date</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                  <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                  <td><strong>{rec.production_item}</strong> {rec.item_name ? `· ${rec.item_name}` : ''}</td>
                  <td>{rec.bom_no || '—'}</td>
                  <td>{Number(rec.qty_to_produce || 0)} {rec.uom}</td>
                  <td><strong>{Number(rec.qty_produced || 0)}</strong></td>
                  <td>{formatMoney(rec.total_planned_cost, 'INR')}</td>
                  <td>{rec.planned_start_date}</td>
                  <td><span className={`erp-status-badge erp-status-${rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="erp-row-actions">
                      <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled'} onClick={() => setEditingDocNo(rec.doc_no)} />
                      <ActionMenu
                        label="Make"
                        disabled={rec.status !== 'Submitted'}
                        items={[
                          { key: 'issue', label: 'Make Material Issue', icon: <PackageMinus size={14} />, onClick: () => onMakeAction?.('material-issue', rec.doc_no) },
                          { key: 'produce', label: 'Make Production Entry', icon: <Factory size={14} />, onClick: () => onMakeAction?.('production-entry', rec.doc_no) },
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
        <ViewWorkOrder
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={(docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); }}
          onMakeAction={(targetTab, woNo) => { setSelectedDocNo(null); onMakeAction?.(targetTab, woNo); }}
        />
      )}
    </div>
  );
}
