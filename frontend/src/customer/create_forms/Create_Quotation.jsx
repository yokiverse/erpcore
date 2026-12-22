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
  amendQuotation,
  createQuotation,
  fetchLeads,
  fetchQuotationDetail,
  updateQuotation,
} from '../../components/customer.js';
import { useInventoryItems } from '../../inventory/useInventoryItems.js';
import { useCustomers } from '../useCustomers.js';
import { useCrmLookups } from '../useCrmLookups.js';
import {
  CURRENCIES,
  PAYMENT_TERMS,
  PRICE_LISTS,
  crmTodayIso,
  formatMoney,
} from '../customerConstants.js';

const blankLine = () => ({ item_code: '', description: '', qty: '1', uom: 'Nos', rate: '0', discount_pct: '0', tax_rate: '18' });

export default function CreateQuotation({
  editDocNo = null,
  isAmend = false,
  prefill = null, // { quotation_to, party_code, party_name, opportunity_no, contact_name, contact_email, contact_mobile, items }
  onSaved,
  onCancel,
}) {
  const { itemOptions } = useInventoryItems('selling');
  const { customerOptions } = useCustomers();
  const { ownerOptions } = useCrmLookups();
  const [leads, setLeads] = useState([]);

  const [form, setForm] = useState({
    quotation_to: prefill?.quotation_to || 'Customer',
    party_code: prefill?.party_code || '',
    party_name: prefill?.party_name || '',
    opportunity_no: prefill?.opportunity_no || '',
    contact_name: prefill?.contact_name || '',
    contact_email: prefill?.contact_email || '',
    contact_mobile: prefill?.contact_mobile || '',
    billing_address: '',
    shipping_address: '',
    transaction_date: crmTodayIso(),
    valid_till: '',
    currency: 'INR',
    price_list: 'Standard Selling',
    payment_terms: 'Net 30',
    owner: '',
    additional_discount_pct: '0',
    terms: '',
    remarks: '',
    cancel_reason: '',
  });
  const [items, setItems] = useState(
    prefill?.items?.length
      ? prefill.items.map((it) => ({
          item_code: it.item_code || '',
          description: it.description || it.item_name || '',
          qty: String(it.qty || '1'),
          uom: it.uom || 'Nos',
          rate: String(it.rate || '0'),
          discount_pct: '0',
          tax_rate: '18',
        }))
      : [blankLine()]
  );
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
    fetchQuotationDetail(editDocNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const d = res.data;
        setForm({
          quotation_to: d.quotation_to || 'Customer',
          party_code: d.party_code || '',
          party_name: d.party_name || '',
          opportunity_no: d.opportunity_no || '',
          contact_name: d.contact_name || '',
          contact_email: d.contact_email || '',
          contact_mobile: d.contact_mobile || '',
          billing_address: d.billing_address || '',
          shipping_address: d.shipping_address || '',
          transaction_date: d.transaction_date || crmTodayIso(),
          valid_till: d.valid_till || '',
          currency: d.currency || 'INR',
          price_list: d.price_list || 'Standard Selling',
          payment_terms: d.payment_terms || 'Net 30',
          owner: d.owner || '',
          additional_discount_pct: String(d.additional_discount_pct || '0'),
          terms: d.terms || '',
          remarks: d.remarks || '',
          cancel_reason: '',
        });
        const loaded = (d.items || []).map((it) => ({
          item_code: it.item_code || '',
          description: it.description || '',
          qty: String(it.qty || '1'),
          uom: it.uom || 'Nos',
          rate: String(it.rate || '0'),
          discount_pct: String(it.discount_pct || '0'),
          tax_rate: String(it.tax_rate || '18'),
        }));
        setItems(loaded.length ? loaded : [blankLine()]);
      } else {
        setError(res.error || 'Failed to load quotation.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [editDocNo]);

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const leadOptions = leads.map((l) => ({
    value: l.doc_no,
    label: `${l.doc_no} · ${l.company_name || l.lead_name}`,
    raw: l,
  }));
  const partyOptions = form.quotation_to === 'Lead' ? leadOptions : customerOptions;

  let netSub = 0;
  let taxTot = 0;
  for (const r of items) {
    if (!r.item_code) continue;
    const ln = (Number(r.qty) || 0) * (Number(r.rate) || 0) * (1 - (Number(r.discount_pct) || 0) / 100);
    const lt = ln * ((Number(r.tax_rate) || 0) / 100);
    netSub += ln;
    taxTot += lt;
  }
  const discAmt = (netSub + taxTot) * ((Number(form.additional_discount_pct) || 0) / 100);
  const grandTotal = Math.round(Math.max(0, netSub + taxTot - discAmt));

  const handleSelectItem = (idx, code) => {
    const found = itemOptions.find((x) => x.value === code);
    setItems((prev) =>
      prev.map((row, i) =>
        i !== idx
          ? row
          : {
              ...row,
              item_code: code || '',
              description: found?.description || '',
              uom: found?.uom || 'Nos',
              rate: found ? String(found.rate) : '0',
              tax_rate: found ? String(found.taxRate ?? 18) : '18',
            }
      )
    );
  };

  const handleSave = async (status) => {
    setError('');
    setSaving(true);
    const payload = {
      ...form,
      status,
      items: items.filter((it) => it.item_code),
    };
    let res;
    if (isAmend && editDocNo) res = await amendQuotation(editDocNo, payload);
    else if (editDocNo) res = await updateQuotation(editDocNo, payload);
    else res = await createQuotation(payload);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved?.(res.data);
  };

  if (loading) return <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Loading quotation...</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <FormHeader
        title={isAmend ? `Revise Quotation ${editDocNo}` : editDocNo ? `Edit Quotation ${editDocNo}` : 'New Quotation'}
        subtitle="Send formal price quotes to Leads or Customers and convert accepted quotes straight to Sales Orders."
        onBack={onCancel}
      />

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <FormSection title="Party & Validity">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
          <LabelDropdown
            label="Quotation To"
            options={[{ value: 'Customer', label: 'Customer' }, { value: 'Lead', label: 'Lead' }]}
            value={form.quotation_to}
            onChange={(v) => setForm((p) => ({ ...p, quotation_to: v || 'Customer', party_code: '', party_name: '' }))}
          />
          <LabelDropdown
            label={form.quotation_to === 'Lead' ? 'Lead' : 'Customer'}
            required
            options={partyOptions}
            value={form.party_code}
            onChange={(val) => {
              if (form.quotation_to === 'Lead') {
                const l = leadOptions.find((x) => x.value === val)?.raw;
                setForm((p) => ({ ...p, party_code: val || '', party_name: l ? l.company_name || l.lead_name : '', contact_name: l?.lead_name || '', contact_email: l?.email || '', contact_mobile: l?.mobile || '' }));
              } else {
                const c = customerOptions.find((x) => x.value === val);
                setForm((p) => ({ ...p, party_code: val || '', party_name: c?.customerName || c?.label || val || '' }));
              }
            }}
          />
          <LabelTextBox label="Date" required type="date" value={form.transaction_date} onChange={(e) => set('transaction_date', e.target.value)} />
          <LabelTextBox label="Valid Till" type="date" value={form.valid_till} onChange={(e) => set('valid_till', e.target.value)} />
          <LabelDropdown label="Currency" options={CURRENCIES.map((c) => ({ value: c, label: c }))} value={form.currency} onChange={(v) => set('currency', v || 'INR')} />
          <LabelDropdown label="Price List" options={PRICE_LISTS.map((p) => ({ value: p, label: p }))} value={form.price_list} onChange={(v) => set('price_list', v || 'Standard Selling')} />
          <LabelDropdown label="Payment Terms" options={PAYMENT_TERMS.map((p) => ({ value: p, label: p }))} value={form.payment_terms} onChange={(v) => set('payment_terms', v || 'Net 30')} />
          <LabelDropdown label="Owner" options={ownerOptions} value={form.owner} onChange={(v) => set('owner', v || '')} />
          <LabelTextBox label="Additional Discount %" type="number" step="0.01" value={form.additional_discount_pct} onChange={(e) => set('additional_discount_pct', e.target.value)} />
          {isAmend && <LabelTextBox label="Revision Reason" value={form.cancel_reason} onChange={(e) => set('cancel_reason', e.target.value)} />}
        </div>
      </FormSection>

      <FormSection title="Quoted Items">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '820px' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', fontSize: '0.78rem', color: '#475569' }}>
                <th style={{ padding: '8px', width: '220px' }}>Item</th>
                <th style={{ padding: '8px' }}>Description</th>
                <th style={{ padding: '8px', width: '80px' }}>Qty</th>
                <th style={{ padding: '8px', width: '100px' }}>Rate</th>
                <th style={{ padding: '8px', width: '75px' }}>Disc %</th>
                <th style={{ padding: '8px', width: '75px' }}>Tax %</th>
                <th style={{ padding: '8px', width: '115px', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '8px', width: '36px' }} />
              </tr>
            </thead>
            <tbody>
              {items.map((r, idx) => {
                const ln = (Number(r.qty) || 0) * (Number(r.rate) || 0) * (1 - (Number(r.discount_pct) || 0) / 100);
                const tot = ln + ln * ((Number(r.tax_rate) || 0) / 100);
                return (
                  <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '6px' }}><SearchableDropdown size="sm" options={itemOptions} value={r.item_code} onChange={(v) => handleSelectItem(idx, v)} placeholder="Select item..." /></td>
                    <td style={{ padding: '6px' }}><TextBox size="sm" value={r.description} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))} /></td>
                    <td style={{ padding: '6px' }}><TextBox size="sm" type="number" step="0.01" value={r.qty} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))} /></td>
                    <td style={{ padding: '6px' }}><TextBox size="sm" type="number" step="0.01" value={r.rate} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, rate: e.target.value } : x)))} /></td>
                    <td style={{ padding: '6px' }}><TextBox size="sm" type="number" step="0.01" value={r.discount_pct} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, discount_pct: e.target.value } : x)))} /></td>
                    <td style={{ padding: '6px' }}><TextBox size="sm" type="number" step="0.01" value={r.tax_rate} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, tax_rate: e.target.value } : x)))} /></td>
                    <td style={{ padding: '6px', textAlign: 'right', fontWeight: 600 }}>{formatMoney(tot, form.currency)}</td>
                    <td style={{ padding: '6px', textAlign: 'center' }}>
                      <button type="button" onClick={() => setItems((p) => (p.length > 1 ? p.filter((_, i) => i !== idx) : p))} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '12px' }}>
          <ActionButton type="button" size="sm" variant="secondary" onClick={() => setItems((p) => [...p, blankLine()])}><Plus size={14} /> Add Item</ActionButton>
          <div style={{ display: 'flex', gap: '18px', fontSize: '0.88rem', flexWrap: 'wrap' }}>
            <span>Subtotal: <strong>{formatMoney(netSub, form.currency)}</strong></span>
            <span>Tax: <strong>{formatMoney(taxTot, form.currency)}</strong></span>
            <span>Grand Total: <strong style={{ color: '#4338ca' }}>{formatMoney(grandTotal, form.currency)}</strong></span>
          </div>
        </div>
      </FormSection>

      <FormSection title="Terms & Remarks">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          <LabelTextArea label="Terms & Conditions" rows={2} value={form.terms} onChange={(e) => set('terms', e.target.value)} />
          <LabelTextArea label="Remarks" rows={2} value={form.remarks} onChange={(e) => set('remarks', e.target.value)} />
        </div>
      </FormSection>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
        <ActionButton type="button" variant="secondary" onClick={onCancel}>Cancel</ActionButton>
        <ActionButton type="button" variant="secondary" disabled={saving} onClick={() => handleSave('Draft')}>Save Draft</ActionButton>
        <ActionButton type="button" variant="primary" disabled={saving} onClick={() => handleSave('Sent')}>
          {saving ? 'Saving...' : isAmend ? 'Cancel & Save Revision' : 'Save & Mark Sent'}
        </ActionButton>
      </div>
    </div>
  );
}
