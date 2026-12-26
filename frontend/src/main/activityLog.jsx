import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  ActionButton,
  LabelDropdown,
  LabelTextBox,
} from '../components/commonItems.tsx';
import { fetchActivityLogSummary } from '../components/activityLog.js';
import { useDebouncedValue, useInfiniteList } from '../components/useInfiniteList.js';
import { InfiniteScrollFooter } from '../components/InfiniteScrollFooter.jsx';
import ViewActivityLog from '../activity_log/view_forms/View_Activity_Log.jsx';

const ACTION_BADGE = {
  CREATE: { bg: '#ecfdf5', fg: '#047857', bd: '#a7f3d0' },
  SIGNUP: { bg: '#ecfdf5', fg: '#047857', bd: '#a7f3d0' },
  UPDATE: { bg: '#eff6ff', fg: '#1d4ed8', bd: '#bfdbfe' },
  RECONCILE: { bg: '#eff6ff', fg: '#1d4ed8', bd: '#bfdbfe' },
  AMEND: { bg: '#f5f3ff', fg: '#6d28d9', bd: '#ddd6fe' },
  CONVERT: { bg: '#f5f3ff', fg: '#6d28d9', bd: '#ddd6fe' },
  APPROVE: { bg: '#f5f3ff', fg: '#6d28d9', bd: '#ddd6fe' },
  MARK_PAID: { bg: '#ecfdf5', fg: '#047857', bd: '#a7f3d0' },
  DELETE: { bg: '#fef2f2', fg: '#b91c1c', bd: '#fecaca' },
  REJECT: { bg: '#fef2f2', fg: '#b91c1c', bd: '#fecaca' },
  MARK_LOST: { bg: '#fef2f2', fg: '#b91c1c', bd: '#fecaca' },
  LOGIN: { bg: '#f1f5f9', fg: '#334155', bd: '#cbd5e1' },
  LOGOUT: { bg: '#f1f5f9', fg: '#334155', bd: '#cbd5e1' },
};

const EMPTY_SUMMARY = {
  total_events: 0, creates: 0, updates: 0, deletes: 0, failed: 0,
  unique_users: 0, unique_ips: 0, modules: [], tables: [], actions: [],
};

