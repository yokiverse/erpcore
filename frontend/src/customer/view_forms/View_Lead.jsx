import { useEffect, useState } from 'react';
import { Pencil, UserCheck, TrendingUp, FileText, PhoneCall, XCircle } from 'lucide-react';
import { ActionButton, FormSection, Modal, ReadOnlyCell } from '../../components/commonItems.tsx';
import {
  convertLeadToCustomer,
  fetchLeadDetail,
  markLeadLost,
} from '../../components/customer.js';
import { CRM_STATUS_STYLES, formatMoney } from '../customerConstants.js';
import { usePermissions } from '../../components/permissions.js';

export default function ViewLead({ docNo, onClose, onEdit, onMakeOpportunity, onMakeQuotation, onLogActivity, onChanged }) {
  const { canCreate, canEdit } = usePermissions();
  const canEditDoc = canEdit('crm.leads');
  const canCreateCust = canCreate('crm.customers');
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let active = true;
    fetchLeadDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) setDoc(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  const handleConvertCustomer = async () => {
    setError('');
    const res = await convertLeadToCustomer(docNo);
    if (res.ok) {
      setMsg(`Converted to Customer ${res.data.customer_code}`);
      setDoc((p) => ({ ...p, status: 'Converted', converted_customer_code: res.data.customer_code }));
      onChanged?.();
    } else {
      setError(res.error);
    }
  };

  const handleMarkLost = async () => {
    const res = await markLeadLost(docNo, 'Unresponsive');
    if (res.ok) {
      setDoc((p) => ({ ...p, status: 'Lost', lost_reason: 'Unresponsive' }));
      onChanged?.();
    } else {
      setError(res.error);
    }
  };

  const badge = CRM_STATUS_STYLES[doc?.status] || CRM_STATUS_STYLES.Lead;

  return (
    <Modal open onClose={onClose} title={doc ? `${doc.doc_no} · ${doc.lead_name}` : docNo} subtitle="Lead" size="lg">
      {loading && <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading lead...</div>}
      {error && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', marginBottom: '12px' }}>{error}</div>}
      {msg && <div style={{ padding: '10px', borderRadius: 6, background: '#ecfdf5', color: '#047857', marginBottom: '12px' }}>{msg}</div>}
      {doc && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ padding: '4px 10px', borderRadius: 6, fontSize: '0.78rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>
              {doc.status}
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {onLogActivity && (
                <ActionButton size="sm" variant="secondary" onClick={() => onLogActivity('Lead', doc.doc_no, doc.company_name || doc.lead_name)}>
                  <PhoneCall size={13} /> Log Activity
                </ActionButton>
              )}
              {onEdit && (
                <ActionButton size="sm" variant="secondary" onClick={() => onEdit(doc.doc_no)}>
                  <Pencil size={13} /> Edit
                </ActionButton>
              )}
              {doc.status !== 'Converted' && (
                <>
                  {onMakeOpportunity && (
                    <ActionButton size="sm" variant="secondary" onClick={() => onMakeOpportunity(doc)}>
                      <TrendingUp size={13} /> Create Opportunity
                    </ActionButton>
                  )}
                  {onMakeQuotation && (
                    <ActionButton size="sm" variant="secondary" onClick={() => onMakeQuotation(doc)}>
                      <FileText size={13} /> Make Quotation
                    </ActionButton>
                  )}
                  {canCreateCust && (
                    <ActionButton size="sm" variant="primary" onClick={handleConvertCustomer}>
                      <UserCheck size={13} /> Convert to Customer
                    </ActionButton>
                  )}
                </>
              )}
              {canEditDoc && doc.status !== 'Lost' && doc.status !== 'Converted' && (
                <ActionButton size="sm" variant="secondary" onClick={handleMarkLost}>
                  <XCircle size={13} /> Mark Lost
                </ActionButton>
              )}
            </div>
          </div>

          <FormSection title="Contact & Qualification" columns={3}>
            <ReadOnlyCell label="Lead Name" value={doc.lead_name} />
            <ReadOnlyCell label="Company" value={doc.company_name || '—'} />
            <ReadOnlyCell label="Job Title" value={doc.job_title || '—'} />
            <ReadOnlyCell label="Mobile" value={doc.mobile || '—'} />
            <ReadOnlyCell label="Email" value={doc.email || '—'} />
            <ReadOnlyCell label="Source" value={doc.source || '—'} />
            <ReadOnlyCell label="Qualification" value={doc.qualification_status} />
            <ReadOnlyCell label="Owner" value={doc.lead_owner || '—'} />
            <ReadOnlyCell label="Next Follow-up" value={doc.next_followup_date || '—'} />
            {doc.converted_customer_code && <ReadOnlyCell label="Customer Code" value={doc.converted_customer_code} />}
          </FormSection>

          {(doc.opportunities?.length > 0 || doc.quotations?.length > 0) && (
            <FormSection title="Linked Deals & Quotations">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.84rem' }}>
                {(doc.opportunities || []).map((o) => (
                  <div key={o.doc_no} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 8px', background: '#f8fafc', borderRadius: 6 }}>
                    <span><strong>{o.doc_no}</strong> · {o.title} ({o.sales_stage})</span>
                    <strong>{formatMoney(o.estimated_amount)}</strong>
                  </div>
                ))}
                {(doc.quotations || []).map((q) => (
                  <div key={q.doc_no} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 8px', background: '#f8fafc', borderRadius: 6 }}>
                    <span><strong>{q.doc_no}</strong> · Quotation ({q.status})</span>
                    <strong>{formatMoney(q.grand_total)}</strong>
                  </div>
                ))}
              </div>
            </FormSection>
          )}

          <FormSection title={`Activities (${(doc.activities || []).length})`}>
            {(doc.activities || []).length === 0 ? (
              <div style={{ color: '#64748b', fontSize: '0.84rem' }}>No activities logged yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {doc.activities.map((a) => (
                  <div key={a.id} style={{ padding: '8px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.83rem', display: 'flex', justifyContent: 'space-between' }}>
                    <div>
                      <strong>{a.activity_type}: {a.subject}</strong>
                      <div style={{ color: '#64748b', fontSize: '0.76rem' }}>{a.due_date || ''} {a.owner ? `· ${a.owner}` : ''}</div>
                    </div>
                    <span style={{ fontWeight: 600, color: a.status === 'Completed' ? '#047857' : '#b45309' }}>{a.status}</span>
                  </div>
                ))}
              </div>
            )}
          </FormSection>
        </div>
      )}
    </Modal>
  );
}
