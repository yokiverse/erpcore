import { useMemo, useState } from 'react';
import { Package, SlidersHorizontal, Trash2, ArrowLeftRight, History } from 'lucide-react';
import { usePermissions } from '../components/permissions.js';
import TabItems from '../inventory/tab_forms/Tab_Items.jsx';
import TabAdjustment from '../inventory/tab_forms/Tab_Adjustment.jsx';
import TabDisposal from '../inventory/tab_forms/Tab_Disposal.jsx';
import TabTransfer from '../inventory/tab_forms/Tab_Transfer.jsx';
import TabStockMoves from '../inventory/tab_forms/Tab_Stock_Moves.jsx';

const INVENTORY_TABS = [
  { id: 'items', label: 'Items', resourceKey: 'inventory.items', Icon: Package, Component: TabItems },
  { id: 'adjustment', label: 'Adjustment', resourceKey: 'inventory.adjustment', Icon: SlidersHorizontal, Component: TabAdjustment },
  { id: 'disposal', label: 'Disposal', resourceKey: 'inventory.disposal', Icon: Trash2, Component: TabDisposal },
  { id: 'transfer', label: 'Transfer', resourceKey: 'inventory.transfer', Icon: ArrowLeftRight, Component: TabTransfer },
  { id: 'stock-moves', label: 'Stock Moves', resourceKey: 'inventory.stock_moves', Icon: History, Component: TabStockMoves },
];

export function Inventory({ defaultTab = 'items' }) {
  const { canRead } = usePermissions();
  const visibleTabs = useMemo(
    () => INVENTORY_TABS.filter((tab) => canRead(tab.resourceKey)),
    [canRead]
  );

  const initialTab = INVENTORY_TABS.some((tab) => tab.id === defaultTab)
    ? defaultTab
    : INVENTORY_TABS[0].id;
  const [activeTabId, setActiveTabId] = useState(initialTab);

  const activeTab =
    visibleTabs.find((tab) => tab.id === activeTabId) || visibleTabs[0] || null;
  const ActiveComponent = activeTab?.Component || null;

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Inventory</h1>
        <p className="erp-module-subtitle">
          Manage items, stock adjustments, disposals, warehouse transfers, and unified stock moves.
        </p>
      </div>

      <div className="erp-module-card">
        <div role="tablist" aria-label="Inventory Tabs" className="erp-tabs-bar">
          {visibleTabs.map((tab) => {
            const isActive = activeTab && tab.id === activeTab.id;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                id={`inventory-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`inventory-panel-${tab.id}`}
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
            id={`inventory-panel-${activeTab.id}`}
            role="tabpanel"
            aria-labelledby={`inventory-tab-${activeTab.id}`}
            className="erp-tab-panel"
          >
            <ActiveComponent />
          </div>
        ) : (
          <div className="erp-tab-panel">
            <div className="erp-empty-workspace">No Inventory tabs are accessible for your account.</div>
          </div>
        )}
      </div>
    </section>
  );
}

export default Inventory;
