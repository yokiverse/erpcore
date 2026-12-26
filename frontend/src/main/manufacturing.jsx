import { useMemo, useState } from 'react';
import { Layers, ClipboardList, PackageMinus, Factory } from 'lucide-react';
import { usePermissions } from '../components/permissions.js';
import TabBOM from '../manufacturing/tab_forms/Tab_BOM.jsx';
import TabWorkOrder from '../manufacturing/tab_forms/Tab_Work_Order.jsx';
import TabMaterialIssue from '../manufacturing/tab_forms/Tab_Material_Issue.jsx';
import TabProductionEntry from '../manufacturing/tab_forms/Tab_Production_Entry.jsx';

const MFG_TABS = [
  { id: 'bom', label: 'BOM', resourceKey: 'manufacturing.bom', Icon: Layers },
  { id: 'work-order', label: 'Work Order', resourceKey: 'manufacturing.work_order', Icon: ClipboardList },
  { id: 'material-issue', label: 'Material Issue', resourceKey: 'manufacturing.material_issue', Icon: PackageMinus },
  { id: 'production-entry', label: 'Production Entry', resourceKey: 'manufacturing.production_entry', Icon: Factory },
];

export function Manufacturing({ defaultTab = 'bom' }) {
  const { canRead } = usePermissions();
  const visibleTabs = useMemo(
    () => MFG_TABS.filter((t) => canRead(t.resourceKey)),
    [canRead]
  );

  const [activeTabId, setActiveTabId] = useState(
    MFG_TABS.some((t) => t.id === defaultTab) ? defaultTab : 'bom'
  );
  const [prefillBomNo, setPrefillBomNo] = useState(null);
  const [prefillWoNo, setPrefillWoNo] = useState(null);

  const handleMakeWorkOrder = (bomNo) => {
    setPrefillBomNo(bomNo);
    setActiveTabId('work-order');
  };

  const handleWoAction = (targetTab, woNo) => {
    setPrefillWoNo(woNo);
    setActiveTabId(targetTab);
  };

  const activeTab = visibleTabs.find((t) => t.id === activeTabId) || visibleTabs[0] || null;

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Manufacturing</h1>
        <p className="erp-module-subtitle">
          Build Manufactured items from Raw Materials with BOMs, Work Orders, Material Issues, and Production Entries.
        </p>
      </div>

      <div className="erp-module-card">
        <div role="tablist" aria-label="Manufacturing Tabs" className="erp-tabs-bar">
          {visibleTabs.map((tab) => {
            const isActive = activeTab && tab.id === activeTab.id;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                id={`mfg-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`mfg-panel-${tab.id}`}
                className={`erp-tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => setActiveTabId(tab.id)}
              >
                <Icon size={16} strokeWidth={isActive ? 2.1 : 1.75} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab ? (
          <div
            id={`mfg-panel-${activeTab.id}`}
            role="tabpanel"
            aria-labelledby={`mfg-tab-${activeTab.id}`}
            className="erp-tab-panel"
          >
            {activeTab.id === 'bom' && (
              <TabBOM onMakeWorkOrder={handleMakeWorkOrder} />
            )}
            {activeTab.id === 'work-order' && (
              <TabWorkOrder
                prefillBomNo={prefillBomNo}
                onClearPrefill={() => setPrefillBomNo(null)}
                onMakeAction={handleWoAction}
              />
            )}
            {activeTab.id === 'material-issue' && (
              <TabMaterialIssue
                prefillWorkOrderNo={prefillWoNo}
                onClearPrefill={() => setPrefillWoNo(null)}
              />
            )}
            {activeTab.id === 'production-entry' && (
              <TabProductionEntry
                prefillWorkOrderNo={prefillWoNo}
                onClearPrefill={() => setPrefillWoNo(null)}
              />
            )}
          </div>
        ) : (
          <div className="erp-tab-panel">
            <div className="erp-empty-workspace">No Manufacturing tabs are accessible for your account.</div>
          </div>
        )}
      </div>
    </section>
  );
}

export default Manufacturing;
