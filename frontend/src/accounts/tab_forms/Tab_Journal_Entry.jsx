import { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, RotateCcw } from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import { fetchJournalEntries } from '../../components/accounts.js';
import { STATUS_COLORS, fmtMoney } from '../accountsConstants.js';

export default function TabJournalEntry({ onCreate, onView, onEdit, onAmend, refreshKey }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchJournalEntries();
    if (res.ok) setRows(res.data?.results || []);
    else setError(res.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchJournalEntries().then((res) => {
      if (!active) return;
      if (res.ok) setRows(res.data?.results || []);
      else setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Journal Entries</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            Manual debit/credit vouchers, opening balances, adjustments, and contra entries.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <ActionButton variant="secondary" size="sm" onClick={load}>Refresh</ActionButton>
          <TransactionFormButton onClick={onCreate}>Create Journal Entry</TransactionFormButton>
        </div>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', minWidth: '720px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '11px 12px' }}>Voucher No.</th>
              <th style={{ padding: '11px 12px' }}>Type</th>
              <th style={{ padding: '11px 12px' }}>Date</th>
              <th style={{ padding: '11px 12px' }}>Reference</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Total Debit</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Total Credit</th>
              <th style={{ padding: '11px 12px' }}>Status</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>No journal entries yet.</td></tr>
            ) : (
              rows.map((r) => {
                const badge = STATUS_COLORS[r.status] || STATUS_COLORS.Draft;
                return (
                  <tr key={r.doc_no} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 600, color: '#4338ca', cursor: 'pointer' }} onClick={() => onView?.(r.doc_no)}>
                      {r.doc_no}
                    </td>
                    <td style={{ padding: '10px 12px' }}>{r.entry_type}</td>
                    <td style={{ padding: '10px 12px' }}>{r.posting_date}</td>
                    <td style={{ padding: '10px 12px', color: '#64748b' }}>{r.reference_no || '—'}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtMoney(r.total_debit, r.currency)}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtMoney(r.total_credit, r.currency)}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{ padding: '3px 9px', borderRadius: 6, fontSize: '0.76rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>
                        {r.status}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <ActionButton size="sm" variant="secondary" onClick={() => onView?.(r.doc_no)} title="View">
                          <Eye size={13} />
                        </ActionButton>
                        {r.status === 'Draft' && (
                          <ActionButton size="sm" variant="secondary" onClick={() => onEdit?.(r.doc_no)} title="Edit">
                            <Pencil size={13} />
                          </ActionButton>
                        )}
                        {r.status === 'Submitted' && (
                          <ActionButton size="sm" variant="secondary" onClick={() => onAmend?.(r.doc_no)} title="Revise">
                            <RotateCcw size={13} />
                          </ActionButton>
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
