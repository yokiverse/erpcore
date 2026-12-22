import { useState } from 'react';
import { Layers, ClipboardList, PackageMinus, Factory } from 'lucide-react';
import TabBOM from '../manufacturing/tab_forms/Tab_BOM.jsx';
import TabWorkOrder from '../manufacturing/tab_forms/Tab_Work_Order.jsx';
import TabMaterialIssue from '../manufacturing/tab_forms/Tab_Material_Issue.jsx';
import TabProductionEntry from '../manufacturing/tab_forms/Tab_Production_Entry.jsx';

const MFG_TABS = [
  { id: 'bom', label: 'BOM', Icon: Layers },
  { id: 'work-order', label: 'Work Order', Icon: ClipboardList },
  { id: 'material-issue', label: 'Material Issue', Icon: PackageMinus },
  { id: 'production-entry', label: 'Production Entry', Icon: Factory },
];

export function Manufacturing({ defaultTab = 'bom' }) {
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

  const activeTab = MFG_TABS.find((t) => t.id === activeTabId) || MFG_TABS[0];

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
          {MFG_TABS.map((tab) => {
            const isActive = tab.id === activeTab.id;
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
      </div>
    </section>
  );
}

export default Manufacturing;
