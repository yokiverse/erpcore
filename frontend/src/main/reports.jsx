import { useMemo, useState } from 'react';
import { Search, FileBarChart2 } from 'lucide-react';
import { ALL_REPORTS, REPORT_CATEGORIES } from '../reports/reportsCatalog.js';
import TabReportViewer from '../reports/tab_forms/Tab_Report_Viewer.jsx';

export function Reports() {
  const [selectedId, setSelectedId] = useState(ALL_REPORTS[0].id);
  const [query, setQuery] = useState('');

  const activeReport = useMemo(
    () => ALL_REPORTS.find((r) => r.id === selectedId) || ALL_REPORTS[0],
    [selectedId]
  );

  const filteredCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return REPORT_CATEGORIES;
    return REPORT_CATEGORIES.map((cat) => ({
      ...cat,
      reports: cat.reports.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.desc.toLowerCase().includes(q) ||
          cat.label.toLowerCase().includes(q)
      ),
    })).filter((cat) => cat.reports.length > 0);
  }, [query]);

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Reports Center</h1>
        <p className="erp-module-subtitle">
          Unified real-time reports across Accounts, Sales, Purchase, Inventory, Manufacturing, HRM, and CRM.
        </p>
      </div>

      <div
        className="erp-module-card"
        style={{
          display: 'grid',
          gridTemplateColumns: '270px minmax(0, 1fr)',
          minHeight: '640px',
          overflow: 'hidden',
        }}
      >
        {/* Report Catalog Rail */}
        <aside
          style={{
            borderRight: '1px solid #e2e8f0',
            background: '#f8fafc',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            overflowY: 'auto',
          }}
        >
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${ALL_REPORTS.length} reports...`}
              style={{
                width: '100%',
                padding: '7px 10px 7px 30px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                fontSize: '0.82rem',
                background: '#ffffff',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {filteredCategories.map((cat) => (
              <div key={cat.id}>
                <div
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#64748b',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    padding: '0 8px 6px',
                  }}
                >
                  {cat.label}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {cat.reports.map((rep) => {
                    const isActive = rep.id === activeReport.id;
                    return (
                      <button
                        key={rep.id}
                        type="button"
                        onClick={() => setSelectedId(rep.id)}
                        style={{
                          textAlign: 'left',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '7px 10px',
                          borderRadius: 6,
                          border: 'none',
                          cursor: 'pointer',
                          fontSize: '0.82rem',
                          fontWeight: isActive ? 600 : 500,
                          background: isActive ? '#eef2ff' : 'transparent',
                          color: isActive ? '#4338ca' : '#334155',
                        }}
                      >
                        <FileBarChart2 size={14} color={isActive ? '#4f46e5' : '#94a3b8'} />
                        <span>{rep.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Active Report Viewer */}
        <div style={{ padding: '20px', overflowX: 'auto' }}>
          <TabReportViewer key={activeReport.id} reportDef={activeReport} />
        </div>
      </div>
    </section>
  );
}

export default Reports;
