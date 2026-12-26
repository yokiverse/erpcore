import { useCallback, useEffect, useState } from 'react';
import { Lock, Unlock, Plus, RefreshCw, Save } from 'lucide-react';
import {
  ActionButton,
  CheckBox,
  FormSection,
  LabelDropdown,
  LabelTextBox,
  Modal,
} from '../../components/commonItems.tsx';
import {
  createFiscalPeriod,
  fetchAccountSettings,
  fetchBankAccounts,
  fetchChartOfAccounts,
  fetchFiscalPeriods,
  runBackfillGl,
  toggleFiscalPeriodStatus,
  updateAccountSettings,
} from '../../components/accounts.js';
import CreateBankAccount from '../create_forms/Create_Bank_Account.jsx';
import { usePermissions } from '../../components/permissions.js';
import { MONTHS, SETUP_GROUPS, STATUS_COLORS, fmtMoney } from '../accountsConstants.js';

export default function TabAccountsSetup() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateSetup = canCreate('accounts.setup');
  const canEditSetup = canEdit('accounts.setup');
  const canCreateBank = canCreate('accounts.banking');
  const canEditBank = canEdit('accounts.banking');
  const [settings, setSettings] = useState(null);
  const [allAccounts, setAllAccounts] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [newPeriod, setNewPeriod] = useState({ period_name: '', start_date: '', end_date: '' });
  const [bankModal, setBankModal] = useState(undefined);
  const [backfillResult, setBackfillResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    const [sRes, cRes, pRes, bRes] = await Promise.all([
      fetchAccountSettings(),
      fetchChartOfAccounts(),
      fetchFiscalPeriods(),
      fetchBankAccounts(),
    ]);
    if (sRes.ok) setSettings(sRes.data);
    if (cRes.ok) setAllAccounts(cRes.data?.results || []);
    if (pRes.ok) setPeriods(pRes.data?.results || []);
    if (bRes.ok) setBankAccounts(bRes.data?.results || []);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAccountSettings(),
      fetchChartOfAccounts(),
      fetchFiscalPeriods(),
      fetchBankAccounts(),
    ]).then(([sRes, cRes, pRes, bRes]) => {
      if (!active) return;
      if (sRes.ok) setSettings(sRes.data);
      if (cRes.ok) setAllAccounts(cRes.data?.results || []);
      if (pRes.ok) setPeriods(pRes.data?.results || []);
      if (bRes.ok) setBankAccounts(bRes.data?.results || []);
    });
    return () => {
      active = false;
    };
  }, []);

  const leafOptions = allAccounts
    .filter((a) => !a.is_group && !a.disabled)
    .map((a) => ({
      value: a.account_code,
      label: `${a.account_code} - ${a.account_name}`,
      subtitle: a.account_type || a.root_type,
    }));

  const handleSaveSettings = async () => {
    setError('');
    setMessage('');
    setSaving(true);
    const res = await updateAccountSettings(settings);
    setSaving(false);
    if (res.ok) {
      setSettings(res.data);
      setMessage('Account setup saved.');
    } else {
      setError(res.error);
    }
  };

  const handleAddPeriod = async (e) => {
    e.preventDefault();
    setError('');
    const res = await createFiscalPeriod(newPeriod);
    if (res.ok) {
      setNewPeriod({ period_name: '', start_date: '', end_date: '' });
      loadAll();
    } else {
      setError(res.error);
    }
  };

  const handleTogglePeriod = async (id) => {
    const res = await toggleFiscalPeriodStatus(id);
    if (res.ok) loadAll();
    else setError(res.error);
  };

  const handleBackfill = async (dryRun) => {
    setError('');
    const res = await runBackfillGl(dryRun);
    if (res.ok) {
      setBackfillResult(res.data);
      if (!dryRun) setMessage(`Synced ${res.data.total_documents} unposted voucher(s) to General Ledger.`);
    } else {
      setError(res.error);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {message && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', fontSize: '0.85rem' }}>
          {message}
        </div>
      )}
      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* Default Accounts Mapping */}
      {settings && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Default Accounts & Posting Controls</h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                Configure which ledger accounts receive automatic postings from Sales, Purchase, Inventory, Manufacturing, and Payroll.
              </p>
            </div>
            {canEditSetup && (
              <ActionButton variant="primary" size="md" disabled={saving} onClick={handleSaveSettings}>
                <Save size={15} /> {saving ? 'Saving...' : 'Save Setup'}
              </ActionButton>
            )}
          </div>

          <FormSection title="Posting Controls">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', alignItems: 'center' }}>
              <CheckBox
                label="Enable Perpetual Inventory GL Posting"
                checked={Boolean(settings.enable_perpetual_inventory)}
                onChange={(c) => setSettings((p) => ({ ...p, enable_perpetual_inventory: c ? 1 : 0 }))}
              />
              <CheckBox
                label="Auto-Post Payroll to General Ledger"
                checked={Boolean(settings.auto_post_payroll_gl)}
                onChange={(c) => setSettings((p) => ({ ...p, auto_post_payroll_gl: c ? 1 : 0 }))}
              />
              <CheckBox
                label="Auto-Sync Payments to Banking Ledger"
                checked={Boolean(settings.auto_sync_bank_transactions)}
                onChange={(c) => setSettings((p) => ({ ...p, auto_sync_bank_transactions: c ? 1 : 0 }))}
              />
              <LabelDropdown
                label="Fiscal Year Start Month"
                options={MONTHS}
                value={settings.fiscal_year_start_month}
                onChange={(val) => setSettings((p) => ({ ...p, fiscal_year_start_month: Number(val) || 4 }))}
              />
            </div>
          </FormSection>

          {SETUP_GROUPS.map((grp) => (
            <FormSection key={grp.title} title={grp.title}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                {grp.fields.map((f) => (
                  <LabelDropdown
                    key={f.key}
                    label={f.label}
                    options={leafOptions}
                    value={settings[f.key] || ''}
                    onChange={(val) => setSettings((p) => ({ ...p, [f.key]: val || '' }))}
                  />
                ))}
              </div>
            </FormSection>
          ))}
        </div>
      )}

      {/* Bank Accounts Registry */}
      <FormSection title="Bank & Cash Accounts">
        {canCreateBank && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
            <ActionButton variant="secondary" size="sm" onClick={() => setBankModal(null)}>
              <Plus size={14} /> Add Bank / Cash Account
            </ActionButton>
          </div>
        )}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '9px 10px' }}>Code</th>
                <th style={{ padding: '9px 10px' }}>Name</th>
                <th style={{ padding: '9px 10px' }}>Category</th>
                <th style={{ padding: '9px 10px' }}>Ledger Account</th>
                <th style={{ padding: '9px 10px', textAlign: 'right' }}>Book Balance</th>
                <th style={{ padding: '9px 10px', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {bankAccounts.map((b) => (
                <tr key={b.bank_code} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px 10px', fontWeight: 600 }}>{b.bank_code}</td>
                  <td style={{ padding: '8px 10px' }}>{b.bank_account_name}{b.is_default ? ' (Default)' : ''}</td>
                  <td style={{ padding: '8px 10px', color: '#64748b' }}>{b.account_category}</td>
                  <td style={{ padding: '8px 10px' }}>{b.gl_account_code}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600 }}>{fmtMoney(b.book_balance, b.currency)}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                    {canEditBank && <ActionButton size="sm" variant="secondary" onClick={() => setBankModal(b)}>Edit</ActionButton>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FormSection>

      {/* Fiscal Periods */}
      <FormSection title="Fiscal Periods" subtitle="Close past periods to prevent backdated postings.">
        {canCreateSetup && (
          <form onSubmit={handleAddPeriod} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', alignItems: 'end', marginBottom: '14px' }}>
            <LabelTextBox label="Period Name" required value={newPeriod.period_name} onChange={(e) => setNewPeriod((p) => ({ ...p, period_name: e.target.value }))} placeholder="e.g., FY 2027-28" />
            <LabelTextBox label="Start Date" required type="date" value={newPeriod.start_date} onChange={(e) => setNewPeriod((p) => ({ ...p, start_date: e.target.value }))} />
            <LabelTextBox label="End Date" required type="date" value={newPeriod.end_date} onChange={(e) => setNewPeriod((p) => ({ ...p, end_date: e.target.value }))} />
            <ActionButton type="submit" variant="secondary" size="md"><Plus size={14} /> Add Period</ActionButton>
          </form>
        )}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '9px 10px' }}>Period</th>
                <th style={{ padding: '9px 10px' }}>Start</th>
                <th style={{ padding: '9px 10px' }}>End</th>
                <th style={{ padding: '9px 10px' }}>Status</th>
                <th style={{ padding: '9px 10px', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => {
                const badge = STATUS_COLORS[p.status] || STATUS_COLORS.Open;
                return (
                  <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 600 }}>{p.period_name}</td>
                    <td style={{ padding: '8px 10px' }}>{p.start_date}</td>
                    <td style={{ padding: '8px 10px' }}>{p.end_date}</td>
                    <td style={{ padding: '8px 10px' }}>
                      <span style={{ padding: '3px 9px', borderRadius: 6, fontSize: '0.75rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>
                        {p.status}
                      </span>
                    </td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                      {canEditSetup && (
                        <ActionButton size="sm" variant="secondary" onClick={() => handleTogglePeriod(p.id)}>
                          {p.status === 'Open' ? <><Lock size={13} /> Close</> : <><Unlock size={13} /> Re-open</>}
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </FormSection>

      {/* Sync Existing Transactions */}
      <FormSection title="Sync Existing Transactions" subtitle="Safely check and post any earlier submitted vouchers that have not yet been recorded in the General Ledger.">
        {canEditSetup && (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <ActionButton variant="secondary" size="sm" onClick={() => handleBackfill(true)}>
              <RefreshCw size={14} /> Preview Unposted
            </ActionButton>
            <ActionButton variant="primary" size="sm" onClick={() => handleBackfill(false)}>
              Post Missing Entries
            </ActionButton>
          </div>
        )}
        {backfillResult && (
          <div style={{ marginTop: '12px', padding: '12px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.83rem' }}>
            <strong>{backfillResult.dry_run ? 'Preview Result' : 'Sync Complete'}</strong>: {backfillResult.total_documents} document(s) — Sales Invoices: {backfillResult.sales_invoices}, Sales Payments: {backfillResult.sales_payments}, Deliveries: {backfillResult.sales_deliveries}, Purchase Invoices: {backfillResult.purchase_invoices}, Purchase Payments: {backfillResult.purchase_payments}, Receipts: {backfillResult.purchase_receipts}, Salary Slips: {backfillResult.salary_slips}.
          </div>
        )}
      </FormSection>

      {bankModal !== undefined && (
        <Modal
          open
          onClose={() => setBankModal(undefined)}
          title={bankModal ? `Edit ${bankModal.bank_code}` : 'Add Bank / Cash Account'}
          size="md"
        >
          <CreateBankAccount
            editBank={bankModal}
            glAccounts={allAccounts}
            onSaved={() => {
              setBankModal(undefined);
              loadAll();
            }}
            onCancel={() => setBankModal(undefined)}
          />
        </Modal>
      )}
    </div>
  );
}
