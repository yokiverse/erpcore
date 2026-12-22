import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  ActionButton,
  CheckBox,
  LabelDropdown,
  LabelTextBox,
} from '../../components/commonItems.tsx';
import { fetchGlEntries } from '../../components/accounts.js';
import { useAccounts } from '../useAccounts.js';
import { MODULE_FILTERS, fmtMoney } from '../accountsConstants.js';

export default function TabGeneralLedger() {
  const { accountOptions } = useAccounts();
  const [moduleFilter, setModuleFilter] = useState('All');
  const [accountCode, setAccountCode] = useState('');
  const [voucherNo, setVoucherNo] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeReversals, setIncludeReversals] = useState(true);
  const [ledger, setLedger] = useState({
    opening_balance: '0.00',
    total_debit: '0.00',
    total_credit: '0.00',
    closing_balance: '0.00',
    results: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const buildParams = useCallback(() => {
    const p = { include_reversals: includeReversals ? '1' : '0' };
    if (moduleFilter !== 'All') p.module = moduleFilter;
    if (accountCode) p.account_code = accountCode;
    if (voucherNo.trim()) p.voucher_no = voucherNo.trim();
    if (fromDate) p.from_date = fromDate;
    if (toDate) p.to_date = toDate;
    return p;
  }, [moduleFilter, accountCode, voucherNo, fromDate, toDate, includeReversals]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await fetchGlEntries(buildParams());
    if (res.ok && res.data) {
      setLedger(res.data);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, [buildParams]);

  useEffect(() => {
    let active = true;
    fetchGlEntries(buildParams()).then((res) => {
      if (!active) return;
      if (res.ok && res.data) setLedger(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [buildParams]);

  const rows = ledger.results || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Summary KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
        {[
          { label: 'Opening Balance', value: fmtMoney(ledger.opening_balance), color: '#334155' },
          { label: 'Total Debit', value: fmtMoney(ledger.total_debit), color: '#1d4ed8' },
          { label: 'Total Credit', value: fmtMoney(ledger.total_credit), color: '#047857' },
          { label: 'Closing / Net Balance', value: fmtMoney(ledger.closing_balance), color: '#0f172a' },
        ].map((card) => (
          <div key={card.label} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '14px 16px' }}>
            <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 500 }}>{card.label}</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, color: card.color, marginTop: '4px' }}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Module filter pills */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
        {MODULE_FILTERS.map((mod) => {
          const active = moduleFilter === mod;
          return (
            <button
              key={mod}
              type="button"
              onClick={() => setModuleFilter(mod)}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: `1px solid ${active ? '#4f46e5' : '#e2e8f0'}`,
                background: active ? '#eef2ff' : '#ffffff',
                color: active ? '#4338ca' : '#475569',
                fontSize: '0.8rem',
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {mod}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px', alignItems: 'end' }}>
        <LabelDropdown
          label="Account"
          options={[{ value: '', label: 'All Accounts' }, ...accountOptions]}
          value={accountCode}
          onChange={(val) => setAccountCode(val || '')}
          placeholder="All Accounts"
        />
        <LabelTextBox
          label="Voucher No."
          value={voucherNo}
          onChange={(e) => setVoucherNo(e.target.value)}
          placeholder="Search voucher..."
        />
        <LabelTextBox
          label="From Date"
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
        />
        <LabelTextBox
          label="To Date"
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', height: '38px' }}>
          <CheckBox
            label="Show Reversals"
            checked={includeReversals}
            onChange={(checked) => setIncludeReversals(checked)}
          />
          <ActionButton variant="secondary" size="sm" onClick={load}>
            <RefreshCw size={14} /> Refresh
          </ActionButton>
        </div>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* Table */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '940px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '11px 12px' }}>Date</th>
              <th style={{ padding: '11px 12px' }}>Account</th>
              <th style={{ padding: '11px 12px' }}>Module</th>
              <th style={{ padding: '11px 12px' }}>Voucher</th>
              <th style={{ padding: '11px 12px' }}>Against</th>
              <th style={{ padding: '11px 12px' }}>Party</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Debit</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Credit</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Loading ledger entries...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                  No ledger entries found for the selected filters.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9', background: r.is_reversal ? '#fff7ed' : 'transparent' }}>
                  <td style={{ padding: '9px 12px', whiteSpace: 'nowrap' }}>{r.posting_date}</td>
                  <td style={{ padding: '9px 12px', fontWeight: 500 }}>
                    {r.account_code} - {r.account_name}
                    {r.is_reversal ? (
                      <span style={{ marginLeft: 6, fontSize: '0.7rem', padding: '1px 6px', borderRadius: 4, background: '#ffedd5', color: '#c2410c', fontWeight: 600 }}>
                        Reversal
                      </span>
                    ) : null}
                  </td>
                  <td style={{ padding: '9px 12px', color: '#64748b' }}>{r.module}</td>
                  <td style={{ padding: '9px 12px' }}>
                    <div style={{ fontWeight: 600, color: '#4338ca' }}>{r.voucher_no}</div>
                    <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{r.voucher_type}</div>
                  </td>
                  <td style={{ padding: '9px 12px', color: '#64748b' }}>{r.against_account || '—'}</td>
                  <td style={{ padding: '9px 12px', color: '#475569' }}>
                    {r.party_name || r.party_code || '—'}
                  </td>
                  <td style={{ padding: '9px 12px', textAlign: 'right', color: '#1d4ed8', fontWeight: Number(r.debit) > 0 ? 600 : 400 }}>
                    {Number(r.debit) > 0 ? fmtMoney(r.debit) : '—'}
                  </td>
                  <td style={{ padding: '9px 12px', textAlign: 'right', color: '#047857', fontWeight: Number(r.credit) > 0 ? 600 : 400 }}>
                    {Number(r.credit) > 0 ? fmtMoney(r.credit) : '—'}
                  </td>
                  <td style={{ padding: '9px 12px', textAlign: 'right', fontWeight: 600 }}>
                    {fmtMoney(r.running_balance)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
