const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function getPresetRange(preset) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  if (preset === 'this_month') {
    return { from_date: `${y}-${pad(m + 1)}-01`, to_date: iso(now) };
  }
  if (preset === 'last_month') {
    const first = new Date(y, m - 1, 1);
    const last = new Date(y, m, 0);
    return { from_date: iso(first), to_date: iso(last) };
  }
  if (preset === 'this_quarter') {
    const qStart = Math.floor(m / 3) * 3;
    return { from_date: `${y}-${pad(qStart + 1)}-01`, to_date: iso(now) };
  }
  if (preset === 'this_fy') {
    const fyStartYear = m >= 3 ? y : y - 1;
    return { from_date: `${fyStartYear}-04-01`, to_date: iso(now) };
  }
  return { from_date: '', to_date: iso(now) };
}

export const DATE_PRESETS = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_quarter', label: 'This Quarter' },
  { id: 'this_fy', label: 'This FY' },
  { id: 'all_time', label: 'All Time' },
];

export function fmtCur(val) {
  const n = Number(val || 0);
  const abs = Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-₹${abs}` : `₹${abs}`;
}

export function fmtCompact(val) {
  const n = Number(val || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)}L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}K`;
  return `${sign}₹${abs.toFixed(0)}`;
}
