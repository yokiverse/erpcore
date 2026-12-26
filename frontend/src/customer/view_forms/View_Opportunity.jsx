import { useEffect, useState } from 'react';
import { Pencil, FileText, UserCheck, PhoneCall, XCircle } from 'lucide-react';
import { ActionButton, FormSection, Modal, ReadOnlyCell } from '../../components/commonItems.tsx';
import {
  convertOpportunityToCustomer,
  fetchOpportunityDetail,
  markOpportunityLost,
} from '../../components/customer.js';
import { CRM_STATUS_STYLES, formatMoney } from '../customerConstants.js';
import { usePermissions } from '../../components/permissions.js';

export default function ViewOpportunity({ docNo, onClose, onEdit, onMakeQuotation, onLogActivity, onChanged }) {
  const { canCreate, canEdit } = usePermissions();
  const canEditDoc = canEdit('crm.opportunities');
  const canCreateCust = canCreate('crm.customers');
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchOpportunityDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) setDoc(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  const handleConvertCustomer = async () => {
    const res = await convertOpportunityToCustomer(docNo);
    if (res.ok) {
      setMsg(`Linked Customer: ${res.data.customer_code}`);
      setDoc((p) => ({ ...p, converted_customer_code: res.data.customer_code }));
      onChanged?.();
    } else setError(res.error);
  };

  const handleLost = async () => {
    const res = await markOpportunityLost(docNo, 'Price Too High');
    if (res.ok) {
      setDoc((p) => ({ ...p, status: 'Lost', sales_stage: 'Closed Lost', probability: '0.00' }));
      onChanged?.();
    } else setError(res.error);
  };

  const badge = CRM_STATUS_STYLES[doc?.status] || CRM_STATUS_STYLES.Open;

  return (
    <Modal open onClose={onClose} title={doc ? `${doc.doc_no} · ${doc.title}` : docNo} subtitle="Opportunity" size="lg">
      {loading && <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading opportunity...</div>}
      {error && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', marginBottom: '12px' }}>{error}</div>}
      {msg && <div style={{ padding: '10px', borderRadius: 6, background: '#ecfdf5', color: '#047857', marginBottom: '12px' }}>{msg}</div>}
      {doc && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ padding: '4px 10px', borderRadius: 6, fontSize: '0.78rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>
              {doc.status} · {doc.sales_stage} ({Number(doc.probability)}%)
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {onLogActivity && (
                <ActionButton size="sm" variant="secondary" onClick={() => onLogActivity('Opportunity', doc.doc_no, doc.title)}>
                  <PhoneCall size={13} /> Log Activity
                </ActionButton>
              )}
              {onEdit && (
                <ActionButton size="sm" variant="secondary" onClick={() => onEdit(doc.doc_no)}>
                  <Pencil size={13} /> Edit
                </ActionButton>
              )}
              {canCreateCust && doc.opportunity_from === 'Lead' && !doc.converted_customer_code && (
                <ActionButton size="sm" variant="secondary" onClick={handleConvertCustomer}>
                  <UserCheck size={13} /> Convert to Customer
                </ActionButton>
              )}
              {onMakeQuotation && (
                <ActionButton size="sm" variant="primary" onClick={() => onMakeQuotation(doc)}>
                  <FileText size={13} /> Make Quotation
                </ActionButton>
              )}
              {canEditDoc && doc.status !== 'Lost' && doc.status !== 'Converted' && (
                <ActionButton size="sm" variant="secondary" onClick={handleLost}>
                  <XCircle size={13} /> Mark Lost
                </ActionButton>
              )}
            </div>
          </div>

          <FormSection title="Deal Summary" columns={3}>
            <ReadOnlyCell label="Party" value={`${doc.opportunity_from}: ${doc.party_name}`} />
            <ReadOnlyCell label="Estimated Value" value={formatMoney(doc.estimated_amount, doc.currency)} />
            <ReadOnlyCell label="Expected Closing" value={doc.expected_closing || '—'} />
            <ReadOnlyCell label="Type" value={doc.opportunity_type} />
            <ReadOnlyCell label="Source" value={doc.source || '—'} />
            <ReadOnlyCell label="Owner" value={doc.owner || '—'} />
            {doc.converted_sales_order_no && <ReadOnlyCell label="Sales Order" value={doc.converted_sales_order_no} />}
          </FormSection>

          {(doc.items || []).length > 0 && (
            <FormSection title="Interested Items">
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                      <th style={{ padding: '8px' }}>Item</th>
                      <th style={{ padding: '8px', textAlign: 'right' }}>Qty</th>
                      <th style={{ padding: '8px', textAlign: 'right' }}>Rate</th>
                      <th style={{ padding: '8px', textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.items.map((it) => (
                      <tr key={it.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px' }}><strong>{it.item_code}</strong> · {it.item_name}</td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>{it.qty} {it.uom}</td>
                        <td style={{ padding: '8px', textAlign: 'right' }}>{formatMoney(it.rate, doc.currency)}</td>
                        <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>{formatMoney(it.amount, doc.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </FormSection>
          )}
        </div>
      )}
    </Modal>
  );
}
