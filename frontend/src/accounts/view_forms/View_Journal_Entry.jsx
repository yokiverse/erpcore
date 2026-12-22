import { useEffect, useState } from 'react';
import { Pencil, RotateCcw } from 'lucide-react';
import {
  ActionButton,
  Modal,
  ReadOnlyCell,
  RevisionHistoryBar,
} from '../../components/commonItems.tsx';
import { fetchJournalEntryDetail } from '../../components/accounts.js';
import { STATUS_COLORS, fmtMoney } from '../accountsConstants.js';

export default function ViewJournalEntry({ docNo, onClose, onEdit, onAmend }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchJournalEntryDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) setDoc(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [docNo]);

  const badge = STATUS_COLORS[doc?.status] || STATUS_COLORS.Draft;

  return (
    <Modal open onClose={onClose} title={doc?.doc_no || docNo} size="lg">
      {loading && <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading...</div>}
      {error && <div style={{ padding: '12px', color: '#b91c1c' }}>{error}</div>}
      {doc && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                fontSize: '0.78rem',
                fontWeight: 600,
                background: badge.bg,
                color: badge.fg,
                border: `1px solid ${badge.border}`,
              }}
            >
              {doc.status}
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              {doc.status === 'Draft' && (
                <ActionButton size="sm" variant="primary" onClick={() => onEdit?.(doc.doc_no)}>
                  <Pencil size={14} /> Edit
                </ActionButton>
              )}
              {doc.status === 'Submitted' && (
                <ActionButton size="sm" variant="secondary" onClick={() => onAmend?.(doc.doc_no)}>
                  <RotateCcw size={14} /> Edit / Revise
                </ActionButton>
              )}
            </div>
          </div>

          {doc.revision_chain?.length > 1 && (
            <RevisionHistoryBar chain={doc.revision_chain} currentDocNo={doc.doc_no} />
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <ReadOnlyCell label="Entry Type" value={doc.entry_type} />
            <ReadOnlyCell label="Posting Date" value={doc.posting_date} />
            <ReadOnlyCell label="Reference No." value={doc.reference_no || '—'} />
            <ReadOnlyCell label="Total Debit" value={fmtMoney(doc.total_debit, doc.currency)} />
            <ReadOnlyCell label="Total Credit" value={fmtMoney(doc.total_credit, doc.currency)} />
          </div>

          <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '9px 10px' }}>#</th>
                  <th style={{ padding: '9px 10px' }}>Account</th>
                  <th style={{ padding: '9px 10px' }}>Party</th>
                  <th style={{ padding: '9px 10px', textAlign: 'right' }}>Debit</th>
                  <th style={{ padding: '9px 10px', textAlign: 'right' }}>Credit</th>
                  <th style={{ padding: '9px 10px' }}>Description</th>
                </tr>
              </thead>
              <tbody>
                {(doc.lines || []).map((ln) => (
                  <tr key={ln.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px 10px', color: '#94a3b8' }}>{ln.idx}</td>
                    <td style={{ padding: '8px 10px', fontWeight: 500 }}>{ln.account_code} - {ln.account_name}</td>
                    <td style={{ padding: '8px 10px', color: '#64748b' }}>
                      {ln.party_code ? `${ln.party_type}: ${ln.party_code}` : '—'}
                    </td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{Number(ln.debit) > 0 ? fmtMoney(ln.debit, doc.currency) : '—'}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{Number(ln.credit) > 0 ? fmtMoney(ln.credit, doc.currency) : '—'}</td>
                    <td style={{ padding: '8px 10px', color: '#64748b' }}>{ln.description || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {doc.remarks && <ReadOnlyCell label="Remarks" value={doc.remarks} />}
        </div>
      )}
    </Modal>
  );
}
