import { useState } from 'react';
import {
  ActionButton,
  CheckBox,
  LabelDropdown,
  LabelTextArea,
  LabelTextBox,
} from '../../components/commonItems.tsx';
import { createAccount, updateAccount } from '../../components/accounts.js';
import { ACCOUNT_TYPES, ROOT_TYPES } from '../accountsConstants.js';

export default function CreateAccount({ editAccount = null, groupAccounts = [], onSaved, onCancel }) {
  const isEdit = Boolean(editAccount?.account_code);
  const [form, setForm] = useState({
    account_code: editAccount?.account_code || '',
    account_name: editAccount?.account_name || '',
    parent_code: editAccount?.parent_code || '',
    root_type: editAccount?.root_type || 'Expense',
    account_type: editAccount?.account_type || '',
    is_group: Boolean(editAccount?.is_group),
    currency: editAccount?.currency || 'INR',
    disabled: Boolean(editAccount?.disabled),
    description: editAccount?.description || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parentOptions = [
    { value: '', label: 'None (Root Level)' },
    ...groupAccounts
      .filter((a) => a.account_code !== form.account_code)
      .map((a) => ({
        value: a.account_code,
        label: `${a.account_code} - ${a.account_name}`,
        subtitle: a.root_type,
      })),
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    const res = isEdit
      ? await updateAccount(editAccount.account_code, form)
      : await createAccount(form);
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
          value={form.account_code}
          onChange={(e) => setForm((p) => ({ ...p, account_code: e.target.value }))}
          placeholder="e.g., 5810"
        />
        <LabelTextBox
          label="Account Name"
          required
          value={form.account_name}
          onChange={(e) => setForm((p) => ({ ...p, account_name: e.target.value }))}
          placeholder="e.g., Travel & Conveyance"
        />
        <LabelDropdown
          label="Root Type"
          required
          disabled={isEdit}
          options={ROOT_TYPES}
          value={form.root_type}
          onChange={(val) => setForm((p) => ({ ...p, root_type: val || 'Expense' }))}
        />
        <LabelDropdown
          label="Parent Group"
          options={parentOptions}
          value={form.parent_code}
          onChange={(val) => setForm((p) => ({ ...p, parent_code: val || '' }))}
          placeholder="Select parent group..."
        />
        <LabelDropdown
          label="Account Type"
          options={ACCOUNT_TYPES}
          value={form.account_type}
          onChange={(val) => setForm((p) => ({ ...p, account_type: val || '' }))}
        />
        <LabelTextBox
          label="Currency"
          value={form.currency}
          onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
          placeholder="INR"
        />
      </div>

      <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
        <CheckBox
          label="Is Group Account (Folder only — cannot post transactions directly)"
          checked={form.is_group}
          onChange={(checked) => setForm((p) => ({ ...p, is_group: checked }))}
        />
        {isEdit && (
          <CheckBox
            label="Disabled"
            checked={form.disabled}
            onChange={(checked) => setForm((p) => ({ ...p, disabled: checked }))}
          />
        )}
      </div>

      <LabelTextArea
        label="Description"
        rows={2}
        value={form.description}
        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
        placeholder="Optional notes on how this account is used..."
      />

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '8px', borderTop: '1px solid #e2e8f0' }}>
        <ActionButton type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </ActionButton>
        <ActionButton type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving...' : isEdit ? 'Update Account' : 'Create Account'}
        </ActionButton>
      </div>
    </form>
  );
}
