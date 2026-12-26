import { useEffect, useState } from 'react';
import { CheckCircle2, Pencil, RotateCcw } from 'lucide-react';
import {
  ActionButton,
  Modal,
  ReadOnlyCell,
  RevisionHistoryBar,
} from '../../components/commonItems.tsx';
import {
  fetchBankTransactionDetail,
  toggleReconcileBankTransaction,
} from '../../components/accounts.js';
import { STATUS_COLORS, fmtMoney } from '../accountsConstants.js';
import { usePermissions } from '../../components/permissions.js';

export default function ViewBankTransaction({ docNo, onClose, onEdit, onAmend, onChanged }) {
  const { canEdit } = usePermissions();
  const canEditDoc = canEdit('accounts.banking');
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    let active = true;
    fetchBankTransactionDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) setDoc(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [docNo]);

  const handleToggleReconcile = async () => {
    setWorking(true);
    const res = await toggleReconcileBankTransaction(doc.doc_no);
    setWorking(false);
    if (res.ok) {
      setDoc((prev) => ({
        ...prev,
        is_reconciled: res.data.is_reconciled ? 1 : 0,
        reconciled_date: res.data.reconciled_date,
      }));
      onChanged?.();
    } else {
      setError(res.error);
    }
  };

  const badge = STATUS_COLORS[doc?.status] || STATUS_COLORS.Draft;
  const isManual = !doc?.source_voucher_no;

  return (
    <Modal open onClose={onClose} title={doc?.doc_no || docNo} size="md">
      {loading && <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading...</div>}
      {error && <div style={{ padding: '12px', color: '#b91c1c' }}>{error}</div>}
      {doc && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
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
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  background: doc.txn_type === 'Bank Deposit' ? '#ecfdf5' : '#fef2f2',
                  color: doc.txn_type === 'Bank Deposit' ? '#047857' : '#b91c1c',
                }}
              >
                {doc.txn_type}
              </span>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {canEditDoc && doc.status === 'Submitted' && (
                <ActionButton size="sm" variant="secondary" disabled={working} onClick={handleToggleReconcile}>
                  <CheckCircle2 size={14} /> {doc.is_reconciled ? 'Unreconcile' : 'Mark Reconciled'}
                </ActionButton>
              )}
              {isManual && onEdit && doc.status === 'Draft' && (
                <ActionButton size="sm" variant="primary" onClick={() => onEdit(doc.doc_no)}>
                  <Pencil size={14} /> Edit
                </ActionButton>
              )}
              {isManual && onAmend && doc.status === 'Submitted' && (
                <ActionButton size="sm" variant="secondary" onClick={() => onAmend(doc.doc_no)}>
                  <RotateCcw size={14} /> Edit / Revise
                </ActionButton>
              )}
            </div>
          </div>

          {doc.revision_chain?.length > 1 && (
            <RevisionHistoryBar chain={doc.revision_chain} currentDocNo={doc.doc_no} />
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <ReadOnlyCell label="Purpose" value={doc.sub_type} />
            <ReadOnlyCell label="Amount" value={fmtMoney(doc.amount, doc.currency)} />
            <ReadOnlyCell label="Posting Date" value={doc.posting_date} />
            <ReadOnlyCell label="Bank / Cash Account" value={`${doc.bank_account_code} (${doc.gl_account_code})`} />
            <ReadOnlyCell label="Counter Account" value={doc.counter_account_code || doc.counter_bank_code || '—'} />
            <ReadOnlyCell label="Payment Mode" value={doc.payment_mode} />
            <ReadOnlyCell label="Reference No." value={doc.reference_no || '—'} />
            <ReadOnlyCell
              label="Reconciled"
              value={doc.is_reconciled ? `Yes (${doc.reconciled_date || ''})` : 'Pending'}
            />
            {doc.source_voucher_no && (
              <ReadOnlyCell label="Linked Voucher" value={`${doc.source_voucher_type}: ${doc.source_voucher_no}`} />
            )}
            {doc.party_name && (
              <ReadOnlyCell label="Party" value={`${doc.party_type ? `${doc.party_type} · ` : ''}${doc.party_name}`} />
            )}
          </div>

          {doc.remarks && <ReadOnlyCell label="Remarks" value={doc.remarks} />}
        </div>
      )}
    </Modal>
  );
}
