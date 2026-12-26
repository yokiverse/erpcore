import { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  UserPlus,
  TrendingUp,
  FileText,
  PhoneCall,
  Users,
  Settings2,
} from 'lucide-react';
import { usePermissions } from '../components/permissions.js';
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
  { id: 'pipeline', label: 'Pipeline', resourceKey: 'crm.pipeline', Icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', resourceKey: 'crm.leads', Icon: UserPlus },
  { id: 'opportunities', label: 'Opportunities', resourceKey: 'crm.opportunities', Icon: TrendingUp },
  { id: 'quotations', label: 'Quotations', resourceKey: 'crm.quotations', Icon: FileText },
  { id: 'activities', label: 'Activities', resourceKey: 'crm.activities', Icon: PhoneCall },
  { id: 'customers', label: 'Customers', resourceKey: 'crm.customers', Icon: Users },
  { id: 'setup', label: 'Setup', resourceKey: 'crm.setup', Icon: Settings2 },
];

export function Customer({ defaultTab = 'pipeline' }) {
  const { canRead, canCreate, canEdit } = usePermissions();
  const canEditLead = canEdit('crm.leads');
  const canEditOpp = canEdit('crm.opportunities');
  const canEditQuote = canEdit('crm.quotations');
  const canCreateOpp = canCreate('crm.opportunities');
  const canCreateQuote = canCreate('crm.quotations');
  const canCreateAct = canCreate('crm.activities');
  const visibleTabs = useMemo(
    () => CRM_TABS.filter((t) => canRead(t.resourceKey)),
    [canRead]
  );

  const [activeTabId, setActiveTabId] = useState(
    CRM_TABS.some((t) => t.id === defaultTab) ? defaultTab : 'pipeline'
  );
  const effectiveTabId = visibleTabs.some((t) => t.id === activeTabId)
    ? activeTabId
    : visibleTabs[0]?.id || '';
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
            {visibleTabs.map((tab) => {
              const isActive = tab.id === effectiveTabId;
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
            id={`crm-panel-${effectiveTabId}`}
            aria-labelledby={`crm-tab-${effectiveTabId}`}
            style={{ padding: '20px' }}
          >
            {effectiveTabId === 'pipeline' && (
              <TabCrmDashboard
                refreshKey={refreshKey}
                onNewLead={() => setLeadForm({ editDocNo: null })}
                onNewOpportunity={() => setOppForm({ editDocNo: null, prefillLead: null })}
                onNewQuotation={() => setQuoteForm({ editDocNo: null, isAmend: false, prefill: null })}
                onGoTab={(t) => setActiveTabId(t)}
              />
            )}
            {effectiveTabId === 'leads' && (
              <TabLead
                refreshKey={refreshKey}
                onCreate={() => setLeadForm({ editDocNo: null })}
                onView={(docNo) => setViewLead(docNo)}
                onEdit={(docNo) => setLeadForm({ editDocNo: docNo })}
                onMakeOpportunity={openOppFromLead}
              />
            )}
            {effectiveTabId === 'opportunities' && (
              <TabOpportunity
                refreshKey={refreshKey}
                onCreate={() => setOppForm({ editDocNo: null, prefillLead: null })}
                onView={(docNo) => setViewOpp(docNo)}
                onEdit={(docNo) => setOppForm({ editDocNo: docNo, prefillLead: null })}
                onMakeQuotation={openQuoteFromOpp}
              />
            )}
            {effectiveTabId === 'quotations' && (
              <TabQuotation
                refreshKey={refreshKey}
                onCreate={() => setQuoteForm({ editDocNo: null, isAmend: false, prefill: null })}
                onView={(docNo) => setViewQuote(docNo)}
                onEdit={(docNo) => setQuoteForm({ editDocNo: docNo, isAmend: false, prefill: null })}
              />
            )}
            {effectiveTabId === 'activities' && (
              <TabCrmActivities
                refreshKey={refreshKey}
                onCreateActivity={() => setActivityModal({ refType: 'Lead', refNo: '', refName: '' })}
              />
            )}
            {effectiveTabId === 'customers' && <TabCustomer />}
            {effectiveTabId === 'setup' && <TabCrmSetup />}
            {!effectiveTabId && (
              <div className="erp-empty-workspace">No CRM & Customers tabs are accessible for your account.</div>
            )}
          </div>
        </div>
      )}

      {viewLead && (
        <ViewLead
          docNo={viewLead}
          onClose={() => setViewLead(null)}
          onChanged={bump}
          onEdit={canEditLead ? (docNo) => { setViewLead(null); setLeadForm({ editDocNo: docNo }); } : undefined}
          onMakeOpportunity={canCreateOpp ? openOppFromLead : undefined}
          onMakeQuotation={canCreateQuote ? openQuoteFromLead : undefined}
          onLogActivity={canCreateAct ? (refType, refNo, refName) => setActivityModal({ refType, refNo, refName }) : undefined}
        />
      )}

      {viewOpp && (
        <ViewOpportunity
          docNo={viewOpp}
          onClose={() => setViewOpp(null)}
          onChanged={bump}
          onEdit={canEditOpp ? (docNo) => { setViewOpp(null); setOppForm({ editDocNo: docNo, prefillLead: null }); } : undefined}
          onMakeQuotation={canCreateQuote ? openQuoteFromOpp : undefined}
          onLogActivity={canCreateAct ? (refType, refNo, refName) => setActivityModal({ refType, refNo, refName }) : undefined}
        />
      )}

      {viewQuote && (
        <ViewQuotation
          docNo={viewQuote}
          onClose={() => setViewQuote(null)}
          onChanged={bump}
          onEdit={canEditQuote ? (docNo) => { setViewQuote(null); setQuoteForm({ editDocNo: docNo, isAmend: false, prefill: null }); } : undefined}
          onAmend={canEditQuote ? (docNo) => { setViewQuote(null); setQuoteForm({ editDocNo: docNo, isAmend: true, prefill: null }); } : undefined}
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
