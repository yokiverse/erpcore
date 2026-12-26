import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateEmployee from '../create_forms/Create_Employee.jsx';
import ViewEmployee from '../view_forms/View_Employee.jsx';
import { formatMoney } from '../hrmConstants.js';

const STATUS_FILTERS = ['All', 'Active', 'On Leave', 'Inactive'];

export default function TabEmployees() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('hrm.employees');
  const canEditDoc = canEdit('hrm.employees');

  const [showCreate, setShowCreate] = useState(false);
  const [editingCode, setEditingCode] = useState(null);
  const [selectedCode, setSelectedCode] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['hrm', 'employees'],
    endpoint: '/hrm/employees/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingCode) {
    return (
      <CreateEmployee
        editEmployeeCode={editingCode}
        onCancel={() => { setShowCreate(false); setEditingCode(null); }}
        onSave={() => { setShowCreate(false); setEditingCode(null); list.invalidate(); }}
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
        {canCreateDoc && <TransactionFormButton label="Add Employee" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search code, name, or department..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{list.error || 'Could not load employees.'}</span></div>}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading employees...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No employees match your filter. Click <strong>Add Employee</strong> to get started.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr><th>Code</th><th>Full Name</th><th>Department</th><th>Designation</th><th>Joining Date</th><th>Mobile</th><th>Monthly Gross</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {list.items.map((rec) => {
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
                        {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" onClick={() => setEditingCode(rec.employee_code)} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />
        </>
      )}

      {selectedCode && (
        <ViewEmployee employeeCode={selectedCode} onClose={() => setSelectedCode(null)} onEdit={canEditDoc ? (code) => { setSelectedCode(null); setEditingCode(code); } : undefined} />
      )}
    </div>
  );
}
