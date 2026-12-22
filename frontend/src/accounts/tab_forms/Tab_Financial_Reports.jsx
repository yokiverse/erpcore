import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import { ActionButton, LabelTextBox } from '../../components/commonItems.tsx';
import {
  fetchBalanceSheet,
  fetchProfitAndLoss,
  fetchTrialBalance,
} from '../../components/accounts.js';
import { fmtMoney, todayIso } from '../accountsConstants.js';

export default function TabFinancialReports() {
  const [reportType, setReportType] = useState('tb'); // tb | pl | bs
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState(todayIso());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const runReport = useCallback(async (type = reportType, fDate = fromDate, tDate = toDate) => {
    setLoading(true);
    setError('');
    let res;
    if (type === 'tb') {
      res = await fetchTrialBalance({ from_date: fDate || undefined, to_date: tDate || undefined });
    } else if (type === 'pl') {
      res = await fetchProfitAndLoss({ from_date: fDate || undefined, to_date: tDate || undefined });
    } else {
      res = await fetchBalanceSheet({ as_of_date: tDate || undefined });
    }
    if (res.ok) setData(res.data);
    else setError(res.error);
    setLoading(false);
  }, [reportType, fromDate, toDate]);

  useEffect(() => {
    let active = true;
    const req =
      reportType === 'tb'
        ? fetchTrialBalance({ from_date: fromDate || undefined, to_date: toDate || undefined })
        : reportType === 'pl'
          ? fetchProfitAndLoss({ from_date: fromDate || undefined, to_date: toDate || undefined })
          : fetchBalanceSheet({ as_of_date: toDate || undefined });
    req.then((res) => {
      if (!active) return;
      if (res.ok) setData(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [reportType, fromDate, toDate]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '4px', borderRadius: 8, gap: '4px' }}>
          {[
            { id: 'tb', label: 'Trial Balance' },
            { id: 'pl', label: 'Profit & Loss' },
            { id: 'bs', label: 'Balance Sheet' },
          ].map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setReportType(r.id)}
              style={{
                padding: '7px 14px',
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '0.83rem',
                background: reportType === r.id ? '#4f46e5' : 'transparent',
                color: reportType === r.id ? '#ffffff' : '#475569',
              }}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {reportType !== 'bs' && (
            <LabelTextBox label="From Date" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          )}
          <LabelTextBox
            label={reportType === 'bs' ? 'As Of Date' : 'To Date'}
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          <ActionButton variant="secondary" size="md" onClick={() => runReport()}>
            <RefreshCw size={14} /> Run
          </ActionButton>
        </div>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: '36px', textAlign: 'center', color: '#64748b' }}>Generating report...</div>
      ) : reportType === 'tb' && data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>Trial Balance Summary</span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: 6,
                fontSize: '0.8rem',
                fontWeight: 600,
                background: data.balanced ? '#ecfdf5' : '#fef2f2',
                color: data.balanced ? '#047857' : '#b91c1c',
              }}
            >
              {data.balanced ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              {data.balanced ? 'Balanced' : 'Out of Balance'}
            </span>
          </div>
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px' }}>Account</th>
                  <th style={{ padding: '10px 12px' }}>Type</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Period Debit</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Period Credit</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Closing Debit</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Closing Credit</th>
                </tr>
              </thead>
              <tbody>
                {(data.rows || []).length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>No ledger activity in this range.</td></tr>
                ) : (
                  (data.rows || []).map((r) => (
                    <tr key={r.account_code} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px 12px', fontWeight: 500 }}>{r.account_code} - {r.account_name}</td>
                      <td style={{ padding: '8px 12px', color: '#64748b' }}>{r.root_type}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right' }}>{fmtMoney(r.period_debit)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right' }}>{fmtMoney(r.period_credit)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600 }}>{Number(r.closing_debit) > 0 ? fmtMoney(r.closing_debit) : '—'}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600 }}>{Number(r.closing_credit) > 0 ? fmtMoney(r.closing_credit) : '—'}</td>
                    </tr>
                  ))
                )}
                <tr style={{ background: '#f8fafc', fontWeight: 700, borderTop: '2px solid #cbd5e1' }}>
                  <td colSpan={2} style={{ padding: '10px 12px' }}>Totals</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtMoney(data.total_debit)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtMoney(data.total_credit)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtMoney(data.total_closing_debit)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmtMoney(data.total_closing_credit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : reportType === 'pl' && data ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px' }}>
            <h4 style={{ margin: '0 0 12px', color: '#047857' }}>Income</h4>
            {(data.income || []).map((r) => (
              <div key={r.account_code} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.85rem' }}>
                <span>{r.account_code} - {r.account_name}</span>
                <strong>{fmtMoney(r.amount)}</strong>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', fontWeight: 700, color: '#047857' }}>
              <span>Total Income</span>
              <span>{fmtMoney(data.total_income)}</span>
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px' }}>
            <h4 style={{ margin: '0 0 12px', color: '#b91c1c' }}>Expenses</h4>
            {(data.expenses || []).map((r) => (
              <div key={r.account_code} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.85rem' }}>
                <span>{r.account_code} - {r.account_name}</span>
                <strong>{fmtMoney(r.amount)}</strong>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', fontWeight: 700, color: '#b91c1c' }}>
              <span>Total Expenses</span>
              <span>{fmtMoney(data.total_expense)}</span>
            </div>
          </div>

          <div style={{ gridColumn: '1 / -1', background: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: 10, padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: '1rem' }}>Net Profit / (Loss)</span>
            <span style={{ fontWeight: 800, fontSize: '1.3rem', color: Number(data.net_profit) >= 0 ? '#047857' : '#b91c1c' }}>
              {fmtMoney(data.net_profit)}
            </span>
          </div>
        </div>
      ) : reportType === 'bs' && data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>Balance Sheet (As of {data.as_of_date})</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 10px', borderRadius: 6, fontSize: '0.8rem', fontWeight: 600, background: data.balanced ? '#ecfdf5' : '#fef2f2', color: data.balanced ? '#047857' : '#b91c1c' }}>
              {data.balanced ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              {data.balanced ? 'Assets = Liabilities + Equity' : 'Check Variance'}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px' }}>
              <h4 style={{ margin: '0 0 12px', color: '#1d4ed8' }}>Assets</h4>
              {(data.assets || []).map((r) => (
                <div key={r.account_code} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.85rem' }}>
                  <span>{r.account_code} - {r.account_name}</span>
                  <strong>{fmtMoney(r.amount)}</strong>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', fontWeight: 700, color: '#1d4ed8' }}>
                <span>Total Assets</span>
                <span>{fmtMoney(data.total_assets)}</span>
              </div>
            </div>

            <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '16px' }}>
              <h4 style={{ margin: '0 0 12px', color: '#4338ca' }}>Liabilities & Equity</h4>
              {(data.liabilities || []).map((r) => (
                <div key={r.account_code} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.85rem' }}>
                  <span>{r.account_code} - {r.account_name}</span>
                  <strong>{fmtMoney(r.amount)}</strong>
                </div>
              ))}
              {(data.equity || []).map((r) => (
                <div key={r.account_code} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.85rem' }}>
                  <span>{r.account_code} - {r.account_name}</span>
                  <strong>{fmtMoney(r.amount)}</strong>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.85rem' }}>
                <span>Current Period Profit / (Loss)</span>
                <strong>{fmtMoney(data.current_period_profit)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', fontWeight: 700, color: '#4338ca' }}>
                <span>Total Liabilities & Equity</span>
                <span>{fmtMoney(data.total_liabilities_and_equity)}</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
