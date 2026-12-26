import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';
import { FormSection, LabelTextBox, ActionButton } from '../../components/commonItems.tsx';
import { usePermissions } from '../../components/permissions.js';
import {
  fetchDepartments,
  createDepartment,
  fetchDesignations,
  createDesignation,
  fetchHolidays,
  createHoliday,
  deleteHoliday,
} from '../../components/hrm.js';
import { getTodayISO } from '../hrmConstants.js';

export default function TabHrmSetup() {
  const { canCreate, canDelete } = usePermissions();
  const canCreateSetup = canCreate('hrm.setup');
  const canDeleteSetup = canDelete('hrm.setup');
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [desigName, setDesigName] = useState('');
  const [desigDesc, setDesigDesc] = useState('');
  const [holDate, setHolDate] = useState(getTodayISO());
  const [holTitle, setHolTitle] = useState('');

  const loadAll = useCallback(async () => {
    const [d, ds, h] = await Promise.all([fetchDepartments(), fetchDesignations(), fetchHolidays()]);
    if (d.ok) setDepartments(d.data);
    if (ds.ok) setDesignations(ds.data);
    if (h.ok) setHolidays(h.data);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchDepartments(), fetchDesignations(), fetchHolidays()]).then(([d, ds, h]) => {
      if (!active) return;
      if (d.ok) setDepartments(d.data);
      if (ds.ok) setDesignations(ds.data);
      if (h.ok) setHolidays(h.data);
    });
    return () => { active = false; };
  }, []);

  const handleAddDept = async () => {
    if (!deptName.trim()) { setErrorMsg('Department name is required.'); return; }
    setErrorMsg('');
    const res = await createDepartment({ name: deptName.trim(), description: deptDesc.trim() });
    if (!res.ok) { setErrorMsg(res.error || 'Could not add department.'); return; }
    setDeptName(''); setDeptDesc(''); loadAll();
  };

  const handleAddDesig = async () => {
    if (!desigName.trim()) { setErrorMsg('Designation name is required.'); return; }
    setErrorMsg('');
    const res = await createDesignation({ name: desigName.trim(), description: desigDesc.trim() });
    if (!res.ok) { setErrorMsg(res.error || 'Could not add designation.'); return; }
    setDesigName(''); setDesigDesc(''); loadAll();
  };

  const handleAddHoliday = async () => {
    if (!holDate || !holTitle.trim()) { setErrorMsg('Holiday date and title are required.'); return; }
    setErrorMsg('');
    const res = await createHoliday({ holiday_date: holDate, title: holTitle.trim() });
    if (!res.ok) { setErrorMsg(res.error || 'Could not add holiday.'); return; }
    setHolTitle(''); loadAll();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {errorMsg && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{errorMsg}</span></div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        <FormSection title="Departments" columns={1}>
          {canCreateSetup && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'end' }}>
              <LabelTextBox label="Name" size="sm" value={deptName} onChange={(e) => setDeptName(e.target.value)} placeholder="e.g. Engineering" />
              <LabelTextBox label="Description" size="sm" value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} placeholder="Optional" />
              <ActionButton size="sm" variant="primary" icon={<Plus size={14} />} label="Add" onClick={handleAddDept} />
            </div>
          )}
          <div className="erp-list-table-wrap" style={{ marginTop: '10px' }}>
            <table className="erp-list-table">
              <thead><tr><th>Department</th><th>Description</th></tr></thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.id}><td><strong>{d.name}</strong></td><td>{d.description || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </FormSection>

        <FormSection title="Designations" columns={1}>
          {canCreateSetup && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'end' }}>
              <LabelTextBox label="Title" size="sm" value={desigName} onChange={(e) => setDesigName(e.target.value)} placeholder="e.g. Manager" />
              <LabelTextBox label="Description" size="sm" value={desigDesc} onChange={(e) => setDesigDesc(e.target.value)} placeholder="Optional" />
              <ActionButton size="sm" variant="primary" icon={<Plus size={14} />} label="Add" onClick={handleAddDesig} />
            </div>
          )}
          <div className="erp-list-table-wrap" style={{ marginTop: '10px' }}>
            <table className="erp-list-table">
              <thead><tr><th>Designation</th><th>Description</th></tr></thead>
              <tbody>
                {designations.length === 0 ? (
                  <tr><td colSpan={2} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No designations added yet.</td></tr>
                ) : designations.map((d) => (
                  <tr key={d.id}><td><strong>{d.name}</strong></td><td>{d.description || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </FormSection>
      </div>

      <FormSection title="Holiday List" description="Holidays & Sundays are automatically excluded from Payroll working days and leave counts.">
        {canCreateSetup && (
          <div style={{ display: 'flex', gap: '10px', alignItems: 'end', maxWidth: '620px' }}>
            <LabelTextBox label="Holiday Date" size="sm" type="date" value={holDate} onChange={(e) => setHolDate(e.target.value)} />
            <LabelTextBox label="Holiday Title" size="sm" value={holTitle} onChange={(e) => setHolTitle(e.target.value)} placeholder="e.g. Pongal / Independence Day" />
            <ActionButton size="sm" variant="primary" icon={<Plus size={14} />} label="Add Holiday" onClick={handleAddHoliday} />
          </div>
        )}
        <div className="erp-list-table-wrap" style={{ marginTop: '10px' }}>
          <table className="erp-list-table">
            <thead><tr><th>Date</th><th>Holiday</th><th></th></tr></thead>
            <tbody>
              {holidays.length === 0 ? (
                <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>No holidays added yet.</td></tr>
              ) : holidays.map((h) => (
                <tr key={h.id}>
                  <td>{h.holiday_date}</td>
                  <td><strong>{h.title}</strong></td>
                  <td style={{ width: '48px' }}>
                    {canDeleteSetup && (
                      <ActionButton size="sm" variant="ghost" iconOnly title="Delete holiday" icon={<Trash2 size={14} />} onClick={async () => { await deleteHoliday(h.id); loadAll(); }} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormSection>
    </div>
  );
}
