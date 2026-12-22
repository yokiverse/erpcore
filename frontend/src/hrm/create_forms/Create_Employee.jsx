import { useEffect, useState } from 'react';
import { Save, AlertCircle, Maximize2, Minimize2 } from 'lucide-react';
import {
  Modal,
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  ReadOnlyCell,
  ActionButton,
  FormHeader,
  FormSection,
} from '../../components/commonItems.tsx';
import {
  CURRENCIES,
  GENDER_OPTIONS,
  EMPLOYMENT_TYPES,
  EMPLOYEE_STATUSES,
  SALARY_MODES,
  getTodayISO,
} from '../hrmConstants.js';
import {
  createEmployee,
  updateEmployee,
  fetchEmployeeDetail,
  fetchDepartments,
  fetchDesignations,
  fetchEmployees,
} from '../../components/hrm.js';

export default function CreateEmployee({
  onCancel,
  onSave,
  editEmployeeCode = null,
  quickMode = false,
  initialName = '',
}) {
  const isEditMode = Boolean(editEmployeeCode);
  const [expanded, setExpanded] = useState(!quickMode);

  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [managerOptions, setManagerOptions] = useState([]);

  const [employeeCode, setEmployeeCode] = useState('');
  const [fullName, setFullName] = useState(initialName || '');
  const [gender, setGender] = useState('Prefer not to say');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [dateOfJoining, setDateOfJoining] = useState(getTodayISO());
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');
  const [reportsTo, setReportsTo] = useState('');
  const [employmentType, setEmploymentType] = useState('Full-Time');
  const [status, setStatus] = useState('Active');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [personalEmail, setPersonalEmail] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [salaryMode, setSalaryMode] = useState('Bank Transfer');
  const [bankName, setBankName] = useState('');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [basicSalary, setBasicSalary] = useState('0');
  const [hraAllowance, setHraAllowance] = useState('0');
  const [otherAllowance, setOtherAllowance] = useState('0');
  const [standardDeduction, setStandardDeduction] = useState('0');
  const [currency, setCurrency] = useState('INR');
  const [notes, setNotes] = useState('');

  const [loadingDoc, setLoadingDoc] = useState(Boolean(editEmployeeCode));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([fetchDepartments(), fetchDesignations(), fetchEmployees()]).then(([dRes, dsRes, eRes]) => {
      if (!active) return;
      if (dRes.ok) setDepartments((dRes.data || []).map((x) => x.name));
      if (dsRes.ok) setDesignations((dsRes.data || []).map((x) => x.name));
      if (eRes.ok) {
        setManagerOptions(
          (eRes.data || [])
            .filter((e) => e.employee_code !== editEmployeeCode)
            .map((e) => ({ value: e.employee_code, label: `${e.employee_code} · ${e.full_name}` }))
        );
      }
    });
    return () => { active = false; };
  }, [editEmployeeCode]);

  useEffect(() => {
    if (!editEmployeeCode) return;
    let active = true;
    fetchEmployeeDetail(editEmployeeCode).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load employee details.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setEmployeeCode(d.employee_code || editEmployeeCode);
      setFullName(d.full_name || '');
      setGender(d.gender || 'Prefer not to say');
      setDateOfBirth(d.date_of_birth || '');
      setDateOfJoining(d.date_of_joining || getTodayISO());
      setDepartment(d.department || '');
      setDesignation(d.designation || '');
      setReportsTo(d.reports_to || '');
      setEmploymentType(d.employment_type || 'Full-Time');
      setStatus(d.status || 'Active');
      setMobile(d.mobile || '');
      setEmail(d.email || '');
      setPersonalEmail(d.personal_email || '');
      setAddress(d.address || '');
      setEmergencyContactName(d.emergency_contact_name || '');
      setEmergencyPhone(d.emergency_phone || '');
      setSalaryMode(d.salary_mode || 'Bank Transfer');
      setBankName(d.bank_name || '');
      setBankAccountNo(d.bank_account_no || '');
      setBasicSalary(String(d.basic_salary ?? 0));
      setHraAllowance(String(d.hra_allowance ?? 0));
      setOtherAllowance(String(d.other_allowance ?? 0));
      setStandardDeduction(String(d.standard_deduction ?? 0));
      setCurrency(d.currency || 'INR');
      setNotes(d.notes || '');
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editEmployeeCode]);

  const handleSubmit = async () => {
    if (!fullName.trim()) {
      setErrorMsg('Employee Full Name is required.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      employee_code: employeeCode.trim(),
      full_name: fullName.trim(),
      gender,
      date_of_birth: dateOfBirth || null,
      date_of_joining: dateOfJoining,
      department,
      designation,
      reports_to: reportsTo || '',
      employment_type: employmentType,
      status,
      mobile,
      email,
      personal_email: personalEmail,
      address,
      emergency_contact_name: emergencyContactName,
      emergency_phone: emergencyPhone,
      salary_mode: salaryMode,
      bank_name: bankName,
      bank_account_no: bankAccountNo,
      basic_salary: Number(basicSalary) || 0,
      hra_allowance: Number(hraAllowance) || 0,
      other_allowance: Number(otherAllowance) || 0,
      standard_deduction: Number(standardDeduction) || 0,
      currency,
      notes,
    };
    const res = isEditMode
      ? await updateEmployee(editEmployeeCode, payload)
      : await createEmployee(payload);
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save employee.');
      return;
    }
    onSave?.(res.data);
  };

  const showFull = !quickMode || expanded;
  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton variant="primary" icon={<Save size={15} />} label={isEditMode ? 'Update Employee' : 'Save Employee'} loading={saving} onClick={handleSubmit} />
    </>
  );

  const formBody = (
    <>
      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <FormSection title="Employee Details" columns={3}>
        {isEditMode ? (
          <ReadOnlyCell label="Employee Code" value={employeeCode} emphasis="strong" />
        ) : (
          <LabelTextBox label="Employee Code" value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} placeholder="Auto (EMP-0001)" />
        )}
        <LabelTextBox label="Full Name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Karthik Rajan" />
        <LabelDropdown label="Status" options={EMPLOYEE_STATUSES} value={status} clearable={false} onChange={(val) => setStatus(val || 'Active')} />

        <LabelTextBox label="Date of Joining" required type="date" value={dateOfJoining} onChange={(e) => setDateOfJoining(e.target.value)} />
        <LabelDropdown label="Department" options={departments} value={department || null} onChange={(val) => setDepartment(val || '')} placeholder="Select department" />
        <LabelDropdown label="Designation" options={designations} value={designation || null} onChange={(val) => setDesignation(val || '')} placeholder="Select designation" />

        <LabelTextBox label="Mobile" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="+91 98..." />
        <LabelTextBox label="Work Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
        <LabelDropdown label="Employment Type" options={EMPLOYMENT_TYPES} value={employmentType} clearable={false} onChange={(val) => setEmploymentType(val || 'Full-Time')} />
      </FormSection>

      {showFull && (
        <>
          <FormSection title="Personal & Reporting" columns={3}>
            <LabelDropdown label="Gender" options={GENDER_OPTIONS} value={gender} clearable={false} onChange={(val) => setGender(val || 'Prefer not to say')} />
            <LabelTextBox label="Date of Birth" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
            <LabelDropdown label="Reports To" options={managerOptions} value={reportsTo || null} onChange={(val) => setReportsTo(val || '')} placeholder="Optional manager" />
            <LabelTextBox label="Personal Email" type="email" value={personalEmail} onChange={(e) => setPersonalEmail(e.target.value)} />
            <LabelTextBox label="Emergency Contact Name" value={emergencyContactName} onChange={(e) => setEmergencyContactName(e.target.value)} />
            <LabelTextBox label="Emergency Phone" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} />
          </FormSection>

          <FormSection title="Salary & Bank Details" columns={3}>
            <LabelDropdown label="Currency" options={CURRENCIES} value={currency} clearable={false} onChange={(val) => setCurrency(val || 'INR')} />
            <LabelDropdown label="Salary Mode" options={SALARY_MODES} value={salaryMode} clearable={false} onChange={(val) => setSalaryMode(val || 'Bank Transfer')} />
            <LabelTextBox label="Bank Name" value={bankName} onChange={(e) => setBankName(e.target.value)} />
            <LabelTextBox label="Bank Account No" value={bankAccountNo} onChange={(e) => setBankAccountNo(e.target.value)} />
            <LabelTextBox label="Basic Salary (Monthly)" type="number" min="0" align="right" value={basicSalary} onChange={(e) => setBasicSalary(e.target.value)} />
            <LabelTextBox label="HRA Allowance" type="number" min="0" align="right" value={hraAllowance} onChange={(e) => setHraAllowance(e.target.value)} />
            <LabelTextBox label="Other Allowance" type="number" min="0" align="right" value={otherAllowance} onChange={(e) => setOtherAllowance(e.target.value)} />
            <LabelTextBox label="Standard Deduction (PF/Tax)" type="number" min="0" align="right" value={standardDeduction} onChange={(e) => setStandardDeduction(e.target.value)} />
          </FormSection>

          <FormSection title="Address & Notes" columns={2}>
            <LabelTextArea label="Address" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
            <LabelTextArea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </FormSection>
        </>
      )}
    </>
  );

  if (quickMode) {
    return (
      <Modal
        open
        onClose={onCancel}
        width={expanded ? 960 : 680}
        title={expanded ? 'Create Employee — Full Form' : 'Quick Add Employee'}
        footer={
          <div className="erp-modal-footer-split">
            <div className="erp-modal-footer-group">
              <ActionButton size="sm" variant="ghost" icon={expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />} label={expanded ? 'Compact View' : 'Expand Full Form'} onClick={() => setExpanded((p) => !p)} />
            </div>
            <div className="erp-modal-footer-group">{actionButtons}</div>
          </div>
        }
      >
        <div className="erp-form-wrapper" style={{ gap: '14px' }}>{formBody}</div>
      </Modal>
    );
  }

  if (loadingDoc) return <div className="erp-empty-workspace">Loading {editEmployeeCode}...</div>;

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isEditMode ? 'Edit Employee' : 'New Employee'}
        subtitle={isEditMode ? `Code: ${editEmployeeCode}` : 'Code auto-generates if left blank'}
        status={status}
        statusTone={status === 'Active' ? 'submitted' : status === 'On Leave' ? 'warning' : 'draft'}
        onBack={onCancel}
        actions={actionButtons}
      />
      {formBody}
      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>
    </div>
  );
}