function exportCsv(rows) {
  const esc = (v) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const header = ['ID', 'Timestamp', 'User ID', 'User', 'Email', 'IP Address', 'Module', 'Table', 'Action', 'Record ID', 'Method', 'Status', 'Success', 'Summary'].join(',');
  const lines = rows.map((r) => [
    r.id, r.created_at, r.user_id, r.user_name, r.user_email, r.ip_address,
    r.module, r.table_name, r.action, r.record_id, r.http_method, r.status_code,
    r.success ? 'Yes' : 'No', r.summary,
  ].map(esc).join(','));
  const blob = new Blob([[header, ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `activity_log_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ActivityLog({ embedded = false }) {
  const [filters, setFilters] = useState({
    module: 'All',
    table_name: 'All',
    action: 'All',
    success: 'All',
    ip_address: '',
    search: '',
    from_date: '',
    to_date: '',
  });
  const [viewId, setViewId] = useState(null);

  const dSearch = useDebouncedValue(filters.search.trim(), 300);
  const dIp = useDebouncedValue(filters.ip_address.trim(), 300);

  const summaryQuery = useQuery({
    queryKey: ['activity-log', 'summary'],
    queryFn: async () => {
      const res = await fetchActivityLogSummary();
      if (!res.ok) throw new Error(res.error || 'Could not load activity summary.');
      return res.data || EMPTY_SUMMARY;
    },
  });

  const list = useInfiniteList({
    queryKey: ['activity-log', 'list'],
    endpoint: '/activity-log/',
    params: {
      module: filters.module,
      table_name: filters.table_name,
      action: filters.action,
      success: filters.success,
      ip_address: dIp,
      search: dSearch,
      from_date: filters.from_date,
      to_date: filters.to_date,
    },
    getItemId: (r) => String(r.id),
  });

  const summary = summaryQuery.data || EMPTY_SUMMARY;
  const rows = list.items;
  const setF = (k, v) => setFilters((p) => ({ ...p, [k]: v }));

  const handleRefresh = () => {
    summaryQuery.refetch();
    list.invalidate();
  };

  const inner = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          {embedded ? (
            <>
              <h2 className="erp-tab-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, margin: 0 }}>
                <ShieldCheck size={18} color="#4f46e5" /> Activity Log
              </h2>
              <p className="erp-tab-desc" style={{ marginTop: 3 }}>
                Immutable audit trail capturing every create, update, revision, delete, approval, and login with user ID and IP address.
              </p>
            </>
          ) : (
            <>
              <h1 className="erp-module-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={24} color="#4f46e5" /> Activity Log
              </h1>
              <p className="erp-module-subtitle">
                Immutable audit trail capturing every create, update, revision, delete, approval, and login with user ID and IP address.
              </p>
            </>
          )}
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <ActionButton size="sm" variant="secondary" onClick={handleRefresh}><RefreshCw size={14} /> Refresh</ActionButton>
          <ActionButton size="sm" variant="primary" disabled={rows.length === 0} onClick={() => exportCsv(rows)}><Download size={14} /> Export CSV</ActionButton>
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '10px' }}>
        {[
          { label: 'Total Events', value: summary.total_events, color: '#0f172a' },
          { label: 'Creates', value: summary.creates, color: '#047857' },
          { label: 'Updates / Actions', value: summary.updates, color: '#1d4ed8' },
          { label: 'Deletes', value: summary.deletes, color: '#b91c1c' },
          { label: 'Failed Attempts', value: summary.failed, color: summary.failed > 0 ? '#b91c1c' : '#64748b' },
          { label: 'Unique Users', value: summary.unique_users, color: '#4338ca' },
          { label: 'Unique IPs', value: summary.unique_ips, color: '#0369a1' },
        ].map((k) => (
          <div key={k.label} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px' }}>
            <div style={{ fontSize: '0.73rem', color: '#64748b', fontWeight: 500 }}>{k.label}</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: k.color, marginTop: '3px' }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="erp-module-card" style={{ padding: '14px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '10px', alignItems: 'end' }}>
          <LabelDropdown label="Module" options={['All', ...(summary.modules || [])].map((m) => ({ value: m, label: m }))} value={filters.module} onChange={(v) => setF('module', v || 'All')} />
          <LabelDropdown label="Table" options={['All', ...(summary.tables || [])].map((t) => ({ value: t, label: t }))} value={filters.table_name} onChange={(v) => setF('table_name', v || 'All')} />
          <LabelDropdown label="Action" options={['All', ...(summary.actions || [])].map((a) => ({ value: a, label: a }))} value={filters.action} onChange={(v) => setF('action', v || 'All')} />
          <LabelDropdown
            label="Result"
            options={[{ value: 'All', label: 'All' }, { value: '1', label: 'Success' }, { value: '0', label: 'Failed' }]}
            value={filters.success}
            onChange={(v) => setF('success', v || 'All')}
          />
          <LabelTextBox label="IP Address" value={filters.ip_address} onChange={(e) => setF('ip_address', e.target.value)} placeholder="e.g., 127.0.0.1" />
          <LabelTextBox label="From Date" type="date" value={filters.from_date} onChange={(e) => setF('from_date', e.target.value)} />
          <LabelTextBox label="To Date" type="date" value={filters.to_date} onChange={(e) => setF('to_date', e.target.value)} />
          <LabelTextBox label="Search" value={filters.search} onChange={(e) => setF('search', e.target.value)} placeholder="Record ID, user, text..." />
        </div>
      </div>

      {list.error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {list.error}
        </div>
      )}

      {/* Table */}
      <div className="erp-module-card" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', minWidth: '960px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '10px 12px' }}>Timestamp</th>
              <th style={{ padding: '10px 12px' }}>User (ID)</th>
              <th style={{ padding: '10px 12px' }}>IP Address</th>
              <th style={{ padding: '10px 12px' }}>Module / Table</th>
              <th style={{ padding: '10px 12px' }}>Action</th>
              <th style={{ padding: '10px 12px' }}>Record ID</th>
              <th style={{ padding: '10px 12px' }}>Summary</th>
              <th style={{ padding: '10px 12px', textAlign: 'right' }}>Inspect</th>
            </tr>
          </thead>
          <tbody>
            {list.isLoading ? (
              <tr><td colSpan={8} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>Loading activity log...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>No audit events match the current filters.</td></tr>
            ) : (
              rows.map((r) => {
                const badge = ACTION_BADGE[r.action] || ACTION_BADGE.UPDATE;
                const failed = !r.success;
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9', background: failed ? '#fef2f2' : 'transparent' }}>
                    <td style={{ padding: '8px 12px', whiteSpace: 'nowrap', color: '#475569' }}>
                      {String(r.created_at || '').replace('T', ' ').slice(0, 19)}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <div style={{ fontWeight: 600 }}>{r.user_name || r.user_email || 'Anonymous'}</div>
                      <div style={{ fontSize: '0.73rem', color: '#64748b' }}>ID: {r.user_id ?? '—'}{r.user_role ? ` · ${r.user_role}` : ''}</div>
                    </td>
                    <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: '0.78rem', color: '#334155' }}>
                      {r.ip_address || '—'}
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <div style={{ fontWeight: 500 }}>{r.module}</div>
                      <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{r.table_name || '—'}</div>
                    </td>
                    <td style={{ padding: '8px 12px' }}>
                      <span style={{ padding: '2px 8px', borderRadius: 6, fontSize: '0.73rem', fontWeight: 700, background: failed ? '#fee2e2' : badge.bg, color: failed ? '#991b1b' : badge.fg, border: `1px solid ${failed ? '#fca5a5' : badge.bd}` }}>
                        {failed ? `${r.action} (${r.status_code})` : r.action}
                      </span>
                    </td>
                    <td style={{ padding: '8px 12px', fontWeight: 600, color: '#4338ca' }}>{r.record_id || '—'}</td>
                    <td style={{ padding: '8px 12px', color: '#334155' }}>{r.summary}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                      <ActionButton size="sm" variant="secondary" onClick={() => setViewId(r.id)} title="View Details">
                        <Eye size={13} />
                      </ActionButton>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <InfiniteScrollFooter loadedCount={list.loadedCount} total={list.total} hasMore={list.hasMore} isFetchingNextPage={list.isFetchingNextPage} sentinelRef={list.sentinelRef} />

      {viewId !== null && <ViewActivityLog logId={viewId} onClose={() => setViewId(null)} />}
    </div>
  );

  return embedded ? inner : <section className="erp-module">{inner}</section>;
}

export default ActivityLog;
