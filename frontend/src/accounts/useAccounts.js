import { useCallback, useEffect, useState } from 'react';
import { fetchBankAccounts, fetchChartOfAccounts } from '../components/accounts.js';

export function useAccounts({ includeGroups = false } = {}) {
  const [accounts, setAccounts] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    const [coaRes, bankRes] = await Promise.all([
      fetchChartOfAccounts(),
      fetchBankAccounts(),
    ]);
    if (coaRes.ok) {
      const list = coaRes.data?.results || [];
      setAccounts(includeGroups ? list : list.filter((a) => !a.is_group && !a.disabled));
    }
    if (bankRes.ok) {
      setBankAccounts(bankRes.data?.results || []);
    }
    setLoading(false);
  }, [includeGroups]);

  useEffect(() => {
    let active = true;
    Promise.all([fetchChartOfAccounts(), fetchBankAccounts()]).then(([coaRes, bankRes]) => {
      if (!active) return;
      if (coaRes.ok) {
        const list = coaRes.data?.results || [];
        setAccounts(includeGroups ? list : list.filter((a) => !a.is_group && !a.disabled));
      }
      if (bankRes.ok) {
        setBankAccounts(bankRes.data?.results || []);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [includeGroups]);

  const accountOptions = accounts.map((a) => ({
    value: a.account_code,
    label: `${a.account_code} - ${a.account_name}`,
    subtitle: a.account_type || a.root_type,
  }));

  const bankOptions = bankAccounts
    .filter((b) => !b.disabled)
    .map((b) => ({
      value: b.bank_code,
      label: `${b.bank_account_name} (${b.gl_account_code})`,
      subtitle: `${b.account_category}${b.bank_name ? ` · ${b.bank_name}` : ''}`,
      glAccountCode: b.gl_account_code,
    }));

  return { accounts, bankAccounts, accountOptions, bankOptions, loading, reload };
}
