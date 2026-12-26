import { useMemo, useState } from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  Landmark,
  GitBranch,
  BarChart3,
  Settings2,
} from 'lucide-react';
import { usePermissions } from '../components/permissions.js';
import TabGeneralLedger from '../accounts/tab_forms/Tab_General_Ledger.jsx';
import TabJournalEntry from '../accounts/tab_forms/Tab_Journal_Entry.jsx';
import TabBanking from '../accounts/tab_forms/Tab_Banking.jsx';
import TabChartOfAccounts from '../accounts/tab_forms/Tab_Chart_Of_Accounts.jsx';
import TabFinancialReports from '../accounts/tab_forms/Tab_Financial_Reports.jsx';
import TabAccountsSetup from '../accounts/tab_forms/Tab_Accounts_Setup.jsx';
import CreateJournalEntry from '../accounts/create_forms/Create_Journal_Entry.jsx';
import CreateBankTransaction from '../accounts/create_forms/Create_Bank_Transaction.jsx';
import ViewJournalEntry from '../accounts/view_forms/View_Journal_Entry.jsx';
import ViewBankTransaction from '../accounts/view_forms/View_Bank_Transaction.jsx';

const ACCOUNTS_TABS = [
  { id: 'gl', label: 'General Ledger', resourceKey: 'accounts.gl', Icon: BookOpen },
  { id: 'journal', label: 'Journal Entry', resourceKey: 'accounts.journal', Icon: FileSpreadsheet },
  { id: 'banking', label: 'Banking', resourceKey: 'accounts.banking', Icon: Landmark },
  { id: 'coa', label: 'Chart of Accounts', resourceKey: 'accounts.coa', Icon: GitBranch },
  { id: 'reports', label: 'Reports', resourceKey: 'accounts.reports', Icon: BarChart3 },
  { id: 'setup', label: 'Setup', resourceKey: 'accounts.setup', Icon: Settings2 },
];

export function Accounts({ defaultTab = 'gl' }) {
  const { canRead, canEdit } = usePermissions();
  const canEditJv = canEdit('accounts.journal');
  const canEditBank = canEdit('accounts.banking');
  const visibleTabs = useMemo(
    () => ACCOUNTS_TABS.filter((t) => canRead(t.resourceKey)),
    [canRead]
  );

  const [activeTabId, setActiveTabId] = useState(
    ACCOUNTS_TABS.some((t) => t.id === defaultTab) ? defaultTab : 'gl'
  );
  const effectiveTabId = visibleTabs.some((t) => t.id === activeTabId)
    ? activeTabId
    : visibleTabs[0]?.id || '';
  const [refreshKey, setRefreshKey] = useState(0);

  // Full-panel create/edit/revise states
  const [jvForm, setJvForm] = useState(null); // { editDocNo, isAmend }
  const [bankForm, setBankForm] = useState(null); // { initialTxnType, initialBankCode, editDocNo, isAmend }

  // View modal states
  const [viewJv, setViewJv] = useState(null);
  const [viewBank, setViewBank] = useState(null);

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Accounts & Banking</h1>
        <p className="erp-module-subtitle">
          Double-entry General Ledger, Journal Entries, Bank Deposits & Credits, Chart of Accounts, Financial Reports, and Accounts Setup.
        </p>
      </div>

      {jvForm ? (
        <div className="erp-module-card" style={{ padding: '22px' }}>
          <CreateJournalEntry
            editDocNo={jvForm.editDocNo}
            isAmend={jvForm.isAmend}
            onSaved={() => {
              setJvForm(null);
              bumpRefresh();
            }}
            onCancel={() => setJvForm(null)}
          />
        </div>
      ) : bankForm ? (
        <div className="erp-module-card" style={{ padding: '22px' }}>
          <CreateBankTransaction
            initialTxnType={bankForm.initialTxnType}
            initialBankCode={bankForm.initialBankCode}
            editDocNo={bankForm.editDocNo}
            isAmend={bankForm.isAmend}
            onSaved={() => {
              setBankForm(null);
              bumpRefresh();
            }}
            onCancel={() => setBankForm(null)}
          />
        </div>
      ) : (
        <div className="erp-module-card">
          <div role="tablist" aria-label="Accounts Tabs" className="erp-tabs-bar">
            {visibleTabs.map((tab) => {
              const isActive = tab.id === effectiveTabId;
              const Icon = tab.Icon;
              return (
                <button
                  key={tab.id}
                  id={`accounts-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`accounts-panel-${tab.id}`}
                  onClick={() => setActiveTabId(tab.id)}
                  className={`erp-tab-btn ${isActive ? 'is-active' : ''}`}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`accounts-panel-${effectiveTabId}`}
            aria-labelledby={`accounts-tab-${effectiveTabId}`}
            style={{ padding: '20px' }}
          >
            {effectiveTabId === 'gl' && <TabGeneralLedger key={`gl-${refreshKey}`} />}
            {effectiveTabId === 'journal' && (
              <TabJournalEntry
                refreshKey={refreshKey}
                onCreate={() => setJvForm({ editDocNo: null, isAmend: false })}
                onView={(docNo) => setViewJv(docNo)}
                onEdit={(docNo) => setJvForm({ editDocNo: docNo, isAmend: false })}
                onAmend={(docNo) => setJvForm({ editDocNo: docNo, isAmend: true })}
              />
            )}
            {effectiveTabId === 'banking' && (
              <TabBanking
                refreshKey={refreshKey}
                onCreateDeposit={(bankCode) =>
                  setBankForm({ initialTxnType: 'Bank Deposit', initialBankCode: bankCode || '', editDocNo: null, isAmend: false })
                }
                onCreateCredit={(bankCode) =>
                  setBankForm({ initialTxnType: 'Bank Credit', initialBankCode: bankCode || '', editDocNo: null, isAmend: false })
                }
                onView={(docNo) => setViewBank(docNo)}
              />
            )}
            {effectiveTabId === 'coa' && <TabChartOfAccounts />}
            {effectiveTabId === 'reports' && <TabFinancialReports />}
            {effectiveTabId === 'setup' && <TabAccountsSetup />}
            {!effectiveTabId && (
              <div className="erp-empty-workspace">No Accounts tabs are accessible for your account.</div>
            )}
          </div>
        </div>
      )}

      {viewJv && (
        <ViewJournalEntry
          docNo={viewJv}
          onClose={() => setViewJv(null)}
          onEdit={canEditJv ? (docNo) => {
            setViewJv(null);
            setJvForm({ editDocNo: docNo, isAmend: false });
          } : undefined}
          onAmend={canEditJv ? (docNo) => {
            setViewJv(null);
            setJvForm({ editDocNo: docNo, isAmend: true });
          } : undefined}
        />
      )}

      {viewBank && (
        <ViewBankTransaction
          docNo={viewBank}
          onClose={() => setViewBank(null)}
          onChanged={bumpRefresh}
          onEdit={canEditBank ? (docNo) => {
            setViewBank(null);
            setBankForm({ editDocNo: docNo, isAmend: false });
          } : undefined}
          onAmend={canEditBank ? (docNo) => {
            setViewBank(null);
            setBankForm({ editDocNo: docNo, isAmend: true });
          } : undefined}
        />
      )}
    </section>
  );
}

export default Accounts;
