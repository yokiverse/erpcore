import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchSalarySlips } from '../../components/hrm.js';
import CreateSalarySlip from '../create_forms/Create_Salary_Slip.jsx';
import ViewSalarySlip from '../view_forms/View_Salary_Slip.jsx';
import { formatMoney, getMonthName } from '../hrmConstants.js';

export default function TabPayroll() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchSalarySlips();
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load salary slips.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchSalarySlips().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load salary slips.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingDocNo) {
    return (
      <CreateSalarySlip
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
          <h2 className="erp-tab-title">Payroll &amp; Salary Slips</h2>
          <p className="erp-tab-desc">Generate monthly payslips auto-calculated from Attendance &amp; Leave.</p>
        </div>
        <TransactionFormButton label="Generate Salary Slip" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading salary slips...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No salary slips yet. Click <strong>Generate Salary Slip</strong> to create one.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Slip No</th><th>Employee</th><th>Period</th><th>Present</th><th>Absent/LWP</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.doc_no} className="erp-list-row-clickable" onClick={() => setSelectedDocNo(rec.doc_no)}>
                  <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedDocNo(rec.doc_no); }}>{rec.doc_no}</button></td>
                  <td><strong>{rec.employee_name}</strong></td>
                  <td>{getMonthName(rec.payroll_month)} {rec.payroll_year}</td>
                  <td>{Number(rec.present_days || 0)}</td>
                  <td>{Number(rec.absent_days || 0) + Number(rec.unpaid_leave_days || 0)}</td>
                  <td>{formatMoney(rec.gross_earnings, rec.currency)}</td>
                  <td>-{formatMoney(rec.total_deductions, rec.currency)}</td>
                  <td><strong>{formatMoney(rec.net_pay, rec.currency)}</strong></td>
                  <td><span className={`erp-status-badge erp-status-${rec.status === 'Paid' || rec.status === 'Submitted' ? 'submitted' : rec.status === 'Cancelled' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled' || rec.status === 'Paid'} onClick={() => setEditingDocNo(rec.doc_no)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedDocNo && (
        <ViewSalarySlip
          docNo={selectedDocNo}
          onClose={() => setSelectedDocNo(null)}
          onSelectDoc={setSelectedDocNo}
          onEdit={(docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); }}
          onUpdated={loadRecords}
        />
      )}
    </div>
  );
}
