import { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, TrendingUp, UserCheck } from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import { convertLeadToCustomer, fetchLeads } from '../../components/customer.js';
import { CRM_STATUS_STYLES, LEAD_STATUSES } from '../customerConstants.js';

export default function TabLead({ onCreate, onView, onEdit, onMakeOpportunity, refreshKey }) {
  const [statusFilter, setStatusFilter] = useState('All');
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (st = statusFilter) => {
    setLoading(true);
    const res = await fetchLeads(st);
    if (res.ok) setLeads(res.data?.results || []);
    else setError(res.error);
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    let active = true;
    fetchLeads(statusFilter).then((res) => {
      if (!active) return;
      if (res.ok) setLeads(res.data?.results || []);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [statusFilter, refreshKey]);

  const handleQuickConvert = async (docNo) => {
    const res = await convertLeadToCustomer(docNo);
    if (res.ok) load();
    else setError(res.error);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Leads</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>Capture, qualify, and convert prospects into Opportunities or Customers.</p>
        </div>
        <TransactionFormButton onClick={onCreate}>Create Lead</TransactionFormButton>
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {LEAD_STATUSES.map((st) => {
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              style={{
                padding: '5px 12px',
                borderRadius: 999,
                border: `1px solid ${active ? '#4f46e5' : '#e2e8f0'}`,
                background: active ? '#eef2ff' : '#ffffff',
                color: active ? '#4338ca' : '#475569',
                fontSize: '0.79rem',
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {st}
            </button>
          );
        })}
      </div>

      {error && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>{error}</div>}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '820px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '10px 12px' }}>Lead ID</th>
              <th style={{ padding: '10px 12px' }}>Lead / Company</th>
              <th style={{ padding: '10px 12px' }}>Contact</th>
              <th style={{ padding: '10px 12px' }}>Source</th>
              <th style={{ padding: '10px 12px' }}>Owner</th>
              <th style={{ padding: '10px 12px' }}>Follow-up</th>
              <th style={{ padding: '10px 12px' }}>Status</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading leads...</td></tr>
            ) : leads.length === 0 ? (
              <tr><td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>No leads found.</td></tr>
            ) : (
              leads.map((l) => {
                const badge = CRM_STATUS_STYLES[l.status] || CRM_STATUS_STYLES.Lead;
                return (
                  <tr key={l.doc_no} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', fontWeight: 600, color: '#4338ca', cursor: 'pointer' }} onClick={() => onView?.(l.doc_no)}>{l.doc_no}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: 600 }}>{l.lead_name}</div>
                      {l.company_name && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{l.company_name}</div>}
                    </td>
                    <td style={{ padding: '9px 12px', color: '#475569' }}>{l.mobile || l.email || '—'}</td>
                    <td style={{ padding: '9px 12px', color: '#64748b' }}>{l.source || '—'}</td>
                    <td style={{ padding: '9px 12px', color: '#64748b' }}>{l.lead_owner || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>{l.next_followup_date || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>{l.status}</span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '5px' }}>
                        <ActionButton size="sm" variant="secondary" onClick={() => onView?.(l.doc_no)} title="View"><Eye size={13} /></ActionButton>
                        <ActionButton size="sm" variant="secondary" onClick={() => onEdit?.(l.doc_no)} title="Edit"><Pencil size={13} /></ActionButton>
                        {l.status !== 'Converted' && (
                          <>
                            <ActionButton size="sm" variant="secondary" onClick={() => onMakeOpportunity?.(l)} title="Create Opportunity"><TrendingUp size={13} /></ActionButton>
                            <ActionButton size="sm" variant="secondary" onClick={() => handleQuickConvert(l.doc_no)} title="Convert to Customer"><UserCheck size={13} /></ActionButton>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
