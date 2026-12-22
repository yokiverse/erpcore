import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  ActionButton,
  FormHeader,
  FormSection,
  LabelDropdown,
  LabelTextArea,
  LabelTextBox,
  SearchableDropdown,
  TextBox,
} from '../../components/commonItems.tsx';
import {
  createOpportunity,
  fetchLeads,
  fetchOpportunityDetail,
  updateOpportunity,
} from '../../components/customer.js';
import { useInventoryItems } from '../../inventory/useInventoryItems.js';
import { useCustomers } from '../useCustomers.js';
import { useCrmLookups } from '../useCrmLookups.js';
import {
  CURRENCIES,
  OPPORTUNITY_TYPES,
  TERRITORIES,
  crmTodayIso,
  formatMoney,
} from '../customerConstants.js';

const blankItem = () => ({ item_code: '', item_name: '', description: '', qty: '1', uom: 'Nos', rate: '0' });

export default function CreateOpportunity({ editDocNo = null, prefillLead = null, onSaved, onCancel }) {
  const { itemOptions } = useInventoryItems('selling');
  const { customerOptions } = useCustomers();
  const { stageOptions, sourceOptions, ownerOptions } = useCrmLookups();
  const [leads, setLeads] = useState([]);

  const [form, setForm] = useState({
    title: prefillLead ? `${prefillLead.company_name || prefillLead.lead_name} — Deal` : '',
    opportunity_from: prefillLead ? 'Lead' : 'Customer',
    party_code: prefillLead?.doc_no || '',
    party_name: prefillLead ? prefillLead.company_name || prefillLead.lead_name : '',
    contact_name: prefillLead?.lead_name || '',
    contact_email: prefillLead?.email || '',
    contact_mobile: prefillLead?.mobile || prefillLead?.phone || '',
    opportunity_type: 'Sales',
    sales_stage: 'Qualification',
    probability: '15',
    expected_closing: '',
    transaction_date: crmTodayIso(),
    currency: 'INR',
    estimated_amount: '',
    source: prefillLead?.source || '',
    campaign: '',
    territory: prefillLead?.territory || 'India',
    owner: prefillLead?.lead_owner || '',
    status: 'Open',
    remarks: '',
  });
  const [items, setItems] = useState([blankItem()]);
  const [loading, setLoading] = useState(Boolean(editDocNo));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchLeads('All').then((res) => {
      if (active && res.ok) setLeads(res.data?.results || []);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchOpportunityDetail(editDocNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const d = res.data;
        setForm({
          title: d.title || '',
          opportunity_from: d.opportunity_from || 'Lead',
          party_code: d.party_code || '',
          party_name: d.party_name || '',
          contact_name: d.contact_name || '',
          contact_email: d.contact_email || '',
          contact_mobile: d.contact_mobile || '',
          opportunity_type: d.opportunity_type || 'Sales',
          sales_stage: d.sales_stage || 'Qualification',
          probability: String(d.probability ?? '15'),
          expected_closing: d.expected_closing || '',
          transaction_date: d.transaction_date || crmTodayIso(),
          currency: d.currency || 'INR',
          estimated_amount: String(d.estimated_amount || ''),
          source: d.source || '',
          campaign: d.campaign || '',
          territory: d.territory || 'India',
          owner: d.owner || '',
          status: d.status || 'Open',
          remarks: d.remarks || '',
        });
        const loaded = (d.items || []).map((it) => ({
          item_code: it.item_code || '',
          item_name: it.item_name || '',
          description: it.description || '',
          qty: String(it.qty || '1'),
          uom: it.uom || 'Nos',
          rate: String(it.rate || '0'),
        }));
        setItems(loaded.length ? loaded : [blankItem()]);
      } else {
        setError(res.error || 'Failed to load opportunity.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const leadOptions = leads.map((l) => ({
    value: l.doc_no,
    label: `${l.doc_no} · ${l.company_name || l.lead_name}`,
    subtitle: l.lead_name,
    raw: l,
  }));

  const partyOptions = form.opportunity_from === 'Lead' ? leadOptions : customerOptions;

  const itemsTotal = items.reduce(
    (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.rate) || 0),
    0
  );

  const handleSelectItem = (idx, code) => {
    const found = itemOptions.find((x) => x.value === code);
    setItems((prev) =>
      prev.map((row, i) =>
        i !== idx
          ? row
          : {
              ...row,
              item_code: code || '',
              item_name: found?.itemName || '',
              description: found?.description || '',
              uom: found?.uom || 'Nos',
              rate: found ? String(found.rate) : '0',
            }
      )
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const payload = {
      ...form,
      estimated_amount: form.estimated_amount || itemsTotal,
      items: items.filter((it) => it.item_code),
    };
    const res = editDocNo ? await updateOpportunity(editDocNo, payload) : await createOpportunity(payload);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved?.(res.data);
  };

  if (loading) return <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Loading opportunity...</div>;

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <FormHeader
        title={editDocNo ? `Edit Opportunity ${editDocNo}` : 'New Opportunity'}
        subtitle="Track potential deal value, sales stage, probability, and interested items."
        onBack={onCancel}
      />

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <FormSection title="Deal Overview">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
          <LabelTextBox label="Opportunity Title" required value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g., Annual Rack Supply Deal" />
          <LabelDropdown
            label="From"
            options={[{ value: 'Lead', label: 'Lead' }, { value: 'Customer', label: 'Customer' }]}
            value={form.opportunity_from}
            onChange={(v) => setForm((p) => ({ ...p, opportunity_from: v || 'Lead', party_code: '', party_name: '' }))}
          />
          <LabelDropdown
            label={form.opportunity_from === 'Lead' ? 'Lead' : 'Customer'}
            required
            options={partyOptions}
            value={form.party_code}
            onChange={(val) => {
              if (form.opportunity_from === 'Lead') {
                const l = leadOptions.find((x) => x.value === val)?.raw;
                setForm((p) => ({
                  ...p,
                  party_code: val || '',
                  party_name: l ? l.company_name || l.lead_name : '',
                  contact_name: l?.lead_name || p.contact_name,
                  contact_email: l?.email || p.contact_email,
                  contact_mobile: l?.mobile || l?.phone || p.contact_mobile,
                  source: l?.source || p.source,
                }));
              } else {
                const c = customerOptions.find((x) => x.value === val);
                setForm((p) => ({ ...p, party_code: val || '', party_name: c?.customerName || c?.label || val || '' }));
              }
            }}
          />
          <LabelDropdown
            label="Sales Stage"
            options={stageOptions}
            value={form.sales_stage}
            onChange={(val) => {
              const st = stageOptions.find((x) => x.value === val);
              setForm((p) => ({ ...p, sales_stage: val || 'Qualification', probability: st ? String(st.probability) : p.probability }));
            }}
          />
          <LabelTextBox label="Probability (%)" type="number" min="0" max="100" value={form.probability} onChange={(e) => set('probability', e.target.value)} />
          <LabelTextBox label="Expected Closing" type="date" value={form.expected_closing} onChange={(e) => set('expected_closing', e.target.value)} />
          <LabelDropdown label="Type" options={OPPORTUNITY_TYPES} value={form.opportunity_type} onChange={(v) => set('opportunity_type', v || 'Sales')} />
          <LabelTextBox label="Estimated Deal Value" type="number" step="0.01" value={form.estimated_amount} onChange={(e) => set('estimated_amount', e.target.value)} placeholder={itemsTotal > 0 ? String(itemsTotal.toFixed(2)) : '0.00'} />
          <LabelDropdown label="Currency" options={CURRENCIES.map((c) => ({ value: c, label: c }))} value={form.currency} onChange={(v) => set('currency', v || 'INR')} />
          <LabelDropdown label="Source" options={sourceOptions} value={form.source} onChange={(v) => set('source', v || '')} />
          <LabelDropdown label="Owner" options={ownerOptions} value={form.owner} onChange={(v) => set('owner', v || '')} />
          <LabelDropdown label="Territory" options={TERRITORIES.map((t) => ({ value: t, label: t }))} value={form.territory} onChange={(v) => set('territory', v || 'India')} />
        </div>
      </FormSection>

      <FormSection title="Interested Items (Optional)" subtitle="Line items auto-calculate estimated deal value.">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '680px' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', fontSize: '0.78rem', color: '#475569' }}>
                <th style={{ padding: '8px' }}>Item</th>
                <th style={{ padding: '8px', width: '90px' }}>Qty</th>
                <th style={{ padding: '8px', width: '80px' }}>UOM</th>
                <th style={{ padding: '8px', width: '120px' }}>Rate</th>
                <th style={{ padding: '8px', width: '120px', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '8px', width: '40px' }} />
              </tr>
            </thead>
            <tbody>
              {items.map((row, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '6px' }}>
                    <SearchableDropdown size="sm" options={itemOptions} value={row.item_code} onChange={(v) => handleSelectItem(idx, v)} placeholder="Select item..." />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <TextBox size="sm" type="number" step="0.01" value={row.qty} onChange={(e) => setItems((p) => p.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))} />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <TextBox size="sm" value={row.uom} onChange={(e) => setItems((p) => p.map((r, i) => (i === idx ? { ...r, uom: e.target.value } : r)))} />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <TextBox size="sm" type="number" step="0.01" value={row.rate} onChange={(e) => setItems((p) => p.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r)))} />
                  </td>
                  <td style={{ padding: '6px', textAlign: 'right', fontWeight: 600 }}>
                    {formatMoney((Number(row.qty) || 0) * (Number(row.rate) || 0), form.currency)}
                  </td>
                  <td style={{ padding: '6px', textAlign: 'center' }}>
                    <button type="button" onClick={() => setItems((p) => (p.length > 1 ? p.filter((_, i) => i !== idx) : p))} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px' }}>
          <ActionButton type="button" size="sm" variant="secondary" onClick={() => setItems((p) => [...p, blankItem()])}>
            <Plus size={14} /> Add Item
          </ActionButton>
          <span style={{ fontSize: '0.88rem' }}>Items Total: <strong>{formatMoney(itemsTotal, form.currency)}</strong></span>
        </div>
      </FormSection>

      <FormSection title="Notes">
        <LabelTextArea label="Remarks" rows={2} value={form.remarks} onChange={(e) => set('remarks', e.target.value)} />
      </FormSection>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
        <ActionButton type="button" variant="secondary" onClick={onCancel}>Cancel</ActionButton>
        <ActionButton type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving...' : editDocNo ? 'Update Opportunity' : 'Create Opportunity'}
        </ActionButton>
      </div>
    </form>
  );
}
