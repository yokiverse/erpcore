import { useMemo, useState } from 'react';
import {
  ClipboardList,
  Truck,
  FileText,
  CreditCard,
  RotateCcw,
} from 'lucide-react';
import { usePermissions } from '../components/permissions.js';
import TabSalesOrder from '../sales/tab_forms/Tab_Sales_Order.jsx';
import TabSalesDelivery from '../sales/tab_forms/Tab_Sales_Delivery.jsx';
import TabSalesInvoice from '../sales/tab_forms/Tab_Sales_Invoice.jsx';
import TabSalesPayment from '../sales/tab_forms/Tab_Sales_Payment.jsx';
import TabSalesReturn from '../sales/tab_forms/Tab_Sales_Return.jsx';

const SALES_TABS = [
  { id: 'order', label: 'Sales Order', resourceKey: 'sales.order', Icon: ClipboardList, Component: TabSalesOrder },
  { id: 'delivery', label: 'Delivery', resourceKey: 'sales.delivery', Icon: Truck, Component: TabSalesDelivery },
  { id: 'invoice', label: 'Invoice', resourceKey: 'sales.invoice', Icon: FileText, Component: TabSalesInvoice },
  { id: 'payment', label: 'Payment', resourceKey: 'sales.payment', Icon: CreditCard, Component: TabSalesPayment },
  { id: 'return', label: 'Return', resourceKey: 'sales.return', Icon: RotateCcw, Component: TabSalesReturn },
];

export function Sales({ defaultTab = 'order' }) {
  const { canRead } = usePermissions();
  const visibleTabs = useMemo(
    () => SALES_TABS.filter((tab) => canRead(tab.resourceKey)),
    [canRead]
  );

  const initialTab = SALES_TABS.some((tab) => tab.id === defaultTab)
    ? defaultTab
    : SALES_TABS[0].id;
  const [activeTabId, setActiveTabId] = useState(initialTab);
  const [pendingPrefill, setPendingPrefill] = useState(null);

  const activeTab = visibleTabs.find((tab) => tab.id === activeTabId) || visibleTabs[0] || null;
  const ActiveComponent = activeTab?.Component || null;

  const handleTabClick = (tabId) => {
    setPendingPrefill(null);
    setActiveTabId(tabId);
  };

  const handleMakeAction = (targetTabId, sourceDocNo, sourceType) => {
    if (!visibleTabs.some((tab) => tab.id === targetTabId)) return;
    setPendingPrefill({
      targetTab: targetTabId,
      sourceType,
      sourceDocNo,
      token: `${sourceType}:${sourceDocNo}:${Date.now()}`,
    });
    setActiveTabId(targetTabId);
  };

  const activePrefill =
    activeTab && pendingPrefill && pendingPrefill.targetTab === activeTab.id
      ? pendingPrefill
      : null;

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Sales</h1>
        <p className="erp-module-subtitle">
          Manage sales orders, deliveries, invoices, payments, and returns.
        </p>
      </div>

      <div className="erp-module-card">
        <div role="tablist" aria-label="Sales Tabs" className="erp-tabs-bar">
          {visibleTabs.map((tab) => {
            const isActive = activeTab && tab.id === activeTab.id;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                id={`sales-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`sales-panel-${tab.id}`}
                className={`erp-tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => handleTabClick(tab.id)}
              >
                <Icon size={16} strokeWidth={isActive ? 2.1 : 1.75} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab && ActiveComponent ? (
          <div
            id={`sales-panel-${activeTab.id}`}
            role="tabpanel"
            aria-labelledby={`sales-tab-${activeTab.id}`}
            className="erp-tab-panel"
          >
            <ActiveComponent
              prefill={activePrefill}
              onClearPrefill={() => setPendingPrefill(null)}
              onMakeAction={handleMakeAction}
            />
          </div>
        ) : (
          <div className="erp-tab-panel">
            <div className="erp-empty-workspace">No Sales tabs are accessible for your account.</div>
          </div>
        )}
      </div>
    </section>
  );
}

export default Sales;
