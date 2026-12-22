import { useState } from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  Landmark,
  GitBranch,
  BarChart3,
  Settings2,
} from 'lucide-react';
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
  { id: 'gl', label: 'General Ledger', Icon: BookOpen },
  { id: 'journal', label: 'Journal Entry', Icon: FileSpreadsheet },
  { id: 'banking', label: 'Banking', Icon: Landmark },
  { id: 'coa', label: 'Chart of Accounts', Icon: GitBranch },
  { id: 'reports', label: 'Reports', Icon: BarChart3 },
  { id: 'setup', label: 'Setup', Icon: Settings2 },
];

export function Accounts({ defaultTab = 'gl' }) {
  const [activeTabId, setActiveTabId] = useState(
    ACCOUNTS_TABS.some((t) => t.id === defaultTab) ? defaultTab : 'gl'
  );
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
            {ACCOUNTS_TABS.map((tab) => {
              const isActive = tab.id === activeTabId;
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
            id={`accounts-panel-${activeTabId}`}
            aria-labelledby={`accounts-tab-${activeTabId}`}
            style={{ padding: '20px' }}
          >
            {activeTabId === 'gl' && <TabGeneralLedger key={`gl-${refreshKey}`} />}
            {activeTabId === 'journal' && (
              <TabJournalEntry
                refreshKey={refreshKey}
                onCreate={() => setJvForm({ editDocNo: null, isAmend: false })}
                onView={(docNo) => setViewJv(docNo)}
                onEdit={(docNo) => setJvForm({ editDocNo: docNo, isAmend: false })}
                onAmend={(docNo) => setJvForm({ editDocNo: docNo, isAmend: true })}
              />
            )}
            {activeTabId === 'banking' && (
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
            {activeTabId === 'coa' && <TabChartOfAccounts />}
            {activeTabId === 'reports' && <TabFinancialReports />}
            {activeTabId === 'setup' && <TabAccountsSetup />}
          </div>
        </div>
      )}

      {viewJv && (
        <ViewJournalEntry
          docNo={viewJv}
          onClose={() => setViewJv(null)}
          onEdit={(docNo) => {
            setViewJv(null);
            setJvForm({ editDocNo: docNo, isAmend: false });
          }}
          onAmend={(docNo) => {
            setViewJv(null);
            setJvForm({ editDocNo: docNo, isAmend: true });
          }}
        />
      )}

      {viewBank && (
        <ViewBankTransaction
          docNo={viewBank}
          onClose={() => setViewBank(null)}
          onChanged={bumpRefresh}
          onEdit={(docNo) => {
            setViewBank(null);
            setBankForm({ editDocNo: docNo, isAmend: false });
          }}
          onAmend={(docNo) => {
            setViewBank(null);
            setBankForm({ editDocNo: docNo, isAmend: true });
          }}
        />
      )}
    </section>
  );
}

export default Accounts;
