import apiClient from './apiClient.js';

const enc = (val) =>
  String(val ?? '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');

function extractError(err, fallbackMsg) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (typeof err?.response?.data === 'string' && err.response.data.trim()) {
    return err.response.data;
  }
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Ensure Django and MySQL are running.';
  }
  return err?.message || fallbackMsg || 'Unexpected server error.';
}

async function request(promise, fallbackMsg) {
  try {
    const res = await promise;
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err, fallbackMsg) };
  }
}

// Accounts Setup & Fiscal Periods
export const fetchAccountSettings = () =>
  request(apiClient.get('/accounts/settings/'), 'Failed to load account settings.');

export const updateAccountSettings = (payload) =>
  request(apiClient.put('/accounts/settings/', payload), 'Failed to save account settings.');

export const fetchFiscalPeriods = () =>
  request(apiClient.get('/accounts/fiscal-periods/'), 'Failed to load fiscal periods.');

export const createFiscalPeriod = (payload) =>
  request(apiClient.post('/accounts/fiscal-periods/', payload), 'Failed to create fiscal period.');

export const toggleFiscalPeriodStatus = (id) =>
  request(apiClient.post(`/accounts/fiscal-periods/${id}/toggle-status/`), 'Failed to update period status.');

// Chart of Accounts
export const fetchChartOfAccounts = () =>
  request(apiClient.get('/accounts/coa/'), 'Failed to load Chart of Accounts.');

export const createAccount = (payload) =>
  request(apiClient.post('/accounts/coa/', payload), 'Failed to create account.');

export const updateAccount = (accountCode, payload) =>
  request(apiClient.put(`/accounts/coa/${enc(accountCode)}/`, payload), 'Failed to update account.');

// General Ledger & Backfill
export const fetchGlEntries = (params = {}) =>
  request(apiClient.get('/accounts/gl-entries/', { params }), 'Failed to load General Ledger.');

export const runBackfillGl = (dryRun = true) =>
  request(apiClient.post('/accounts/backfill-gl/', { dry_run: dryRun }), 'Failed to run GL backfill.');

// Journal Entries
export const fetchJournalEntries = () =>
  request(apiClient.get('/accounts/journal-entries/'), 'Failed to load Journal Entries.');

export const fetchJournalEntryDetail = (docNo) =>
  request(apiClient.get(`/accounts/journal-entries/${enc(docNo)}/`), 'Failed to load Journal Entry.');

export const createJournalEntry = (payload) =>
  request(apiClient.post('/accounts/journal-entries/', payload), 'Failed to save Journal Entry.');

export const updateJournalEntry = (docNo, payload) =>
  request(apiClient.put(`/accounts/journal-entries/${enc(docNo)}/`, payload), 'Failed to update Journal Entry.');

export const amendJournalEntry = (docNo, payload) =>
  request(apiClient.post(`/accounts/journal-entries/${enc(docNo)}/amend/`, payload), 'Failed to revise Journal Entry.');

// Banking (Bank Accounts + Deposits & Credits)
export const fetchBankAccounts = () =>
  request(apiClient.get('/accounts/bank-accounts/'), 'Failed to load bank accounts.');

export const createBankAccount = (payload) =>
  request(apiClient.post('/accounts/bank-accounts/', payload), 'Failed to create bank account.');

export const updateBankAccount = (bankCode, payload) =>
  request(apiClient.put(`/accounts/bank-accounts/${enc(bankCode)}/`, payload), 'Failed to update bank account.');

export const fetchBankTransactions = (params = {}) =>
  request(apiClient.get('/accounts/bank-transactions/', { params }), 'Failed to load bank transactions.');

export const fetchBankTransactionDetail = (docNo) =>
  request(apiClient.get(`/accounts/bank-transactions/${enc(docNo)}/`), 'Failed to load bank transaction.');

export const createBankTransaction = (payload) =>
  request(apiClient.post('/accounts/bank-transactions/', payload), 'Failed to save bank transaction.');

export const updateBankTransaction = (docNo, payload) =>
  request(apiClient.put(`/accounts/bank-transactions/${enc(docNo)}/`, payload), 'Failed to update bank transaction.');

export const amendBankTransaction = (docNo, payload) =>
  request(apiClient.post(`/accounts/bank-transactions/${enc(docNo)}/amend/`, payload), 'Failed to revise bank transaction.');

export const toggleReconcileBankTransaction = (docNo, reconciledDate) =>
  request(
    apiClient.post(`/accounts/bank-transactions/${enc(docNo)}/reconcile/`, {
      reconciled_date: reconciledDate,
    }),
    'Failed to update reconciliation status.'
  );

// Financial Reports
export const fetchTrialBalance = (params = {}) =>
  request(apiClient.get('/accounts/reports/trial-balance/', { params }), 'Failed to load Trial Balance.');

export const fetchProfitAndLoss = (params = {}) =>
  request(apiClient.get('/accounts/reports/profit-and-loss/', { params }), 'Failed to load Profit & Loss.');

export const fetchBalanceSheet = (params = {}) =>
  request(apiClient.get('/accounts/reports/balance-sheet/', { params }), 'Failed to load Balance Sheet.');
