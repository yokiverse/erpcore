import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Trash2 } from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import {
  completeCrmActivity,
  deleteCrmActivity,
  fetchCrmActivities,
} from '../../components/customer.js';
import { CRM_STATUS_STYLES } from '../customerConstants.js';

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

export default function TabCrmActivities({ onCreateActivity, refreshKey }) {
  const [filter, setFilter] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (f = filter) => {
    setLoading(true);
    const res = await fetchCrmActivities(f ? { filter: f } : {});
    if (res.ok) setRows(res.data?.results || []);
    else setError(res.error);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    let active = true;
    fetchCrmActivities(filter ? { filter } : {}).then((res) => {
      if (!active) return;
      if (res.ok) setRows(res.data?.results || []);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [filter, refreshKey]);

  const handleDone = async (id) => {
    const res = await completeCrmActivity(id);
    if (res.ok) load();
    else setError(res.error);
  };

  const handleDelete = async (id) => {
    const res = await deleteCrmActivity(id);
    if (res.ok) load();
    else setError(res.error);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Activities & Follow-ups</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>Calls, meetings, emails, tasks, and notes across your entire CRM pipeline.</p>
        </div>
        <TransactionFormButton onClick={onCreateActivity}>Log Activity</TransactionFormButton>
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.label}
              type="button"
              onClick={() => setFilter(f.id)}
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
              {f.label}
            </button>
          );
        })}
      </div>

      {error && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>{error}</div>}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '720px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '10px 12px' }}>Type</th>
              <th style={{ padding: '10px 12px' }}>Subject</th>
              <th style={{ padding: '10px 12px' }}>Related Record</th>
              <th style={{ padding: '10px 12px' }}>Due Date</th>
              <th style={{ padding: '10px 12px' }}>Owner</th>
              <th style={{ padding: '10px 12px' }}>Status</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading activities...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>No activities found.</td></tr>
            ) : (
              rows.map((a) => {
                const badge = CRM_STATUS_STYLES[a.status] || CRM_STATUS_STYLES.Open;
                return (
                  <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', fontWeight: 600 }}>{a.activity_type}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div style={{ fontWeight: 500 }}>{a.subject}</div>
                      {a.description && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{a.description}</div>}
                    </td>
                    <td style={{ padding: '9px 12px', color: '#4338ca' }}>{a.reference_type}: {a.reference_no}</td>
                    <td style={{ padding: '9px 12px' }}>{a.due_date || '—'} {a.due_time || ''}</td>
                    <td style={{ padding: '9px 12px', color: '#64748b' }}>{a.owner || '—'}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>{a.status}</span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '5px' }}>
                        {a.status === 'Open' && (
                          <ActionButton size="sm" variant="secondary" onClick={() => handleDone(a.id)} title="Mark Done"><CheckCircle2 size={13} /></ActionButton>
                        )}
                        <ActionButton size="sm" variant="secondary" onClick={() => handleDelete(a.id)} title="Delete"><Trash2 size={13} /></ActionButton>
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
