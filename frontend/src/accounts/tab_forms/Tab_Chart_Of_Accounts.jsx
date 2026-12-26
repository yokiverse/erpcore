import { useCallback, useEffect, useState } from 'react';
import { Folder, FileText, Pencil, Plus } from 'lucide-react';
import { ActionButton, Modal } from '../../components/commonItems.tsx';
import { fetchChartOfAccounts } from '../../components/accounts.js';
import { usePermissions } from '../../components/permissions.js';
import CreateAccount from '../create_forms/Create_Account.jsx';
import { fmtMoney } from '../accountsConstants.js';

function buildOrderedTree(accounts) {
  const byParent = {};
  for (const a of accounts) {
    const key = a.parent_code || '__ROOT__';
    if (!byParent[key]) byParent[key] = [];
    byParent[key].push(a);
  }
  const flat = [];
  const walk = (parentKey, depth) => {
    const kids = (byParent[parentKey] || []).sort((x, y) => x.account_code.localeCompare(y.account_code));
    for (const k of kids) {
      flat.push({ ...k, depth });
      walk(k.account_code, depth + 1);
    }
  };
  walk('__ROOT__', 0);
  return flat;
}

export default function TabChartOfAccounts() {
  const { canCreate, canEdit } = usePermissions();
  const canCreateDoc = canCreate('accounts.coa');
  const canEditDoc = canEdit('accounts.coa');
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalAccount, setModalAccount] = useState(undefined); // undefined = closed, null = create, obj = edit

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchChartOfAccounts();
    if (res.ok) setAccounts(res.data?.results || []);
    else setError(res.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchChartOfAccounts().then((res) => {
      if (!active) return;
      if (res.ok) setAccounts(res.data?.results || []);
      else setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const ordered = buildOrderedTree(accounts);
  const groupAccounts = accounts.filter((a) => a.is_group);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Chart of Accounts</h3>
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            Hierarchical tree of Asset, Liability, Equity, Income, and Expense accounts with live balances.
          </p>
        </div>
        {canCreateDoc && (
          <ActionButton variant="primary" size="md" onClick={() => setModalAccount(null)}>
            <Plus size={15} /> New Account
          </ActionButton>
        )}
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', minWidth: '680px' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
              <th style={{ padding: '11px 12px' }}>Account</th>
              <th style={{ padding: '11px 12px' }}>Root Type</th>
              <th style={{ padding: '11px 12px' }}>Account Type</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Balance</th>
              <th style={{ padding: '11px 12px', textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>Loading accounts...</td></tr>
            ) : (
              ordered.map((a) => (
                <tr key={a.account_code} style={{ borderBottom: '1px solid #f1f5f9', background: a.is_group ? '#f8fafc' : 'transparent' }}>
                  <td style={{ padding: '8px 12px', paddingLeft: `${12 + a.depth * 22}px` }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: a.is_group ? 700 : 500, color: a.disabled ? '#94a3b8' : '#0f172a' }}>
                      {a.is_group ? <Folder size={15} color="#4f46e5" /> : <FileText size={14} color="#64748b" />}
                      {a.account_code} - {a.account_name}
                    </span>
                  </td>
                  <td style={{ padding: '8px 12px', color: '#475569' }}>{a.root_type}</td>
                  <td style={{ padding: '8px 12px', color: '#64748b' }}>{a.is_group ? 'Group' : a.account_type || 'General'}</td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: a.is_group ? 400 : 600 }}>
                    {a.is_group ? '—' : fmtMoney(a.balance, a.currency)}
                  </td>
                  <td style={{ padding: '8px 12px', textAlign: 'right' }}>
                    {canEditDoc && (
                      <ActionButton size="sm" variant="secondary" onClick={() => setModalAccount(a)}>
                        <Pencil size={13} />
                      </ActionButton>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalAccount !== undefined && (
        <Modal
          open
          onClose={() => setModalAccount(undefined)}
          title={modalAccount ? `Edit Account ${modalAccount.account_code}` : 'New Account'}
          size="md"
        >
          <CreateAccount
            editAccount={modalAccount}
            groupAccounts={groupAccounts}
            onSaved={() => {
              setModalAccount(undefined);
              load();
            }}
            onCancel={() => setModalAccount(undefined)}
          />
        </Modal>
      )}
    </div>
  );
}
