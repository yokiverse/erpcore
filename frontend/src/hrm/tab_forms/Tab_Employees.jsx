import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchEmployees } from '../../components/hrm.js';
import CreateEmployee from '../create_forms/Create_Employee.jsx';
import ViewEmployee from '../view_forms/View_Employee.jsx';
import { formatMoney } from '../hrmConstants.js';

export default function TabEmployees() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingCode, setEditingCode] = useState(null);
  const [selectedCode, setSelectedCode] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchEmployees();
    if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load employees.'); }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchEmployees().then((res) => {
      if (!active) return;
      if (res.ok) { setRecords(res.data); setLoadError(''); } else { setLoadError(res.error || 'Could not load employees.'); }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingCode) {
    return (
      <CreateEmployee
        editEmployeeCode={editingCode}
        onCancel={() => { setShowCreate(false); setEditingCode(null); }}
        onSave={() => { setShowCreate(false); setEditingCode(null); loadRecords(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Employees</h2>
          <p className="erp-tab-desc">Manage employee records, roles, contact info, and salary structures.</p>
        </div>
        <TransactionFormButton label="Add Employee" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{loadError}</span></div>}

      {loading ? (
        <div className="erp-empty-workspace">Loading employees...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">No employees yet. Click <strong>Add Employee</strong> to get started.</div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr><th>Code</th><th>Full Name</th><th>Department</th><th>Designation</th><th>Joining Date</th><th>Mobile</th><th>Monthly Gross</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {records.map((rec) => {
                const gross = Number(rec.basic_salary || 0) + Number(rec.hra_allowance || 0) + Number(rec.other_allowance || 0);
                return (
                  <tr key={rec.id || rec.employee_code} className="erp-list-row-clickable" onClick={() => setSelectedCode(rec.employee_code)}>
                    <td><button type="button" className="erp-list-doc-link" onClick={(e) => { e.stopPropagation(); setSelectedCode(rec.employee_code); }}>{rec.employee_code}</button></td>
                    <td><strong>{rec.full_name}</strong></td>
                    <td>{rec.department || '—'}</td>
                    <td>{rec.designation || '—'}</td>
                    <td>{rec.date_of_joining}</td>
                    <td>{rec.mobile || '—'}</td>
                    <td>{formatMoney(gross, rec.currency)}</td>
                    <td><span className={`erp-status-badge erp-status-${rec.status === 'Active' ? 'submitted' : rec.status === 'On Leave' ? 'cancelled' : 'draft'}`}>{rec.status}</span></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" onClick={() => setEditingCode(rec.employee_code)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedCode && (
        <ViewEmployee
          employeeCode={selectedCode}
          onClose={() => setSelectedCode(null)}
          onEdit={(code) => { setSelectedCode(null); setEditingCode(code); }}
        />
      )}
    </div>
  );
}
