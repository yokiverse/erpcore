import { useState } from 'react';
import {
  LayoutDashboard,
  UserPlus,
  TrendingUp,
  FileText,
  PhoneCall,
  Users,
  Settings2,
} from 'lucide-react';
import TabCrmDashboard from '../customer/tab_forms/Tab_CRM_Dashboard.jsx';
import TabLead from '../customer/tab_forms/Tab_Lead.jsx';
import TabOpportunity from '../customer/tab_forms/Tab_Opportunity.jsx';
import TabQuotation from '../customer/tab_forms/Tab_Quotation.jsx';
import TabCrmActivities from '../customer/tab_forms/Tab_CRM_Activities.jsx';
import TabCustomer from '../customer/tab_forms/Tab_Customer.jsx';
import TabCrmSetup from '../customer/tab_forms/Tab_CRM_Setup.jsx';
import CreateLead from '../customer/create_forms/Create_Lead.jsx';
import CreateOpportunity from '../customer/create_forms/Create_Opportunity.jsx';
import CreateQuotation from '../customer/create_forms/Create_Quotation.jsx';
import CreateActivity from '../customer/create_forms/Create_Activity.jsx';
import ViewLead from '../customer/view_forms/View_Lead.jsx';
import ViewOpportunity from '../customer/view_forms/View_Opportunity.jsx';
import ViewQuotation from '../customer/view_forms/View_Quotation.jsx';

