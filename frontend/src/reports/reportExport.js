function csvEscape(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function exportReportCsv(report, filenamePrefix = 'report') {
  if (!report?.columns?.length) return;
  const header = report.columns.map((c) => csvEscape(c.label)).join(',');
  const lines = (report.rows || []).map((row) =>
    report.columns.map((c) => csvEscape(row[c.key])).join(',')
  );
  if (report.totals && Object.keys(report.totals).length > 0) {
    const totLine = report.columns
      .map((c, idx) => (idx === 0 ? 'Totals' : csvEscape(report.totals[c.key] ?? '')))
      .join(',');
    lines.push(totLine);
  }
  const csv = [header, ...lines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `${filenamePrefix}_${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function printReport(report, companyName = 'ERP Core') {
  if (!report) return;
  const esc = (s) =>
    String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  const ths = (report.columns || [])
    .map((c) => `<th style="text-align:${c.align || 'left'};padding:8px 10px;border-bottom:2px solid #cbd5e1;font-size:12px;">${esc(c.label)}</th>`)
    .join('');
  const trs = (report.rows || [])
    .map(
      (r) =>
        `<tr>${(report.columns || [])
          .map(
            (c) =>
              `<td style="text-align:${c.align || 'left'};padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;">${esc(r[c.key])}</td>`
          )
          .join('')}</tr>`
    )
    .join('');
  const totRow =
    report.totals && Object.keys(report.totals).length > 0
      ? `<tr style="font-weight:700;background:#f8fafc;">${(report.columns || [])
          .map((c, idx) =>
            `<td style="text-align:${c.align || 'left'};padding:8px 10px;border-top:2px solid #94a3b8;font-size:12px;">${
              idx === 0 ? 'Totals' : esc(report.totals[c.key] ?? '')
            }</td>`
          )
          .join('')}</tr>`
      : '';

  const win = window.open('', '_blank', 'width=1024,height=768');
  if (!win) return;
  win.document.write(`
    <!doctype html>
    <html>
      <head>
        <title>${esc(report.title)}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; padding: 24px; }
          h1 { margin: 0 0 4px; font-size: 20px; }
          .meta { color: #64748b; font-size: 12px; margin-bottom: 18px; }
          table { width: 100%; border-collapse: collapse; }
          @media print { body { padding: 8px; } }
        </style>
      </head>
      <body>
        <div style="font-size:12px;color:#4f46e5;font-weight:700;margin-bottom:4px;">${esc(companyName)}</div>
        <h1>${esc(report.title)}</h1>
        <div class="meta">Generated: ${esc(report.generated_at || '')} · Rows: ${(report.rows || []).length}</div>
        <table><thead><tr>${ths}</tr></thead><tbody>${trs}${totRow}</tbody></table>
      </body>
    </html>
  `);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}
