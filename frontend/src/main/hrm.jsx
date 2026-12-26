import { useMemo, useState } from 'react';
import { IdCard, CalendarCheck2, CalendarOff, Wallet, Settings2 } from 'lucide-react';
import { usePermissions } from '../components/permissions.js';
import TabEmployees from '../hrm/tab_forms/Tab_Employees.jsx';
import TabAttendance from '../hrm/tab_forms/Tab_Attendance.jsx';
import TabLeave from '../hrm/tab_forms/Tab_Leave.jsx';
import TabPayroll from '../hrm/tab_forms/Tab_Payroll.jsx';
import TabHrmSetup from '../hrm/tab_forms/Tab_HRM_Setup.jsx';

const HRM_TABS = [
  { id: 'employees', label: 'Employees', resourceKey: 'hrm.employees', Icon: IdCard, Component: TabEmployees },
  { id: 'attendance', label: 'Attendance', resourceKey: 'hrm.attendance', Icon: CalendarCheck2, Component: TabAttendance },
  { id: 'leave', label: 'Leave', resourceKey: 'hrm.leave', Icon: CalendarOff, Component: TabLeave },
  { id: 'payroll', label: 'Payroll', resourceKey: 'hrm.payroll', Icon: Wallet, Component: TabPayroll },
  { id: 'setup', label: 'Setup', resourceKey: 'hrm.setup', Icon: Settings2, Component: TabHrmSetup },
];

export function Hrm({ defaultTab = 'employees' }) {
  const { canRead } = usePermissions();
  const visibleTabs = useMemo(
    () => HRM_TABS.filter((t) => canRead(t.resourceKey)),
    [canRead]
  );

  const [activeTabId, setActiveTabId] = useState(
    HRM_TABS.some((t) => t.id === defaultTab) ? defaultTab : 'employees'
  );
  const activeTab = visibleTabs.find((t) => t.id === activeTabId) || visibleTabs[0] || null;
  const ActiveComponent = activeTab?.Component || null;

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">HRM</h1>
        <p className="erp-module-subtitle">
          Manage employees, daily attendance, leave approvals, payroll, and company departments.
        </p>
      </div>

      <div className="erp-module-card">
        <div role="tablist" aria-label="HRM Tabs" className="erp-tabs-bar">
          {visibleTabs.map((tab) => {
            const isActive = activeTab && tab.id === activeTab.id;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                id={`hrm-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`hrm-panel-${tab.id}`}
                className={`erp-tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => setActiveTabId(tab.id)}
              >
                <Icon size={16} strokeWidth={isActive ? 2.1 : 1.75} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab && ActiveComponent ? (
          <div
            id={`hrm-panel-${activeTab.id}`}
            role="tabpanel"
            aria-labelledby={`hrm-tab-${activeTab.id}`}
            className="erp-tab-panel"
          >
            <ActiveComponent />
          </div>
        ) : (
          <div className="erp-tab-panel">
            <div className="erp-empty-workspace">No HRM tabs are accessible for your account.</div>
          </div>
        )}
      </div>
    </section>
  );
}

export default Hrm;
