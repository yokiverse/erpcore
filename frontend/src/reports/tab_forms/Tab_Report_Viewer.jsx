import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Printer, RefreshCw, Search } from 'lucide-react';
import {
  ActionButton,
  LabelDropdown,
  LabelTextBox,
} from '../../components/commonItems.tsx';
import { runReport } from '../../components/reports.js';
import { exportReportCsv, printReport } from '../reportExport.js';
import { REPORT_MODULES, REPORT_MONTHS, fmtReportCell } from '../reportsCatalog.js';

const NOW = new Date();
const DEFAULT_MONTH = String(NOW.getMonth() + 1);
const DEFAULT_YEAR = String(NOW.getFullYear());
const DEFAULT_TODAY = NOW.toISOString().slice(0, 10);

export default function TabReportViewer({ reportDef }) {
  const [filters, setFilters] = useState({
    from_date: '',
    to_date: DEFAULT_TODAY,
    as_of_date: DEFAULT_TODAY,
    month: DEFAULT_MONTH,
    year: DEFAULT_YEAR,
    module: 'All',
    account_code: '',
    bank_account_code: '',
    customer_code: '',
    supplier_code: '',
    item_code: '',
    item_group: '',
    warehouse: '',
    department: '',
    owner: '',
    status: 'All',
  });
  const [searchText, setSearchText] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const activeParams = useMemo(() => {
    const out = {};
    for (const key of reportDef.filters || []) {
      const val = filters[key];
      if (val !== undefined && val !== null && String(val).trim() !== '' && val !== 'All') {
        out[key] = val;
      }
    }
    return out;
  }, [reportDef.filters, filters]);

  const execute = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await runReport(reportDef.id, activeParams);
    if (res.ok) setResult(res.data);
    else setError(res.error);
    setLoading(false);
  }, [reportDef.id, activeParams]);

  useEffect(() => {
    let active = true;
    runReport(reportDef.id, activeParams).then((res) => {
      if (!active) return;
      if (res.ok) {
        setResult(res.data);
        setError('');
      } else {
        setError(res.error);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [reportDef.id, activeParams]);

  const setF = (k, v) => setFilters((p) => ({ ...p, [k]: v }));

  const filteredRows = useMemo(() => {
    const rows = result?.rows || [];
    const q = searchText.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q))
    );
  }, [result, searchText]);

  const hasFilter = (key) => (reportDef.filters || []).includes(key);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header + Export */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#4f46e5', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {reportDef.category}
          </div>
          <h2 style={{ margin: '2px 0 0', fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
            {result?.title || reportDef.title}
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: '0.83rem', color: '#64748b' }}>{reportDef.desc}</p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <ActionButton size="sm" variant="secondary" onClick={execute}>
            <RefreshCw size={14} /> Run
          </ActionButton>
          <ActionButton size="sm" variant="secondary" disabled={!result} onClick={() => exportReportCsv(result, reportDef.id)}>
            <Download size={14} /> Export CSV
          </ActionButton>
          <ActionButton size="sm" variant="primary" disabled={!result} onClick={() => printReport(result)}>
            <Printer size={14} /> Print / PDF
          </ActionButton>
        </div>
      </div>

      {/* Dynamic Filters */}
      {(reportDef.filters || []).length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '10px',
            alignItems: 'end',
            padding: '14px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
          }}
        >
          {hasFilter('from_date') && <LabelTextBox label="From Date" type="date" value={filters.from_date} onChange={(e) => setF('from_date', e.target.value)} />}
          {hasFilter('to_date') && <LabelTextBox label="To Date" type="date" value={filters.to_date} onChange={(e) => setF('to_date', e.target.value)} />}
          {hasFilter('as_of_date') && <LabelTextBox label="As Of Date" type="date" value={filters.as_of_date} onChange={(e) => setF('as_of_date', e.target.value)} />}
          {hasFilter('month') && <LabelDropdown label="Month" options={REPORT_MONTHS} value={filters.month} onChange={(v) => setF('month', v || DEFAULT_MONTH)} />}
          {hasFilter('year') && <LabelTextBox label="Year" type="number" value={filters.year} onChange={(e) => setF('year', e.target.value)} />}
          {hasFilter('module') && <LabelDropdown label="Module" options={REPORT_MODULES} value={filters.module} onChange={(v) => setF('module', v || 'All')} />}
          {hasFilter('account_code') && <LabelTextBox label="Account Code" value={filters.account_code} onChange={(e) => setF('account_code', e.target.value)} placeholder="e.g., 1020" />}
          {hasFilter('bank_account_code') && <LabelTextBox label="Bank Code" value={filters.bank_account_code} onChange={(e) => setF('bank_account_code', e.target.value)} placeholder="e.g., BANK-MAIN" />}
          {hasFilter('customer_code') && <LabelTextBox label="Customer Code" value={filters.customer_code} onChange={(e) => setF('customer_code', e.target.value)} placeholder="e.g., CUST-0001" />}
          {hasFilter('supplier_code') && <LabelTextBox label="Supplier Code" value={filters.supplier_code} onChange={(e) => setF('supplier_code', e.target.value)} placeholder="e.g., SUPP-0001" />}
          {hasFilter('item_code') && <LabelTextBox label="Item Code" value={filters.item_code} onChange={(e) => setF('item_code', e.target.value)} placeholder="Item code" />}
          {hasFilter('item_group') && <LabelTextBox label="Item Group" value={filters.item_group} onChange={(e) => setF('item_group', e.target.value)} placeholder="e.g., Products" />}
          {hasFilter('warehouse') && <LabelTextBox label="Warehouse" value={filters.warehouse} onChange={(e) => setF('warehouse', e.target.value)} placeholder="e.g., WH-MAIN" />}
          {hasFilter('department') && <LabelTextBox label="Department" value={filters.department} onChange={(e) => setF('department', e.target.value)} placeholder="e.g., Sales" />}
          {hasFilter('owner') && <LabelTextBox label="Owner" value={filters.owner} onChange={(e) => setF('owner', e.target.value)} placeholder="Sales rep" />}
          {hasFilter('status') && (
            <LabelDropdown
              label="Status"
              options={['All', 'Draft', 'Submitted', 'Active', 'Paid', 'Cancelled'].map((s) => ({ value: s, label: s }))}
              value={filters.status}
              onChange={(v) => setF('status', v || 'All')}
            />
          )}
        </div>
      )}

      {/* KPI Strip */}
      {(result?.summary || []).length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px' }}>
          {result.summary.map((k) => {
            const isOk = k.type === 'badge' && (k.value === 'Balanced' || k.value === 'Yes');
            const isBad = k.type === 'badge' && k.value === 'Variance';
            return (
              <div key={k.label} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px' }}>
                <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 500 }}>{k.label}</div>
                <div
                  style={{
                    fontSize: '1.15rem',
                    fontWeight: 700,
                    marginTop: '4px',
                    color: isOk ? '#047857' : isBad ? '#b91c1c' : '#0f172a',
                  }}
                >
                  {k.type === 'currency' || k.type === 'number' ? fmtReportCell(k.value, k.type) : k.value}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick table search */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: '100%', maxWidth: '300px' }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }} />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Filter rows..."
            style={{
              width: '100%',
              padding: '7px 10px 7px 32px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              fontSize: '0.84rem',
              outline: 'none',
            }}
          />
        </div>
        <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
          Showing <strong>{filteredRows.length}</strong> row(s)
        </span>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* Data Table */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem', minWidth: '680px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
              {(result?.columns || []).map((c) => (
                <th key={c.key} style={{ padding: '10px 12px', textAlign: c.align || 'left', whiteSpace: 'nowrap' }}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={(result?.columns || []).length || 1} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                  Running report...
                </td>
              </tr>
            ) : filteredRows.length === 0 ? (
              <tr>
                <td colSpan={(result?.columns || []).length || 1} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                  No records match the current filters.
                </td>
              </tr>
            ) : (
              filteredRows.map((row, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  {(result?.columns || []).map((c) => (
                    <td
                      key={c.key}
                      style={{
                        padding: '8px 12px',
                        textAlign: c.align || 'left',
                        whiteSpace: c.type === 'date' || c.type === 'currency' ? 'nowrap' : 'normal',
                      }}
                    >
                      {c.type === 'badge' ? (
                        <span style={{ padding: '2px 8px', borderRadius: 6, fontSize: '0.74rem', fontWeight: 600, background: '#f1f5f9', color: '#334155' }}>
                          {row[c.key] ?? '—'}
                        </span>
                      ) : (
                        fmtReportCell(row[c.key], c.type)
                      )}
                    </td>
                  ))}
                </tr>
              ))
            )}
            {result?.totals && Object.keys(result.totals).length > 0 && filteredRows.length > 0 && (
              <tr style={{ background: '#f8fafc', fontWeight: 700, borderTop: '2px solid #cbd5e1' }}>
                {(result.columns || []).map((c, idx) => (
                  <td key={c.key} style={{ padding: '10px 12px', textAlign: c.align || 'left', whiteSpace: 'nowrap' }}>
                    {idx === 0
                      ? 'Totals'
                      : result.totals[c.key] !== undefined
                        ? fmtReportCell(result.totals[c.key], c.type)
                        : ''}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
