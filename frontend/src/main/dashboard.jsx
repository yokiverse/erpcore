import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Factory,
  Landmark,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { ActionButton } from '../components/commonItems.tsx';
import { fetchOwnerDashboard } from '../components/dashboard.js';
import { navigate } from '../route.js';
import {
  AgingStackedBar,
  ExpenseDonutChart,
  RevenueExpenseTrendChart,
} from '../dashboard/DashboardCharts.jsx';
import { DATE_PRESETS, fmtCur, getPresetRange } from '../dashboard/dashboardHelpers.js';

const INITIAL_RANGE = getPresetRange('this_fy');

const cardStyle = {
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: 12,
  padding: '18px',
};

export function Dashboard() {
  const [preset, setPreset] = useState('this_fy');
  const [range, setRange] = useState(INITIAL_RANGE);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (r = range) => {
    setLoading(true);
    setError('');
    const res = await fetchOwnerDashboard(r);
    if (res.ok) setData(res.data);
    else setError(res.error);
    setLoading(false);
  }, [range]);

  useEffect(() => {
    let active = true;
    fetchOwnerDashboard(range).then((res) => {
      if (!active) return;
      if (res.ok) {
        setData(res.data);
        setError('');
      } else {
        setError(res.error);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [range]);

  const handlePreset = (id) => {
    setPreset(id);
    setRange(getPresetRange(id));
  };

  const pnl = data?.pnl || {};
  const banking = data?.banking || {};
  const ar = data?.ar || {};
  const ap = data?.ap || {};
  const tax = data?.tax || {};
  const inv = data?.inventory || {};
  const crm = data?.crm || {};
  const mfg = data?.manufacturing || {};
  const hrm = data?.hrm || {};
  const netProfitNum = Number(pnl.net_profit || 0);
  const isProfit = netProfitNum >= 0;

  return (
    <section className="erp-module" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header + Date Presets + Quick Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="erp-module-title" style={{ marginBottom: 2 }}>Owner Dashboard</h1>
          <p className="erp-module-subtitle">
            Complete Profit & Loss, cash liquidity, receivables/payables, stock value, and live business pulse in one view.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <ActionButton size="sm" variant="secondary" onClick={() => load()}><RefreshCw size={14} /> Refresh</ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={() => navigate('/sales')}><ShoppingBag size={14} /> Sales</ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={() => navigate('/purchase')}><ShoppingCart size={14} /> Purchase</ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={() => navigate('/accounts')}><Landmark size={14} /> Accounts</ActionButton>
          <ActionButton size="sm" variant="primary" onClick={() => navigate('/reports')}>All Reports</ActionButton>
        </div>
      </div>

      {/* Period Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 14px' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {DATE_PRESETS.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePreset(p.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  border: `1px solid ${active ? '#4f46e5' : '#e2e8f0'}`,
                  background: active ? '#eef2ff' : '#ffffff',
                  color: active ? '#4338ca' : '#475569',
                  fontSize: '0.8rem',
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.8rem', color: '#64748b' }}>
          <input type="date" value={range.from_date} onChange={(e) => { setPreset('custom'); setRange((p) => ({ ...p, from_date: e.target.value })); }} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
          <span>to</span>
          <input type="date" value={range.to_date} onChange={(e) => { setPreset('custom'); setRange((p) => ({ ...p, to_date: e.target.value })); }} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1' }} />
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 14px', borderRadius: 8, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {loading && !data ? (
        <div style={{ ...cardStyle, padding: '60px', textAlign: 'center', color: '#64748b' }}>Loading live business overview...</div>
      ) : (
        <>
          {/* Clickable Action Alerts */}
          {(data?.alerts || []).length > 0 && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {data.alerts.map((a, idx) => {
                const bg = a.severity === 'high' ? '#fef2f2' : a.severity === 'medium' ? '#fffbeb' : '#f1f5f9';
                const fg = a.severity === 'high' ? '#b91c1c' : a.severity === 'medium' ? '#b45309' : '#334155';
                const bd = a.severity === 'high' ? '#fecaca' : a.severity === 'medium' ? '#fde68a' : '#e2e8f0';
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => navigate(a.route)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      borderRadius: 999,
                      background: bg,
                      color: fg,
                      border: `1px solid ${bd}`,
                      fontSize: '0.79rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <AlertTriangle size={13} />
                    {a.label}
                    {a.value ? ` (${fmtCur(a.value)})` : ''}
                    <ArrowRight size={12} />
                  </button>
                );
              })}
            </div>
          )}

          {/* 6 Hero KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '12px' }}>
            <div style={{ ...cardStyle, borderLeft: `4px solid ${isProfit ? '#10b981' : '#ef4444'}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.77rem', color: '#64748b', fontWeight: 600 }}>
                <span>Net Profit / (Loss)</span>
                {isProfit ? <TrendingUp size={16} color="#10b981" /> : <TrendingDown size={16} color="#ef4444" />}
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: isProfit ? '#047857' : '#b91c1c', marginTop: '6px' }}>
                {fmtCur(pnl.net_profit)}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
                Net Margin: <strong>{pnl.net_margin_pct ?? 0}%</strong>
              </div>
            </div>

            <div style={{ ...cardStyle, borderLeft: '4px solid #4f46e5' }}>
              <div style={{ fontSize: '0.77rem', color: '#64748b', fontWeight: 600 }}>Total Revenue</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{fmtCur(pnl.total_income)}</div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>{tax.sales_invoice_count || 0} sales invoice(s)</div>
            </div>

            <div style={{ ...cardStyle, borderLeft: '4px solid #f43f5e' }}>
              <div style={{ fontSize: '0.77rem', color: '#64748b', fontWeight: 600 }}>Total Expenses</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{fmtCur(pnl.total_expense)}</div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>COGS + Salaries + OpEx</div>
            </div>

            <div style={{ ...cardStyle, borderLeft: '4px solid #0ea5e9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.77rem', color: '#64748b', fontWeight: 600 }}>
                <span>Cash & Bank Balance</span>
                <Wallet size={15} color="#0ea5e9" />
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{fmtCur(banking.total_balance)}</div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>{banking.unreconciled_count || 0} unreconciled entries</div>
            </div>

            <div style={{ ...cardStyle, borderLeft: '4px solid #10b981' }}>
              <div style={{ fontSize: '0.77rem', color: '#64748b', fontWeight: 600 }}>Receivables (To Collect)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{fmtCur(ar.total)}</div>
              <div style={{ fontSize: '0.75rem', color: (ar.overdue_count || 0) > 0 ? '#b91c1c' : '#64748b', marginTop: '4px' }}>
                {ar.overdue_count || 0} overdue ({fmtCur(ar.overdue_total)})
              </div>
            </div>

            <div style={{ ...cardStyle, borderLeft: '4px solid #f59e0b' }}>
              <div style={{ fontSize: '0.77rem', color: '#64748b', fontWeight: 600 }}>Payables (To Pay)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{fmtCur(ap.total)}</div>
              <div style={{ fontSize: '0.75rem', color: (ap.overdue_count || 0) > 0 ? '#b45309' : '#64748b', marginTop: '4px' }}>
                {ap.overdue_count || 0} overdue ({fmtCur(ap.overdue_total)})
              </div>
            </div>
          </div>

          {/* Whole Profit & Loss Visual Center */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            <div style={{ ...cardStyle, gridColumn: 'span 1' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '0.96rem', fontWeight: 700 }}>Revenue vs Expenses (Last 6 Months)</h3>
              <RevenueExpenseTrendChart data={data?.monthly_trend || []} />
            </div>

            <div style={cardStyle}>
              <h3 style={{ margin: '0 0 12px', fontSize: '0.96rem', fontWeight: 700 }}>Profit & Loss Summary</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '0.85rem', marginBottom: '16px' }}>
                {[
                  { label: 'Total Revenue (Income)', val: pnl.total_income, color: '#047857', bold: true },
                  { label: 'Less: Cost of Goods Sold', val: `-${pnl.cogs || 0}`, color: '#64748b' },
                  { label: `Gross Profit (${pnl.gross_margin_pct ?? 0}%)`, val: pnl.gross_profit, color: '#0f172a', bold: true, sep: true },
                  { label: 'Less: Salaries & Payroll', val: `-${pnl.salaries || 0}`, color: '#64748b' },
                  { label: 'Less: Operating Expenses', val: `-${pnl.operating_expenses || 0}`, color: '#64748b' },
                  { label: `Net Profit / (Loss) (${pnl.net_margin_pct ?? 0}%)`, val: pnl.net_profit, color: isProfit ? '#047857' : '#b91c1c', bold: true, sep: true },
                ].map((row) => (
                  <div
                    key={row.label}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      paddingTop: row.sep ? '8px' : '2px',
                      borderTop: row.sep ? '1px solid #e2e8f0' : 'none',
                      fontWeight: row.bold ? 700 : 400,
                    }}
                  >
                    <span style={{ color: '#334155' }}>{row.label}</span>
                    <span style={{ color: row.color }}>{fmtCur(row.val)}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '8px' }}>Expense Breakdown</div>
              <ExpenseDonutChart slices={pnl.expense_breakdown || []} total={pnl.total_expense} />
            </div>
          </div>

          {/* Working Capital, Banking & Tax/Stock */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700 }}>Receivables vs Payables Aging</h3>
              <AgingStackedBar title="Receivables (Customers owe you)" data={ar} />
              <AgingStackedBar title="Payables (You owe suppliers)" data={ap} />
            </div>

            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700 }}>Bank & Cash Accounts</h3>
                <button type="button" onClick={() => navigate('/accounts')} style={{ background: 'none', border: 'none', color: '#4f46e5', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>Open Banking</button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', padding: '8px 10px', background: '#f8fafc', borderRadius: 8 }}>
                <span style={{ color: '#047857', fontWeight: 600 }}>In: {fmtCur(banking.money_in)}</span>
                <span style={{ color: '#b91c1c', fontWeight: 600 }}>Out: {fmtCur(banking.money_out)}</span>
              </div>
              {(banking.accounts || []).length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>No active bank accounts configured.</div>
              ) : (
                banking.accounts.map((b) => (
                  <div key={b.bank_code} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', padding: '5px 0', borderBottom: '1px solid #f1f5f9' }}>
                    <span>{b.name} <span style={{ color: '#94a3b8', fontSize: '0.74rem' }}>({b.category})</span></span>
                    <strong>{fmtCur(b.balance)}</strong>
                  </div>
                ))
              )}
            </div>

            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700 }}>Tax (GST) & Inventory Health</h3>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 8, fontSize: '0.83rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Output Tax (Sales)</span><strong>{fmtCur(tax.output_tax)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Input Tax Credit</span><strong>{fmtCur(tax.input_tax)}</strong></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '5px', fontWeight: 700 }}>
                  <span>Net Tax {Number(tax.net_tax || 0) >= 0 ? 'Payable' : 'Credit'}</span>
                  <span style={{ color: Number(tax.net_tax || 0) >= 0 ? '#b91c1c' : '#047857' }}>{fmtCur(tax.net_tax)}</span>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Boxes size={16} color="#4f46e5" /> Inventory Value</span>
                <strong>{fmtCur(inv.total_value)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#64748b' }}>
                <span>{inv.sku_count || 0} active SKU-warehouse rows</span>
                <span style={{ color: (inv.low_stock_count || 0) > 0 ? '#b45309' : '#047857', fontWeight: 600 }}>
                  {inv.low_stock_count || 0} low stock
                </span>
              </div>
            </div>
          </div>

          {/* Top Customers & Top Items */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '16px' }}>
            <div style={cardStyle}>
              <h3 style={{ margin: '0 0 12px', fontSize: '0.94rem', fontWeight: 700 }}>Top 5 Customers</h3>
              {(data?.top_customers || []).length === 0 ? (
                <div style={{ color: '#94a3b8', fontSize: '0.83rem' }}>No submitted sales invoices in this period.</div>
              ) : (
                data.top_customers.map((c) => (
                  <div key={c.customer_code} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.84rem' }}>
                    <div>
                      <strong>{c.customer_name}</strong>
                      <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{c.invoices} invoice(s) · Due {fmtCur(c.outstanding)}</div>
                    </div>
                    <strong style={{ color: '#047857' }}>{fmtCur(c.revenue)}</strong>
                  </div>
                ))
              )}
            </div>

            <div style={cardStyle}>
              <h3 style={{ margin: '0 0 12px', fontSize: '0.94rem', fontWeight: 700 }}>Top 5 Selling Items</h3>
              {(data?.top_items || []).length === 0 ? (
                <div style={{ color: '#94a3b8', fontSize: '0.83rem' }}>No item sales recorded in this period.</div>
              ) : (
                data.top_items.map((it) => (
                  <div key={it.item_code} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '0.84rem' }}>
                    <div>
                      <strong>{it.item_name}</strong>
                      <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{it.item_code} · Qty {Number(it.qty_sold)}</div>
                    </div>
                    <strong>{fmtCur(it.revenue)}</strong>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* CRM / Manufacturing / HRM Pulse */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            <button type="button" onClick={() => navigate('/customer')} style={{ ...cardStyle, textAlign: 'left', cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}><TrendingUp size={16} color="#4f46e5" /> CRM Pipeline</span>
                <ArrowRight size={14} color="#94a3b8" />
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700 }}>{fmtCur(crm.weighted_forecast)} <span style={{ fontSize: '0.74rem', fontWeight: 500, color: '#64748b' }}>weighted forecast</span></div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
                {crm.open_leads || 0} leads · {crm.active_deals || 0} deals · {crm.pending_quotes || 0} quotes
              </div>
            </button>

            <button type="button" onClick={() => navigate('/manufacturing')} style={{ ...cardStyle, textAlign: 'left', cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}><Factory size={16} color="#0ea5e9" /> Manufacturing</span>
                <ArrowRight size={14} color="#94a3b8" />
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700 }}>{mfg.open_work_orders || 0} <span style={{ fontSize: '0.74rem', fontWeight: 500, color: '#64748b' }}>open work orders</span></div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
                Produced qty: {Number(mfg.qty_produced || 0)} · Cost: {fmtCur(mfg.production_cost)}
              </div>
            </button>

            <button type="button" onClick={() => navigate('/hrm')} style={{ ...cardStyle, textAlign: 'left', cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}><Users size={16} color="#10b981" /> Team & Payroll</span>
                <ArrowRight size={14} color="#94a3b8" />
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700 }}>{fmtCur(hrm.monthly_payroll)} <span style={{ fontSize: '0.74rem', fontWeight: 500, color: '#64748b' }}>this month payroll</span></div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
                {hrm.active_employees || 0} active · {hrm.present_today || 0} present today · {hrm.pending_leaves || 0} leave req.
              </div>
            </button>
          </div>

          {/* Recent Business Activity */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700 }}>Recent Financial Activity</h3>
              <button type="button" onClick={() => navigate('/accounts')} style={{ background: 'none', border: 'none', color: '#4f46e5', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>Full General Ledger</button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '620px' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                    <th style={{ padding: '9px 10px' }}>Date</th>
                    <th style={{ padding: '9px 10px' }}>Module</th>
                    <th style={{ padding: '9px 10px' }}>Voucher</th>
                    <th style={{ padding: '9px 10px' }}>Party</th>
                    <th style={{ padding: '9px 10px', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.recent_activity || []).length === 0 ? (
                    <tr><td colSpan={5} style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>No ledger activity recorded yet.</td></tr>
                  ) : (
                    data.recent_activity.map((r) => (
                      <tr key={`${r.voucher_type}-${r.voucher_no}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 10px' }}>{r.posting_date}</td>
                        <td style={{ padding: '8px 10px', color: '#64748b' }}>{r.module}</td>
                        <td style={{ padding: '8px 10px' }}><strong>{r.voucher_no}</strong> <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>({r.voucher_type})</span></td>
                        <td style={{ padding: '8px 10px', color: '#475569' }}>{r.party_name || '—'}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600 }}>{fmtCur(r.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default Dashboard;
