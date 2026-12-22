import { useState } from 'react';
import { fmtCompact, fmtCur } from './dashboardHelpers.js';

const DONUT_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b'];

export function RevenueExpenseTrendChart({ data = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [Math.abs(Number(d.revenue) || 0), Math.abs(Number(d.expense) || 0)])
  );

  const width = 620;
  const height = 225;
  const padLeft = 58;
  const padBottom = 34;
  const padTop = 16;
  const chartW = width - padLeft - 16;
  const chartH = height - padBottom - padTop;
  const slotW = data.length > 0 ? chartW / data.length : chartW;
  const barW = Math.min(26, slotW * 0.28);

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {ticks.map((t) => {
          const y = padTop + chartH * (1 - t);
          return (
            <g key={t}>
              <line x1={padLeft} x2={width - 16} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                {fmtCompact(maxVal * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const rev = Math.max(0, Number(d.revenue) || 0);
          const exp = Math.max(0, Number(d.expense) || 0);
          const revH = (rev / maxVal) * chartH;
          const expH = (exp / maxVal) * chartH;
          const cx = padLeft + i * slotW + slotW / 2;
          const isHov = hoverIdx === i;
          return (
            <g
              key={d.label}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              {isHov && (
                <rect x={cx - slotW / 2 + 4} y={padTop} width={slotW - 8} height={chartH} fill="#f1f5f9" rx="6" />
              )}
              <rect
                x={cx - barW - 3}
                y={padTop + chartH - revH}
                width={barW}
                height={Math.max(rev > 0 ? 3 : 0, revH)}
                fill="#10b981"
                rx="4"
              />
              <rect
                x={cx + 3}
                y={padTop + chartH - expH}
                width={barW}
                height={Math.max(exp > 0 ? 3 : 0, expH)}
                fill="#f43f5e"
                rx="4"
              />
              <text x={cx} y={height - 12} textAnchor="middle" fontSize="11" fill={isHov ? '#0f172a' : '#64748b'} fontWeight={isHov ? '700' : '500'}>
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', flexWrap: 'wrap', gap: '8px', fontSize: '0.78rem' }}>
        <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#10b981' }} /> Revenue
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#f43f5e' }} /> Expenses
          </span>
        </div>

        {hovered ? (
          <div style={{ color: '#0f172a', fontWeight: 600 }}>
            {hovered.label}: Rev {fmtCur(hovered.revenue)} · Exp {fmtCur(hovered.expense)} ·{' '}
            <span style={{ color: Number(hovered.profit) >= 0 ? '#047857' : '#b91c1c' }}>
              Net {fmtCur(hovered.profit)} ({hovered.margin_pct}%)
            </span>
          </div>
        ) : (
          <span style={{ color: '#94a3b8' }}>Hover any month for exact profit & margin</span>
        )}
      </div>
    </div>
  );
}

export function ExpenseDonutChart({ slices = [], total = 0 }) {
  const numTotal = Math.max(0, Number(total) || slices.reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  const computed = slices.reduce((acc, s, idx) => {
    const val = Math.max(0, Number(s.amount) || 0);
    const frac = numTotal > 0 ? val / numTotal : 0;
    const dash = frac * circumference;
    const offset = acc.running;
    acc.items.push({
      ...s,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
      pct: numTotal > 0 ? Math.round(frac * 1000) / 10 : 0,
      dash,
      offset,
    });
    acc.running += dash;
    return acc;
  }, { running: 0, items: [] }).items;

  if (slices.length === 0 || numTotal <= 0) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', fontSize: '0.82rem' }}>
        No expenses posted in this period.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
      <svg viewBox="0 0 130 130" style={{ width: '118px', height: '118px', flexShrink: 0 }}>
        <g transform="rotate(-90 65 65)">
          <circle cx="65" cy="65" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="18" />
          {computed.map((s) => (
            <circle
              key={s.account_code}
              cx="65"
              cy="65"
              r={radius}
              fill="none"
              stroke={s.color}
              strokeWidth="18"
              strokeDasharray={`${s.dash} ${circumference}`}
              strokeDashoffset={-s.offset}
            />
          ))}
        </g>
        <text x="65" y="62" textAnchor="middle" fontSize="11" fill="#64748b">Total</text>
        <text x="65" y="76" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">
          {fmtCompact(numTotal)}
        </text>
      </svg>

      <div style={{ flex: 1, minWidth: '140px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {computed.map((s) => (
          <div key={s.account_code} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', gap: '8px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#334155' }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: s.color, flexShrink: 0 }} />
              {s.label}
            </span>
            <strong style={{ whiteSpace: 'nowrap', color: '#0f172a' }}>{s.pct}%</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

const AGING_SEGMENTS = [
  { key: 'current', label: 'Current', color: '#10b981' },
  { key: 'days_1_30', label: '1–30d', color: '#3b82f6' },
  { key: 'days_31_60', label: '31–60d', color: '#f59e0b' },
  { key: 'days_61_90', label: '61–90d', color: '#f97316' },
  { key: 'days_90_plus', label: '90+d', color: '#ef4444' },
];

export function AgingStackedBar({ title, data = {} }) {
  const total = Math.max(0, Number(data.total) || 0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
        <span style={{ fontWeight: 600, color: '#334155' }}>{title}</span>
        <strong>{fmtCur(total)}</strong>
      </div>
      <div style={{ display: 'flex', height: '12px', borderRadius: 999, overflow: 'hidden', background: '#f1f5f9' }}>
        {total > 0 &&
          AGING_SEGMENTS.map((seg) => {
            const val = Number(data[seg.key]) || 0;
            const pct = (val / total) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={seg.key}
                title={`${seg.label}: ${fmtCur(val)}`}
                style={{ width: `${pct}%`, background: seg.color }}
              />
            );
          })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', fontSize: '0.72rem', color: '#64748b' }}>
        {AGING_SEGMENTS.map((seg) => (
          <span key={seg.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 7, height: 7, borderRadius: 2, background: seg.color }} />
            {seg.label}: {fmtCompact(data[seg.key] || 0)}
          </span>
        ))}
      </div>
    </div>
  );
}
