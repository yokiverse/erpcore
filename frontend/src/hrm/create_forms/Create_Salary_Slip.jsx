import { useEffect, useMemo, useState } from 'react';
import { Save, Send, AlertCircle, Trash2, RefreshCw } from 'lucide-react';
import {
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  TextBox,
  SearchableDropdown,
  ReadOnlyCell,
  ActionButton,
  FormHeader,
  FormSection,
  EditableGrid,
  TotalsSummary,
} from '../../components/commonItems.tsx';
import { MONTH_OPTIONS, SALARY_MODES, formatMoney } from '../hrmConstants.js';
import {
  fetchEmployees,
  fetchPayrollPreview,
  createSalarySlip,
  updateSalarySlip,
  amendSalarySlip,
  fetchSalarySlipDetail,
} from '../../components/hrm.js';

const NOW = new Date();

export default function CreateSalarySlip({ onCancel, onSave, editDocNo = null, docNumber = 'Auto-generated' }) {
  const isEditMode = Boolean(editDocNo);
  const displayDocNo = editDocNo || docNumber;

  const [employees, setEmployees] = useState([]);
  const [employeeCode, setEmployeeCode] = useState(null);
  const [month, setMonth] = useState(NOW.getMonth() + 1);
  const [year, setYear] = useState(String(NOW.getFullYear()));
  const [paymentMode, setPaymentMode] = useState('Bank Transfer');
  const [currency, setCurrency] = useState('INR');
  const [remarks, setRemarks] = useState('');

  const [summary, setSummary] = useState({
    working_days: 0, present_days: 0, half_days: 0, paid_leave_days: 0, unpaid_leave_days: 0, absent_days: 0,
  });
  const [components, setComponents] = useState([]);

  const [docStatus, setDocStatus] = useState('Draft');
  const [cancelReason, setCancelReason] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(Boolean(editDocNo));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchEmployees().then((res) => {
      if (!active) return;
      if (res.ok) setEmployees(res.data || []);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchSalarySlipDetail(editDocNo).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load Salary Slip.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setEmployeeCode(d.employee_code || null);
      setMonth(Number(d.payroll_month || NOW.getMonth() + 1));
      setYear(String(d.payroll_year || NOW.getFullYear()));
      setPaymentMode(d.payment_mode || 'Bank Transfer');
      setCurrency(d.currency || 'INR');
      setRemarks(d.remarks || '');
      setDocStatus(d.status || 'Draft');
      setSummary({
        working_days: Number(d.working_days || 0),
        present_days: Number(d.present_days || 0),
        half_days: Number(d.half_days || 0),
        paid_leave_days: Number(d.paid_leave_days || 0),
        unpaid_leave_days: Number(d.unpaid_leave_days || 0),
        absent_days: Number(d.absent_days || 0),
      });
      setComponents(
        (d.components || []).map((c) => ({
          id: c.id || `${c.idx}-${Math.random().toString(36).slice(2, 6)}`,
          componentType: c.component_type || 'Earning',
          componentName: c.component_name || '',
          amount: Number(c.amount || 0),
        }))
      );
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const loadPreview = async (emp, m, y) => {
    if (!emp) return;
    setLoadingPreview(true);
    const res = await fetchPayrollPreview(emp, m, Number(y) || NOW.getFullYear());
    setLoadingPreview(false);
    if (!res.ok || !res.data) {
      setErrorMsg(res.error || 'Could not calculate payroll preview.');
      return;
    }
    const p = res.data;
    setErrorMsg('');
    setCurrency(p.currency || 'INR');
    setPaymentMode(p.payment_mode || 'Bank Transfer');
    setSummary({
      working_days: Number(p.working_days || 0),
      present_days: Number(p.present_days || 0),
      half_days: Number(p.half_days || 0),
      paid_leave_days: Number(p.paid_leave_days || 0),
      unpaid_leave_days: Number(p.unpaid_leave_days || 0),
      absent_days: Number(p.absent_days || 0),
    });
    setComponents(
      (p.components || []).map((c, idx) => ({
        id: `prev-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        componentType: c.component_type,
        componentName: c.component_name,
        amount: Number(c.amount || 0),
      }))
    );
  };

  const empOptions = employees.map((e) => ({
    value: e.employee_code,
    label: `${e.employee_code} · ${e.full_name}`,
    subtitle: e.department || e.designation || '',
  }));

  const totals = useMemo(() => {
    let earnings = 0;
    let deductions = 0;
    for (const c of components) {
      const a = Number(c.amount) || 0;
      if (c.componentType === 'Deduction') deductions += a;
      else earnings += a;
    }
    return { earnings, deductions, net: Math.max(0, earnings - deductions) };
  }, [components]);

  const handleSubmit = async (status) => {
    if (!employeeCode) { setErrorMsg('Please select an Employee.'); return; }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      employee_code: employeeCode,
      payroll_month: Number(month),
      payroll_year: Number(year),
      payment_mode: paymentMode,
      remarks,
      status,
      components: components
        .filter((c) => c.componentName.trim())
        .map((c) => ({
          component_type: c.componentType,
          component_name: c.componentName.trim(),
          amount: Number(c.amount) || 0,
        })),
    };
    const res = isEditMode
      ? docStatus === 'Submitted'
        ? await amendSalarySlip(editDocNo, payload, cancelReason)
        : await updateSalarySlip(editDocNo, payload)
      : await createSalarySlip(payload);
    setSaving(false);
    if (!res.ok) { setErrorMsg(res.error || 'Could not save Salary Slip.'); return; }
    onSave?.(res.data);
  };

  const columns = [
    {
      key: 'componentType', label: 'Type', width: '140px',
      render: (row, idx) => (
        <SearchableDropdown
          size="sm"
          options={['Earning', 'Deduction']}
          value={row.componentType}
          clearable={false}
          onChange={(val) => setComponents((prev) => prev.map((r, i) => (i === idx ? { ...r, componentType: val || 'Earning' } : r)))}
        />
      ),
    },
    {
      key: 'componentName', label: 'Component Name', minWidth: '240px',
      render: (row, idx) => (
        <TextBox size="sm" value={row.componentName} onChange={(e) => setComponents((prev) => prev.map((r, i) => (i === idx ? { ...r, componentName: e.target.value } : r)))} placeholder="e.g. Bonus / PF" />
      ),
    },
    {
      key: 'amount', label: 'Amount', width: '140px', align: 'right',
      render: (row, idx) => (
        <TextBox size="sm" type="number" min="0" align="right" value={row.amount} onChange={(e) => setComponents((prev) => prev.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r)))} />
      ),
    },
    {
      key: 'actions', label: '', width: '40px', align: 'center',
      render: (_r, idx) => (
        <ActionButton size="sm" variant="ghost" iconOnly icon={<Trash2 size={14} />} onClick={() => setComponents((prev) => prev.filter((_, i) => i !== idx))} />
      ),
    },
  ];

  const isReviseMode = isEditMode && docStatus === 'Submitted';
  const isLocked = isEditMode && (docStatus === 'Cancelled' || docStatus === 'Paid');

  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton variant="secondary" icon={<Save size={15} />} label={isReviseMode ? 'Cancel & Save Draft' : 'Save Draft'} loading={saving} disabled={isLocked} onClick={() => handleSubmit('Draft')} />
      <ActionButton variant="primary" icon={<Send size={15} />} label={isReviseMode ? 'Cancel & Submit Revision' : 'Submit'} loading={saving} disabled={isLocked} onClick={() => handleSubmit('Submitted')} />
    </>
  );

  if (loadingDoc) return <div className="erp-empty-workspace">Loading {editDocNo}...</div>;

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isReviseMode ? 'Revise Salary Slip' : isEditMode ? 'Edit Salary Slip' : 'Generate Salary Slip'}
        subtitle={`Document: ${displayDocNo}`}
        status={docStatus}
        statusTone={docStatus === 'Paid' || docStatus === 'Submitted' ? 'submitted' : docStatus === 'Cancelled' ? 'warning' : 'draft'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {isReviseMode && (
        <div className="erp-form-banner-warning" role="status">
          <div className="erp-form-banner-warning-row"><AlertCircle size={16} /><span>Revising submitted slip <strong>{editDocNo}</strong> cancels it and creates a linked revision.</span></div>
          <LabelTextBox label="Reason for Revision" size="sm" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </div>
      )}

      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Payroll Period" columns={4}>
        <LabelDropdown
          label="Employee"
          required
          options={empOptions}
          value={employeeCode}
          onChange={(val) => { setEmployeeCode(val); if (val) loadPreview(val, month, year); }}
          placeholder="Select employee..."
        />
        <LabelDropdown
          label="Month"
          options={MONTH_OPTIONS}
          value={month}
          clearable={false}
          onChange={(val) => { const m = Number(val) || 1; setMonth(m); if (employeeCode) loadPreview(employeeCode, m, year); }}
        />
        <LabelTextBox
          label="Year"
          type="number"
          value={year}
          onChange={(e) => setYear(e.target.value)}
        />
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <ActionButton variant="outline" icon={<RefreshCw size={14} />} label="Recalculate" loading={loadingPreview} onClick={() => loadPreview(employeeCode, month, year)} />
        </div>
      </FormSection>

      <FormSection title="Attendance Summary (Auto-Calculated)" columns={6}>
        <ReadOnlyCell label="Working Days" value={summary.working_days} emphasis="strong" />
        <ReadOnlyCell label="Present / WFH" value={summary.present_days} />
        <ReadOnlyCell label="Half Days" value={summary.half_days} />
        <ReadOnlyCell label="Paid Leave" value={summary.paid_leave_days} />
        <ReadOnlyCell label="Unpaid Leave" value={summary.unpaid_leave_days} />
        <ReadOnlyCell label="Absent" value={summary.absent_days} />
      </FormSection>

      <FormSection title="Earnings & Deductions">
        <EditableGrid
          columns={columns}
          rows={components}
          onAddRow={() => setComponents((prev) => [...prev, { id: `${Date.now()}`, componentType: 'Earning', componentName: '', amount: 0 }])}
          addRowLabel="Add Component"
        />
      </FormSection>

      <div className="erp-form-split-bottom">
        <FormSection title="Payment & Notes" columns={2}>
          <LabelDropdown label="Payment Mode" options={SALARY_MODES} value={paymentMode} clearable={false} onChange={(val) => setPaymentMode(val || 'Bank Transfer')} />
          <LabelTextArea label="Remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FormSection>
        <TotalsSummary
          rows={[
            { label: 'Gross Earnings', value: formatMoney(totals.earnings, currency) },
            { label: 'Total Deductions', value: `-${formatMoney(totals.deductions, currency)}` },
            { label: 'Net Pay', value: formatMoney(totals.net, currency), emphasis: 'accent', divider: true },
          ]}
        />
      </div>

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>
    </div>
  );
}
