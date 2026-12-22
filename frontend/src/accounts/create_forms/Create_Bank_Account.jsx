import { useState } from 'react';
import {
  ActionButton,
  CheckBox,
  LabelDropdown,
  LabelTextBox,
} from '../../components/commonItems.tsx';
import { createBankAccount, updateBankAccount } from '../../components/accounts.js';

const CATEGORY_OPTIONS = [
  { value: 'Bank', label: 'Bank Account' },
  { value: 'Cash', label: 'Cash Account' },
];

export default function CreateBankAccount({ editBank = null, glAccounts = [], onSaved, onCancel }) {
  const isEdit = Boolean(editBank?.bank_code);
  const [form, setForm] = useState({
    bank_code: editBank?.bank_code || '',
    bank_account_name: editBank?.bank_account_name || '',
    gl_account_code: editBank?.gl_account_code || '',
    account_category: editBank?.account_category || 'Bank',
    bank_name: editBank?.bank_name || '',
    account_number: editBank?.account_number || '',
    ifsc_swift: editBank?.ifsc_swift || '',
    branch: editBank?.branch || '',
    currency: editBank?.currency || 'INR',
    opening_balance: editBank?.opening_balance || '0.00',
    is_default: Boolean(editBank?.is_default),
    disabled: Boolean(editBank?.disabled),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const cashBankOptions = glAccounts
    .filter((a) => !a.is_group && (a.account_type === 'Bank' || a.account_type === 'Cash' || a.root_type === 'Asset'))
    .map((a) => ({
      value: a.account_code,
      label: `${a.account_code} - ${a.account_name}`,
      subtitle: a.account_type || a.root_type,
    }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const res = isEdit
      ? await updateBankAccount(editBank.bank_code, form)
      : await createBankAccount(form);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved?.(res.data);
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
        <LabelTextBox
          label="Account Code"
          required
          disabled={isEdit}
          value={form.bank_code}
          onChange={(e) => setForm((p) => ({ ...p, bank_code: e.target.value.toUpperCase() }))}
          placeholder="e.g., BANK-ICICI"
        />
        <LabelTextBox
          label="Display Name"
          required
          value={form.bank_account_name}
          onChange={(e) => setForm((p) => ({ ...p, bank_account_name: e.target.value }))}
          placeholder="e.g., ICICI Current Account"
        />
        <LabelDropdown
          label="Category"
          options={CATEGORY_OPTIONS}
          value={form.account_category}
          onChange={(val) => setForm((p) => ({ ...p, account_category: val || 'Bank' }))}
        />
        <LabelDropdown
          label="Linked Ledger Account"
          required
          disabled={isEdit}
          options={cashBankOptions}
          value={form.gl_account_code}
          onChange={(val) => setForm((p) => ({ ...p, gl_account_code: val || '' }))}
          placeholder="Select Cash/Bank GL account..."
        />
        <LabelTextBox
          label="Bank Name"
          value={form.bank_name}
          onChange={(e) => setForm((p) => ({ ...p, bank_name: e.target.value }))}
          placeholder="e.g., ICICI Bank"
        />
        <LabelTextBox
          label="Account Number"
          value={form.account_number}
          onChange={(e) => setForm((p) => ({ ...p, account_number: e.target.value }))}
          placeholder="Optional"
        />
        <LabelTextBox
          label="IFSC / SWIFT"
          value={form.ifsc_swift}
          onChange={(e) => setForm((p) => ({ ...p, ifsc_swift: e.target.value }))}
          placeholder="Optional"
        />
        <LabelTextBox
          label="Branch"
          value={form.branch}
          onChange={(e) => setForm((p) => ({ ...p, branch: e.target.value }))}
          placeholder="Optional"
        />
        <LabelTextBox
          label="Opening Balance"
          type="number"
          step="0.01"
          value={form.opening_balance}
          onChange={(e) => setForm((p) => ({ ...p, opening_balance: e.target.value }))}
        />
        <LabelTextBox
          label="Currency"
          value={form.currency}
          onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
        />
      </div>

      <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
        <CheckBox
          label="Set as Default Bank / Cash Account"
          checked={form.is_default}
          onChange={(checked) => setForm((p) => ({ ...p, is_default: checked }))}
        />
        {isEdit && (
          <CheckBox
            label="Disabled"
            checked={form.disabled}
            onChange={(checked) => setForm((p) => ({ ...p, disabled: checked }))}
          />
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '8px', borderTop: '1px solid #e2e8f0' }}>
        <ActionButton type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </ActionButton>
        <ActionButton type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving...' : isEdit ? 'Update Bank Account' : 'Add Bank Account'}
        </ActionButton>
      </div>
    </form>
  );
}
