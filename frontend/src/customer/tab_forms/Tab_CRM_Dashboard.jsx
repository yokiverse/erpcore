import { useEffect, useState } from 'react';
import { Plus, CheckCircle2, AlertCircle } from 'lucide-react';
import { ActionButton } from '../../components/commonItems.tsx';
import { completeCrmActivity, fetchCrmDashboard } from '../../components/customer.js';
import { formatMoney } from '../customerConstants.js';

export default function TabCrmDashboard({
  onNewLead,
  onNewOpportunity,
  onNewQuotation,
  onGoTab,
  refreshKey,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchCrmDashboard().then((res) => {
      if (!active) return;
      if (res.ok) setData(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [refreshKey]);

  const handleComplete = async (id) => {
    const res = await completeCrmActivity(id);
    if (res.ok) {
      setData((prev) =>
        prev
          ? { ...prev, upcoming_activities: (prev.upcoming_activities || []).filter((a) => a.id !== id) }
          : prev
      );
    }
  };

  if (loading) return <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Loading CRM pipeline...</div>;
  if (error) return <div style={{ padding: '12px', color: '#b91c1c' }}>{error}</div>;

  const funnel = data?.funnel || [];
  const maxStageVal = Math.max(1, ...funnel.map((s) => Number(s.stage_value) || 0));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Sales Pipeline Overview</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            Real-time snapshot of leads, active deals, weighted forecast, and upcoming follow-ups.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <ActionButton size="sm" variant="primary" onClick={onNewLead}><Plus size={14} /> New Lead</ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={onNewOpportunity}><Plus size={14} /> New Deal</ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={onNewQuotation}><Plus size={14} /> New Quote</ActionButton>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
        {[
          { label: 'Open Leads', value: data?.open_leads ?? 0, sub: `${data?.conversion_rate ?? 0}% converted`, tab: 'leads', color: '#4338ca' },
          { label: 'Active Opportunities', value: data?.active_opportunities ?? 0, sub: 'In pipeline', tab: 'opportunities', color: '#0369a1' },
          { label: 'Pipeline Value', value: formatMoney(data?.pipeline_value || 0), sub: 'Total open deals', tab: 'opportunities', color: '#0f172a' },
          { label: 'Weighted Forecast', value: formatMoney(data?.weighted_value || 0), sub: 'Probability weighted', tab: 'opportunities', color: '#047857' },
          { label: 'Open Quotations', value: data?.open_quotations ?? 0, sub: 'Sent & accepted', tab: 'quotations', color: '#6d28d9' },
          { label: 'Overdue Follow-ups', value: data?.overdue_activities ?? 0, sub: `${data?.total_customers ?? 0} customers`, tab: 'activities', color: (data?.overdue_activities || 0) > 0 ? '#b91c1c' : '#475569' },
        ].map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onGoTab?.(k.tab)}
            style={{
              textAlign: 'left',
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              padding: '14px 16px',
              cursor: 'pointer',
            }}
          >
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 500 }}>{k.label}</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: k.color, marginTop: '4px' }}>{k.value}</div>
            <div style={{ fontSize: '0.73rem', color: '#94a3b8', marginTop: '2px' }}>{k.sub}</div>
          </button>
        ))}
      </div>

      {/* Funnel + Follow-ups */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px' }}>
          <h4 style={{ margin: '0 0 14px', fontSize: '0.92rem' }}>Pipeline by Sales Stage</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {funnel.map((s) => {
              const val = Number(s.stage_value) || 0;
              const pct = Math.min(100, Math.round((val / maxStageVal) * 100));
              return (
                <div key={s.stage_name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '4px' }}>
                    <span><strong>{s.stage_name}</strong> ({s.deal_count})</span>
                    <strong>{formatMoney(val)}</strong>
                  </div>
                  <div style={{ height: 8, background: '#f1f5f9', borderRadius: 999, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: '#4f46e5', borderRadius: 999 }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h4 style={{ margin: 0, fontSize: '0.92rem' }}>Open Follow-ups</h4>
            <button type="button" onClick={() => onGoTab?.('activities')} style={{ background: 'none', border: 'none', color: '#4f46e5', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
              View All
            </button>
          </div>
          {(data?.upcoming_activities || []).length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#64748b', fontSize: '0.84rem' }}>
              All caught up! No pending follow-ups.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {data.upcoming_activities.map((a) => (
                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 10px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: '0.82rem' }}>
                  <div>
                    <div style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      {a.priority === 'High' && <AlertCircle size={13} color="#b91c1c" />}
                      {a.activity_type}: {a.subject}
                    </div>
                    <div style={{ color: '#64748b', fontSize: '0.75rem' }}>
                      {a.reference_type} · {a.reference_no} {a.due_date ? `· Due ${a.due_date}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleComplete(a.id)}
                    title="Mark Completed"
                    style={{ background: 'none', border: 'none', color: '#047857', cursor: 'pointer' }}
                  >
                    <CheckCircle2 size={18} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
