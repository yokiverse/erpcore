import { useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../../components/InfiniteScrollFooter.jsx';
import CreateSalarySlip from '../create_forms/Create_Salary_Slip.jsx';
import ViewSalarySlip from '../view_forms/View_Salary_Slip.jsx';
import { formatMoney, getMonthName } from '../hrmConstants.js';

const STATUS_FILTERS = ['All', 'Draft', 'Submitted', 'Paid', 'Cancelled'];

export default function TabPayroll() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('hrm.payroll');
  const canEditDoc = canEdit('hrm.payroll');

  const [showCreate, setShowCreate] = useState(false);
  const [editingDocNo, setEditingDocNo] = useState(null);
  const [selectedDocNo, setSelectedDocNo] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const debouncedSearch = useDebouncedValue(search, 300);

  const list = useInfiniteList({
    queryKey: ['hrm', 'salary-slips'],
    endpoint: '/hrm/salary-slips/',
    params: { q: debouncedSearch, status },
  });

  if (showCreate || editingDocNo) {
    return (
      <CreateSalarySlip
        editDocNo={editingDocNo}
        onCancel={() => { setShowCreate(false); setEditingDocNo(null); }}
        onSave={() => { setShowCreate(false); setEditingDocNo(null); list.invalidate(); }}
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
        {canCreateDoc && <TransactionFormButton label="Generate Salary Slip" onClick={() => setShowCreate(true)} />}
      </div>

      <ListFilterBar searchValue={search} onSearchChange={setSearch} searchPlaceholder="Search slip no. or employee..." statusOptions={STATUS_FILTERS} statusValue={status} onStatusChange={setStatus} total={list.total} isFetching={list.isFetching && !list.isFetchingNextPage} />

      {list.isError && <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}><AlertCircle size={16} /><span>{list.error || 'Could not load salary slips.'}</span></div>}

      {list.isLoading ? (
        <div className="erp-empty-workspace">Loading salary slips...</div>
      ) : list.items.length === 0 ? (
        <div className="erp-empty-workspace">No salary slips match your filter.</div>
      ) : (
        <>
          <div className="erp-list-table-wrap">
            <table className="erp-list-table">
              <thead>
                <tr><th>Slip No</th><th>Employee</th><th>Period</th><th>Present</th><th>Absent/LWP</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {list.items.map((rec) => (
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
                      {canEditDoc && <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" disabled={rec.status === 'Cancelled' || rec.status === 'Paid'} onClick={() => setEditingDocNo(rec.doc_no)} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />
        </>
      )}

      {selectedDocNo && (
        <ViewSalarySlip docNo={selectedDocNo} onClose={() => setSelectedDocNo(null)} onSelectDoc={setSelectedDocNo} onEdit={canEditDoc ? (docNo) => { setSelectedDocNo(null); setEditingDocNo(docNo); } : undefined} onUpdated={list.invalidate} />
      )}
    </div>
  );
}
