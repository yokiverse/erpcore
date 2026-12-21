import { useState } from 'react';
import { Package, SlidersHorizontal, Trash2, ArrowLeftRight, History } from 'lucide-react';
import TabItems from '../inventory/tab_forms/Tab_Items.jsx';
import TabAdjustment from '../inventory/tab_forms/Tab_Adjustment.jsx';
import TabDisposal from '../inventory/tab_forms/Tab_Disposal.jsx';
import TabTransfer from '../inventory/tab_forms/Tab_Transfer.jsx';
import TabStockMoves from '../inventory/tab_forms/Tab_Stock_Moves.jsx';

const INVENTORY_TABS = [
  { id: 'items', label: 'Items', Icon: Package, Component: TabItems },
  { id: 'adjustment', label: 'Adjustment', Icon: SlidersHorizontal, Component: TabAdjustment },
  { id: 'disposal', label: 'Disposal', Icon: Trash2, Component: TabDisposal },
  { id: 'transfer', label: 'Transfer', Icon: ArrowLeftRight, Component: TabTransfer },
  { id: 'stock-moves', label: 'Stock Moves', Icon: History, Component: TabStockMoves },
];

export function Inventory({ defaultTab = 'items' }) {
  const initialTab = INVENTORY_TABS.some((tab) => tab.id === defaultTab)
    ? defaultTab
    : INVENTORY_TABS[0].id;
  const [activeTabId, setActiveTabId] = useState(initialTab);

  const activeTab =
    INVENTORY_TABS.find((tab) => tab.id === activeTabId) || INVENTORY_TABS[0];
  const ActiveComponent = activeTab.Component;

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
          {INVENTORY_TABS.map((tab) => {
            const isActive = tab.id === activeTab.id;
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

        <div
          id={`inventory-panel-${activeTab.id}`}
          role="tabpanel"
          aria-labelledby={`inventory-tab-${activeTab.id}`}
          className="erp-tab-panel"
        >
          <ActiveComponent />
        </div>
      </div>
    </section>
  );
}

export default Inventory;
