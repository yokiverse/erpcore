import { useEffect, useState } from 'react';
import {
  ActionButton,
  FormHeader,
  FormSection,
  LabelDropdown,
  LabelTextArea,
  LabelTextBox,
} from '../../components/commonItems.tsx';
import { createLead, fetchLeadDetail, updateLead } from '../../components/customer.js';
import { useCrmLookups } from '../useCrmLookups.js';
import {
  LEAD_STATUSES,
  QUALIFICATION_STATUSES,
  REQUEST_TYPES,
  SALUTATIONS,
  TERRITORIES,
} from '../customerConstants.js';

export default function CreateLead({ editDocNo = null, onSaved, onCancel }) {
  const { sourceOptions, ownerOptions } = useCrmLookups();
  const [form, setForm] = useState({
    salutation: '',
    lead_name: '',
    company_name: '',
    job_title: '',
    email: '',
    phone: '',
    mobile: '',
    whatsapp_no: '',
    website: '',
    source: 'Website',
    industry: '',
    market_segment: '',
    territory: 'India',
    request_type: 'Product Enquiry',
    no_of_employees: '',
    lead_owner: '',
    qualification_status: 'In Process',
    status: 'Lead',
    address: '',
    city: '',
    state: '',
    country: 'India',
    next_followup_date: '',
    notes: '',
  });
  const [loading, setLoading] = useState(Boolean(editDocNo));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchLeadDetail(editDocNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const d = res.data;
        setForm({
          salutation: d.salutation || '',
          lead_name: d.lead_name || '',
          company_name: d.company_name || '',
          job_title: d.job_title || '',
          email: d.email || '',
          phone: d.phone || '',
          mobile: d.mobile || '',
          whatsapp_no: d.whatsapp_no || '',
          website: d.website || '',
          source: d.source || '',
          industry: d.industry || '',
          market_segment: d.market_segment || '',
          territory: d.territory || 'India',
          request_type: d.request_type || 'Product Enquiry',
          no_of_employees: d.no_of_employees || '',
          lead_owner: d.lead_owner || '',
          qualification_status: d.qualification_status || 'In Process',
          status: d.status || 'Lead',
          address: d.address || '',
          city: d.city || '',
          state: d.state || '',
          country: d.country || 'India',
          next_followup_date: d.next_followup_date || '',
          notes: d.notes || '',
        });
      } else {
        setError(res.error || 'Failed to load lead.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const res = editDocNo ? await updateLead(editDocNo, form) : await createLead(form);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved?.(res.data);
  };

  if (loading) return <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Loading lead...</div>;

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <FormHeader
        title={editDocNo ? `Edit Lead ${editDocNo}` : 'New Lead'}
        subtitle="Capture prospect details, source, qualification status, and next follow-up."
        onBack={onCancel}
      />

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <FormSection title="Lead & Contact Details">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
          <LabelDropdown label="Salutation" options={SALUTATIONS} value={form.salutation} onChange={(v) => set('salutation', v || '')} />
          <LabelTextBox label="Lead Name" required value={form.lead_name} onChange={(e) => set('lead_name', e.target.value)} placeholder="Contact person full name" />
          <LabelTextBox label="Company Name" value={form.company_name} onChange={(e) => set('company_name', e.target.value)} placeholder="Organisation name" />
          <LabelTextBox label="Job Title" value={form.job_title} onChange={(e) => set('job_title', e.target.value)} placeholder="e.g., Procurement Manager" />
          <LabelTextBox label="Mobile" value={form.mobile} onChange={(e) => set('mobile', e.target.value)} placeholder="+91 ..." />
          <LabelTextBox label="Phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
          <LabelTextBox label="WhatsApp" value={form.whatsapp_no} onChange={(e) => set('whatsapp_no', e.target.value)} />
          <LabelTextBox label="Email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
          <LabelTextBox label="Website" value={form.website} onChange={(e) => set('website', e.target.value)} placeholder="https://..." />
        </div>
      </FormSection>

      <FormSection title="Qualification & Pipeline">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
          <LabelDropdown label="Status" options={LEAD_STATUSES.filter((s) => s !== 'All').map((s) => ({ value: s, label: s }))} value={form.status} onChange={(v) => set('status', v || 'Lead')} />
          <LabelDropdown label="Qualification" options={QUALIFICATION_STATUSES} value={form.qualification_status} onChange={(v) => set('qualification_status', v || 'In Process')} />
          <LabelDropdown label="Lead Source" options={sourceOptions} value={form.source} onChange={(v) => set('source', v || '')} placeholder="Select source..." />
          <LabelDropdown label="Request Type" options={REQUEST_TYPES} value={form.request_type} onChange={(v) => set('request_type', v || 'Product Enquiry')} />
          <LabelDropdown label="Owner (Sales Rep)" options={ownerOptions} value={form.lead_owner} onChange={(v) => set('lead_owner', v || '')} placeholder="Assign owner..." />
          <LabelDropdown label="Territory" options={TERRITORIES.map((t) => ({ value: t, label: t }))} value={form.territory} onChange={(v) => set('territory', v || 'India')} />
          <LabelTextBox label="Industry" value={form.industry} onChange={(e) => set('industry', e.target.value)} placeholder="e.g., Manufacturing" />
          <LabelTextBox label="Next Follow-up Date" type="date" value={form.next_followup_date} onChange={(e) => set('next_followup_date', e.target.value)} />
        </div>
      </FormSection>

      <FormSection title="Address & Notes">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
          <LabelTextBox label="City" value={form.city} onChange={(e) => set('city', e.target.value)} />
          <LabelTextBox label="State" value={form.state} onChange={(e) => set('state', e.target.value)} />
          <LabelTextBox label="Country" value={form.country} onChange={(e) => set('country', e.target.value)} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', marginTop: '12px' }}>
          <LabelTextArea label="Street Address" rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} />
          <LabelTextArea label="Notes" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Enquiry summary, budget, requirements..." />
        </div>
      </FormSection>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
        <ActionButton type="button" variant="secondary" onClick={onCancel}>Cancel</ActionButton>
        <ActionButton type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving...' : editDocNo ? 'Update Lead' : 'Create Lead'}
        </ActionButton>
      </div>
    </form>
  );
}
