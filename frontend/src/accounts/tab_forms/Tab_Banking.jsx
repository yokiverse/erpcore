import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  Landmark,
} from 'lucide-react';
import { ActionButton, TransactionFormButton } from '../../components/commonItems.tsx';
import { fetchBankAccounts, toggleReconcileBankTransaction } from '../../components/accounts.js';
import { navigate } from '../../route.js';
import { usePermissions } from '../../components/permissions.js';
import { useInfiniteList } from '../../components/useInfiniteList.js';
import { InfiniteScrollFooter } from '../../components/InfiniteScrollFooter.jsx';
import { STATUS_COLORS, fmtMoney } from '../accountsConstants.js';

export default function TabBanking({ onCreateDeposit, onCreateCredit, onView, refreshKey = 0 }) {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('accounts.banking');
  const canEditDoc = canEdit('accounts.banking');
  const canSalesPay = canCreate('sales.payment');
  const canPurchPay = canCreate('purchase.payment');

  const queryClient = useQueryClient();
  const [selectedBank, setSelectedBank] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [actionError, setActionError] = useState('');

  const bankQuery = useQuery({
    queryKey: ['accounts', 'bank-accounts'],
    queryFn: async () => {
      const res = await fetchBankAccounts();
      if (!res.ok) throw new Error(res.error || 'Could not load bank accounts.');
      return res.data?.results || [];
    },
  });

  const txnList = useInfiniteList({
    queryKey: ['accounts', 'bank-transactions'],
    endpoint: '/accounts/bank-transactions/',
    params: { bank_account_code: selectedBank, txn_type: typeFilter },
  });

  const { invalidate: invalidateTxns } = txnList;
  useEffect(() => {
    if (refreshKey > 0) {
      invalidateTxns();
      queryClient.invalidateQueries({ queryKey: ['accounts', 'bank-accounts'] });
    }
  }, [refreshKey, invalidateTxns, queryClient]);

  const handleToggleReconcile = async (docNo) => {
    setActionError('');
    const res = await toggleReconcileBankTransaction(docNo);
    if (res.ok) {
      invalidateTxns();
      queryClient.invalidateQueries({ queryKey: ['accounts', 'bank-accounts'] });
    } else {
      setActionError(res.error);
    }
  };

  const bankAccounts = bankQuery.data || [];
  const errMsg = actionError || txnList.error || bankQuery.error?.message || '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Banking & Cash Ledger</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            Bank Deposits, Bank Credits, transfers, and auto-synced Sales / Purchase / Payroll payments.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {canSalesPay && <ActionButton size="sm" variant="secondary" onClick={() => navigate('/sales')}><ExternalLink size={13} /> Sales Payment</ActionButton>}
          {canPurchPay && <ActionButton size="sm" variant="secondary" onClick={() => navigate('/purchase')}><ExternalLink size={13} /> Purchase Payment</ActionButton>}
          {canCreateDoc && <TransactionFormButton onClick={() => onCreateDeposit?.(selectedBank)}>+ Bank Deposit</TransactionFormButton>}
          {canCreateDoc && <ActionButton variant="primary" size="md" onClick={() => onCreateCredit?.(selectedBank)}><ArrowUpRight size={15} /> Bank Credit</ActionButton>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
        {bankAccounts.map((b) => {
          const isSelected = selectedBank === b.bank_code;
          return (
            <button
              key={b.bank_code}
              type="button"
              onClick={() => setSelectedBank(isSelected ? '' : b.bank_code)}
              style={{
                textAlign: 'left',
                background: isSelected ? '#eef2ff' : '#ffffff',
                border: `1.5px solid ${isSelected ? '#4f46e5' : '#e2e8f0'}`,
                borderRadius: 10, padding: '14px 16px', cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '0.88rem', color: '#0f172a' }}>
                  <Landmark size={15} color="#4f46e5" /> {b.bank_account_name}
                </span>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>{b.gl_account_code}</span>
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginTop: '8px' }}>{fmtMoney(b.book_balance, b.currency)}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
                <span>Reconciled: {fmtMoney(b.reconciled_balance, b.currency)}</span>
                <span>{b.unreconciled_count || 0} pending</span>
              </div>
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        {[
          { val: '', label: 'All Movements' },
          { val: 'Bank Deposit', label: 'Bank Deposits (In)' },
          { val: 'Bank Credit', label: 'Bank Credits (Out)' },
        ].map((f) => {
          const active = typeFilter === f.val;
          return (
            <button
              key={f.label}
              type="button"
              onClick={() => setTypeFilter(f.val)}
              style={{
                padding: '6px 12px', borderRadius: 999,
                border: `1px solid ${active ? '#4f46e5' : '#e2e8f0'}`,
                background: active ? '#eef2ff' : '#ffffff',
                color: active ? '#4338ca' : '#475569',
                fontSize: '0.8rem', fontWeight: active ? 600 : 500, cursor: 'pointer',
              }}
            >
              {f.label}
            </button>
          );
        })}
        <span style={{ marginLeft: 'auto', fontSize: '12px', color: '#64748b' }}>{txnList.total} total</span>
      </div>

      {errMsg && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {errMsg}
        </div>
      )}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '880px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '11px 12px' }}>Date</th>
              <th style={{ padding: '11px 12px' }}>Entry No.</th>
              <th style={{ padding: '11px 12px' }}>Type / Purpose</th>
              <th style={{ padding: '11px 12px' }}>Bank / Cash</th>
              <th style={{ padding: '11px 12px' }}>Party / Reference</th>
              <th style={{ padding: '11px 12px' }}>Source</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Amount</th>
              <th style={{ padding: '11px 12px' }}>Status</th>
              <th style={{ padding: '11px 12px', textAlign: 'center' }}>Reconciled</th>
            </tr>
          </thead>
          <tbody>
            {txnList.isLoading ? (
              <tr><td colSpan={9} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading bank transactions...</td></tr>
            ) : txnList.items.length === 0 ? (
              <tr><td colSpan={9} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>No bank transactions recorded yet.</td></tr>
            ) : (
              txnList.items.map((t) => {
                const isDep = t.txn_type === 'Bank Deposit';
                const badge = STATUS_COLORS[t.status] || STATUS_COLORS.Draft;
                return (
                  <tr key={t.doc_no} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{t.posting_date}</td>
                    <td style={{ padding: '9px 12px', fontWeight: 600, color: '#4338ca', cursor: 'pointer' }} onClick={() => onView?.(t.doc_no)}>{t.doc_no}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600, color: isDep ? '#047857' : '#b91c1c' }}>
                        {isDep ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}
                        {t.txn_type}
                      </span>
                      <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{t.sub_type}</div>
                    </td>
                    <td style={{ padding: '9px 12px' }}>{t.bank_account_code}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <div>{t.party_name || t.counter_account_code || '—'}</div>
                      {t.reference_no && <div style={{ fontSize: '0.73rem', color: '#64748b' }}>Ref: {t.reference_no}</div>}
                    </td>
                    <td style={{ padding: '9px 12px' }}>
                      {t.source_voucher_no ? (
                        <span style={{ fontSize: '0.74rem', padding: '2px 7px', borderRadius: 4, background: '#f1f5f9', color: '#334155', fontWeight: 500 }}>{t.source_voucher_type}: {t.source_voucher_no}</span>
                      ) : (
                        <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>Manual</span>
                      )}
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 700, color: isDep ? '#047857' : '#b91c1c' }}>{isDep ? '+' : '-'}{fmtMoney(t.amount, t.currency)}</td>
                    <td style={{ padding: '9px 12px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>{t.status}</span>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'center' }}>
                      {t.status === 'Submitted' ? (
                        canEditDoc ? (
                          <button type="button" onClick={() => handleToggleReconcile(t.doc_no)} title={t.is_reconciled ? 'Mark pending' : 'Mark reconciled'} style={{ background: 'none', border: 'none', cursor: 'pointer', color: t.is_reconciled ? '#047857' : '#94a3b8' }}>
                            {t.is_reconciled ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                          </button>
                        ) : (
                          <span style={{ color: t.is_reconciled ? '#047857' : '#94a3b8' }}>{t.is_reconciled ? <CheckCircle2 size={18} /> : <Circle size={18} />}</span>
                        )
                      ) : '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <InfiniteScrollFooter loadedCount={txnList.loadedCount} total={txnList.total} hasMore={txnList.hasMore} isFetchingNextPage={txnList.isFetchingNextPage} sentinelRef={txnList.sentinelRef} />
    </div>
  );
}