const CRM_TABS = [
  { id: 'pipeline', label: 'Pipeline', Icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', Icon: UserPlus },
  { id: 'opportunities', label: 'Opportunities', Icon: TrendingUp },
  { id: 'quotations', label: 'Quotations', Icon: FileText },
  { id: 'activities', label: 'Activities', Icon: PhoneCall },
  { id: 'customers', label: 'Customers', Icon: Users },
  { id: 'setup', label: 'Setup', Icon: Settings2 },
];

export function Customer({ defaultTab = 'pipeline' }) {
  const [activeTabId, setActiveTabId] = useState(
    CRM_TABS.some((t) => t.id === defaultTab) ? defaultTab : 'pipeline'
  );
  const [refreshKey, setRefreshKey] = useState(0);

  // Full-panel create/edit states
  const [leadForm, setLeadForm] = useState(null); // { editDocNo }
  const [oppForm, setOppForm] = useState(null); // { editDocNo, prefillLead }
  const [quoteForm, setQuoteForm] = useState(null); // { editDocNo, isAmend, prefill }

  // Modal states
  const [viewLead, setViewLead] = useState(null);
  const [viewOpp, setViewOpp] = useState(null);
  const [viewQuote, setViewQuote] = useState(null);
  const [activityModal, setActivityModal] = useState(null); // { refType, refNo, refName }

  const bump = () => setRefreshKey((k) => k + 1);

  const openQuoteFromLead = (lead) => {
    setViewLead(null);
    setQuoteForm({
      editDocNo: null,
      isAmend: false,
      prefill: {
        quotation_to: 'Lead',
        party_code: lead.doc_no,
        party_name: lead.company_name || lead.lead_name,
        contact_name: lead.lead_name,
        contact_email: lead.email || '',
        contact_mobile: lead.mobile || lead.phone || '',
      },
    });
  };

  const openQuoteFromOpp = (opp) => {
    setViewOpp(null);
    setQuoteForm({
      editDocNo: null,
      isAmend: false,
      prefill: {
        quotation_to: opp.opportunity_from || 'Customer',
        party_code: opp.party_code,
        party_name: opp.party_name,
        opportunity_no: opp.doc_no,
        contact_name: opp.contact_name || '',
        contact_email: opp.contact_email || '',
        contact_mobile: opp.contact_mobile || '',
        items: opp.items || [],
      },
    });
  };

  const openOppFromLead = (lead) => {
    setViewLead(null);
    setOppForm({ editDocNo: null, prefillLead: lead });
  };

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">CRM & Customers</h1>
        <p className="erp-module-subtitle">
          Manage leads, sales pipeline opportunities, quotations, follow-up activities, and customer accounts.
        </p>
      </div>

      {leadForm ? (
        <div className="erp-module-card" style={{ padding: '22px' }}>
          <CreateLead
            editDocNo={leadForm.editDocNo}
            onSaved={() => {
              setLeadForm(null);
              setActiveTabId('leads');
              bump();
            }}
            onCancel={() => setLeadForm(null)}
          />
        </div>
      ) : oppForm ? (
        <div className="erp-module-card" style={{ padding: '22px' }}>
          <CreateOpportunity
            editDocNo={oppForm.editDocNo}
            prefillLead={oppForm.prefillLead}
            onSaved={() => {
              setOppForm(null);
              setActiveTabId('opportunities');
              bump();
            }}
            onCancel={() => setOppForm(null)}
          />
        </div>
      ) : quoteForm ? (
        <div className="erp-module-card" style={{ padding: '22px' }}>
          <CreateQuotation
            editDocNo={quoteForm.editDocNo}
            isAmend={quoteForm.isAmend}
            prefill={quoteForm.prefill}
            onSaved={() => {
              setQuoteForm(null);
              setActiveTabId('quotations');
              bump();
            }}
            onCancel={() => setQuoteForm(null)}
          />
        </div>
      ) : (
        <div className="erp-module-card">
          <div role="tablist" aria-label="CRM Tabs" className="erp-tabs-bar">
            {CRM_TABS.map((tab) => {
              const isActive = tab.id === activeTabId;
              const Icon = tab.Icon;
              return (
                <button
                  key={tab.id}
                  id={`crm-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`crm-panel-${tab.id}`}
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
            id={`crm-panel-${activeTabId}`}
            aria-labelledby={`crm-tab-${activeTabId}`}
            style={{ padding: '20px' }}
          >
            {activeTabId === 'pipeline' && (
              <TabCrmDashboard
                refreshKey={refreshKey}
                onNewLead={() => setLeadForm({ editDocNo: null })}
                onNewOpportunity={() => setOppForm({ editDocNo: null, prefillLead: null })}
                onNewQuotation={() => setQuoteForm({ editDocNo: null, isAmend: false, prefill: null })}
                onGoTab={(t) => setActiveTabId(t)}
              />
            )}
            {activeTabId === 'leads' && (
              <TabLead
                refreshKey={refreshKey}
                onCreate={() => setLeadForm({ editDocNo: null })}
                onView={(docNo) => setViewLead(docNo)}
                onEdit={(docNo) => setLeadForm({ editDocNo: docNo })}
                onMakeOpportunity={openOppFromLead}
              />
            )}
            {activeTabId === 'opportunities' && (
              <TabOpportunity
                refreshKey={refreshKey}
                onCreate={() => setOppForm({ editDocNo: null, prefillLead: null })}
                onView={(docNo) => setViewOpp(docNo)}
                onEdit={(docNo) => setOppForm({ editDocNo: docNo, prefillLead: null })}
                onMakeQuotation={openQuoteFromOpp}
              />
            )}
            {activeTabId === 'quotations' && (
              <TabQuotation
                refreshKey={refreshKey}
                onCreate={() => setQuoteForm({ editDocNo: null, isAmend: false, prefill: null })}
                onView={(docNo) => setViewQuote(docNo)}
                onEdit={(docNo) => setQuoteForm({ editDocNo: docNo, isAmend: false, prefill: null })}
              />
            )}
            {activeTabId === 'activities' && (
              <TabCrmActivities
                refreshKey={refreshKey}
                onCreateActivity={() => setActivityModal({ refType: 'Lead', refNo: '', refName: '' })}
              />
            )}
            {activeTabId === 'customers' && <TabCustomer />}
            {activeTabId === 'setup' && <TabCrmSetup />}
          </div>
        </div>
      )}

      {viewLead && (
        <ViewLead
          docNo={viewLead}
          onClose={() => setViewLead(null)}
          onChanged={bump}
          onEdit={(docNo) => { setViewLead(null); setLeadForm({ editDocNo: docNo }); }}
          onMakeOpportunity={openOppFromLead}
          onMakeQuotation={openQuoteFromLead}
          onLogActivity={(refType, refNo, refName) => setActivityModal({ refType, refNo, refName })}
        />
      )}

      {viewOpp && (
        <ViewOpportunity
          docNo={viewOpp}
          onClose={() => setViewOpp(null)}
          onChanged={bump}
          onEdit={(docNo) => { setViewOpp(null); setOppForm({ editDocNo: docNo, prefillLead: null }); }}
          onMakeQuotation={openQuoteFromOpp}
          onLogActivity={(refType, refNo, refName) => setActivityModal({ refType, refNo, refName })}
        />
      )}

      {viewQuote && (
        <ViewQuotation
          docNo={viewQuote}
          onClose={() => setViewQuote(null)}
          onChanged={bump}
          onEdit={(docNo) => { setViewQuote(null); setQuoteForm({ editDocNo: docNo, isAmend: false, prefill: null }); }}
          onAmend={(docNo) => { setViewQuote(null); setQuoteForm({ editDocNo: docNo, isAmend: true, prefill: null }); }}
        />
      )}

      {activityModal && (
        <CreateActivity
          open
          defaultRefType={activityModal.refType}
          defaultRefNo={activityModal.refNo}
          defaultRefName={activityModal.refName}
          onSaved={() => {
            setActivityModal(null);
            bump();
          }}
          onClose={() => setActivityModal(null)}
        />
      )}
    </section>
  );
}

export default Customer;
