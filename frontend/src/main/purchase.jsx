import { useMemo, useState } from 'react';
import {
  ClipboardList,
  PackageCheck,
  FileText,
  CreditCard,
  RotateCcw,
} from 'lucide-react';
import { usePermissions } from '../components/permissions.js';
import TabPurchaseOrder from '../purchase/tab_forms/Tab_Purchase_Order.jsx';
import TabPurchaseReceipt from '../purchase/tab_forms/Tab_Purchase_Receipt.jsx';
import TabPurchaseInvoice from '../purchase/tab_forms/Tab_Purchase_Invoice.jsx';
import TabPurchasePayment from '../purchase/tab_forms/Tab_Purchase_Payment.jsx';
import TabPurchaseReturn from '../purchase/tab_forms/Tab_Purchase_Return.jsx';

const PURCHASE_TABS = [
  { id: 'order', label: 'Purchase Order', resourceKey: 'purchase.order', Icon: ClipboardList, Component: TabPurchaseOrder },
  { id: 'receipt', label: 'Receipt', resourceKey: 'purchase.receipt', Icon: PackageCheck, Component: TabPurchaseReceipt },
  { id: 'invoice', label: 'Invoice', resourceKey: 'purchase.invoice', Icon: FileText, Component: TabPurchaseInvoice },
  { id: 'payment', label: 'Payment', resourceKey: 'purchase.payment', Icon: CreditCard, Component: TabPurchasePayment },
  { id: 'return', label: 'Return', resourceKey: 'purchase.return', Icon: RotateCcw, Component: TabPurchaseReturn },
];

export function Purchase({ defaultTab = 'order' }) {
  const { canRead } = usePermissions();
  const visibleTabs = useMemo(
    () => PURCHASE_TABS.filter((tab) => canRead(tab.resourceKey)),
    [canRead]
  );

  const initialTab = PURCHASE_TABS.some((tab) => tab.id === defaultTab)
    ? defaultTab
    : PURCHASE_TABS[0].id;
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
        <h1 className="erp-module-title">Purchase</h1>
        <p className="erp-module-subtitle">
          Manage purchase orders, receipts, supplier invoices, payments, and returns.
        </p>
      </div>

      <div className="erp-module-card">
        <div role="tablist" aria-label="Purchase Tabs" className="erp-tabs-bar">
          {visibleTabs.map((tab) => {
            const isActive = activeTab && tab.id === activeTab.id;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                id={`purchase-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`purchase-panel-${tab.id}`}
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
            id={`purchase-panel-${activeTab.id}`}
            role="tabpanel"
            aria-labelledby={`purchase-tab-${activeTab.id}`}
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
            <div className="erp-empty-workspace">No Purchase tabs are accessible for your account.</div>
          </div>
        )}
      </div>
    </section>
  );
}

export default Purchase;
