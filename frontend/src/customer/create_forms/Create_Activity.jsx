import { useState } from 'react';
import {
  ActionButton,
  LabelDropdown,
  LabelTextArea,
  LabelTextBox,
  Modal,
} from '../../components/commonItems.tsx';
import { createCrmActivity } from '../../components/customer.js';
import { useCrmLookups } from '../useCrmLookups.js';
import { ACTIVITY_TYPES, PRIORITIES, crmTodayIso } from '../customerConstants.js';

export default function CreateActivity({
  open = true,
  defaultRefType = 'Lead',
  defaultRefNo = '',
  defaultRefName = '',
  onSaved,
  onClose,
}) {
  const { ownerOptions } = useCrmLookups();
  const [form, setForm] = useState({
    activity_type: 'Call',
    reference_type: defaultRefType,
    reference_no: defaultRefNo,
    reference_name: defaultRefName,
    subject: '',
    description: '',
    due_date: crmTodayIso(),
    due_time: '10:00',
    owner: '',
    priority: 'Medium',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const res = await createCrmActivity(form);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved?.(res.data);
  };

  return (
    <Modal open={open} onClose={onClose} title="Log CRM Activity" subtitle="Schedule a follow-up call, meeting, email, task, or note" size="md">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {error && (
          <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
            {error}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
          <LabelDropdown label="Activity Type" options={ACTIVITY_TYPES} value={form.activity_type} onChange={(v) => setForm((p) => ({ ...p, activity_type: v || 'Call' }))} />
          <LabelDropdown label="Priority" options={PRIORITIES} value={form.priority} onChange={(v) => setForm((p) => ({ ...p, priority: v || 'Medium' }))} />
          <LabelDropdown
            label="Related To"
            options={[
              { value: 'Lead', label: 'Lead' },
              { value: 'Opportunity', label: 'Opportunity' },
              { value: 'Quotation', label: 'Quotation' },
              { value: 'Customer', label: 'Customer' },
            ]}
            value={form.reference_type}
            onChange={(v) => setForm((p) => ({ ...p, reference_type: v || 'Lead' }))}
          />
          <LabelTextBox label="Reference ID" required value={form.reference_no} onChange={(e) => setForm((p) => ({ ...p, reference_no: e.target.value }))} placeholder="e.g., CRM-LEAD-2026-0001" />
          <LabelTextBox label="Follow-up Date" type="date" value={form.due_date} onChange={(e) => setForm((p) => ({ ...p, due_date: e.target.value }))} />
          <LabelTextBox label="Time" type="time" value={form.due_time} onChange={(e) => setForm((p) => ({ ...p, due_time: e.target.value }))} />
          <LabelDropdown label="Owner" options={ownerOptions} value={form.owner} onChange={(v) => setForm((p) => ({ ...p, owner: v || '' }))} />
        </div>
        <LabelTextBox label="Subject" required value={form.subject} onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))} placeholder="e.g., Follow up on quote pricing" />
        <LabelTextArea label="Notes / Agenda" rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <ActionButton type="button" variant="secondary" onClick={onClose}>Cancel</ActionButton>
          <ActionButton type="submit" variant="primary" disabled={saving}>{saving ? 'Saving...' : 'Save Activity'}</ActionButton>
        </div>
      </form>
    </Modal>
  );
}
