import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ExternalLink } from 'lucide-react';
import {
  ActionButton,
  FormHeader,
  FormSection,
  LabelDropdown,
  LabelTextArea,
  LabelTextBox,
} from '../../components/commonItems.tsx';
import {
  amendBankTransaction,
  createBankTransaction,
  fetchBankTransactionDetail,
  updateBankTransaction,
} from '../../components/accounts.js';
import { navigate } from '../../route.js';
import { useAccounts } from '../useAccounts.js';
import {
  BANK_PAYMENT_MODES,
  CREDIT_SUB_TYPES,
  DEPOSIT_SUB_TYPES,
  PARTY_TYPES,
  todayIso,
} from '../accountsConstants.js';

export default function CreateBankTransaction({
  initialTxnType = 'Bank Deposit',
  initialBankCode = '',
  editDocNo = null,
  isAmend = false,
  onSaved,
  onCancel,
}) {
  const { accountOptions, bankOptions } = useAccounts();
  const [txnType, setTxnType] = useState(initialTxnType);
  const [subType, setSubType] = useState('Direct');
  const [bankCode, setBankCode] = useState(initialBankCode);
  const [counterBankCode, setCounterBankCode] = useState('');
  const [counterAccountCode, setCounterAccountCode] = useState('');
  const [postingDate, setPostingDate] = useState(todayIso());
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('Bank Transfer');
  const [referenceNo, setReferenceNo] = useState('');
  const [referenceDate, setReferenceDate] = useState('');
  const [partyType, setPartyType] = useState('');
  const [partyCode, setPartyCode] = useState('');
  const [partyName, setPartyName] = useState('');
  const [remarks, setRemarks] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [loading, setLoading] = useState(Boolean(editDocNo));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchBankTransactionDetail(editDocNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const d = res.data;
        setTxnType(d.txn_type || 'Bank Deposit');
        setSubType(d.sub_type || 'Direct');
        setBankCode(d.bank_account_code || '');
        setCounterBankCode(d.counter_bank_code || '');
        setCounterAccountCode(d.counter_account_code || '');
        setPostingDate(d.posting_date || todayIso());
        setAmount(String(d.amount || ''));
        setPaymentMode(d.payment_mode || 'Bank Transfer');
        setReferenceNo(d.reference_no || '');
        setReferenceDate(d.reference_date || '');
        setPartyType(d.party_type || '');
        setPartyCode(d.party_code || '');
        setPartyName(d.party_name || '');
        setRemarks(d.remarks || '');
      } else {
        setError(res.error || 'Failed to load bank entry.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [editDocNo]);

  const effectiveBankCode = bankCode || bankOptions[0]?.value || '';
  const isDeposit = txnType === 'Bank Deposit';
  const subTypeOptions = isDeposit ? DEPOSIT_SUB_TYPES : CREDIT_SUB_TYPES;
  const isTransfer = subType === 'Transfer';

  const handleSave = async (status) => {
    setError('');
    if (!effectiveBankCode) {
      setError('Select a Bank / Cash Account.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setError('Amount must be greater than 0.');
      return;
    }
    const payload = {
      txn_type: txnType,
      sub_type: subType,
      bank_account_code: effectiveBankCode,
      counter_bank_code: isTransfer ? counterBankCode : '',
      counter_account_code: isTransfer ? '' : counterAccountCode,
      posting_date: postingDate,
      amount,
      payment_mode: paymentMode,
      reference_no: referenceNo,
      reference_date: referenceDate || null,
      party_type: partyType,
      party_code: partyCode,
      party_name: partyName,
      remarks,
      status,
      cancel_reason: cancelReason,
    };
    setSaving(true);
    let res;
    if (isAmend && editDocNo) {
      res = await amendBankTransaction(editDocNo, payload);
    } else if (editDocNo) {
      res = await updateBankTransaction(editDocNo, payload);
    } else {
      res = await createBankTransaction(payload);
    }
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved?.(res.data);
  };

  if (loading) {
    return <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>Loading bank entry...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <FormHeader
        title={isAmend ? `Revise ${editDocNo}` : editDocNo ? `Edit ${editDocNo}` : `New ${txnType}`}
        subtitle={
          isDeposit
            ? 'Record money deposited into your bank or cash account.'
            : 'Record money paid out, transferred, or deducted from your bank or cash account.'
        }
        onBack={onCancel}
      />

      {/* Toggle Deposit / Credit */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '4px', borderRadius: 8, gap: '4px' }}>
          <button
            type="button"
            onClick={() => {
              setTxnType('Bank Deposit');
              setSubType('Direct');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 14px',
              borderRadius: 6,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.84rem',
              background: isDeposit ? '#047857' : 'transparent',
              color: isDeposit ? '#ffffff' : '#475569',
            }}
          >
            <ArrowDownLeft size={15} /> Bank Deposit (Money In)
          </button>
          <button
            type="button"
            onClick={() => {
              setTxnType('Bank Credit');
              setSubType('Direct');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 14px',
              borderRadius: 6,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.84rem',
              background: !isDeposit ? '#b91c1c' : 'transparent',
              color: !isDeposit ? '#ffffff' : '#475569',
            }}
          >
            <ArrowUpRight size={15} /> Bank Credit (Money Out)
          </button>
        </div>

        {(subType === 'Customer Payment' || subType === 'Supplier Payment') && (
          <ActionButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => navigate(subType === 'Customer Payment' ? '/sales' : '/purchase')}
          >
            <ExternalLink size={14} /> Open {subType === 'Customer Payment' ? 'Sales Payments' : 'Purchase Payments'}
          </ActionButton>
        )}
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <FormSection title="Transaction Details">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
          <LabelDropdown
            label="Bank / Cash Account"
            required
            options={bankOptions}
            value={effectiveBankCode}
            onChange={(val) => setBankCode(val || '')}
          />
          <LabelDropdown
            label="Entry Purpose"
            required
            options={subTypeOptions}
            value={subType}
            onChange={(val) => {
              setSubType(val || 'Direct');
              if (val === 'Bank Charge') setCounterAccountCode('5690');
              else if (val === 'Interest') setCounterAccountCode('4410');
            }}
          />
          {isTransfer ? (
            <LabelDropdown
              label={isDeposit ? 'From Bank / Cash Account' : 'To Bank / Cash Account'}
              required
              options={bankOptions.filter((b) => b.value !== effectiveBankCode)}
              value={counterBankCode}
              onChange={(val) => setCounterBankCode(val || '')}
            />
          ) : (
            <LabelDropdown
              label={isDeposit ? 'Source Account (Credit)' : 'Expense / Target Account (Debit)'}
              required
              options={accountOptions}
              value={counterAccountCode}
              onChange={(val) => setCounterAccountCode(val || '')}
              placeholder="Select offset account..."
            />
          )}
          <LabelTextBox
            label="Amount"
            required
            type="number"
            step="0.01"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
          />
          <LabelTextBox
            label="Posting Date"
            required
            type="date"
            value={postingDate}
            onChange={(e) => setPostingDate(e.target.value)}
          />
          <LabelDropdown
            label="Payment Mode"
            options={BANK_PAYMENT_MODES}
            value={paymentMode}
            onChange={(val) => setPaymentMode(val || 'Bank Transfer')}
          />
          <LabelTextBox
            label="Reference / UTR / Cheque No."
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
          />
          <LabelTextBox
            label="Reference Date"
            type="date"
            value={referenceDate}
            onChange={(e) => setReferenceDate(e.target.value)}
          />
          <LabelDropdown
            label="Party Type (Optional)"
            options={PARTY_TYPES}
            value={partyType}
            onChange={(val) => setPartyType(val || '')}
          />
          <LabelTextBox
            label="Party Name (Optional)"
            value={partyName}
            onChange={(e) => setPartyName(e.target.value)}
          />
          {isAmend && (
            <LabelTextBox
              label="Revision Reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          )}
        </div>
      </FormSection>

      <FormSection title="Notes">
        <LabelTextArea
          label="Remarks"
          rows={2}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Optional bank memo or narration..."
        />
      </FormSection>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
        <ActionButton type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </ActionButton>
        <ActionButton type="button" variant="secondary" disabled={saving} onClick={() => handleSave('Draft')}>
          Save Draft
        </ActionButton>
        <ActionButton type="button" variant="primary" disabled={saving} onClick={() => handleSave('Submitted')}>
          {saving ? 'Posting...' : isAmend ? 'Cancel & Post Revision' : `Submit ${txnType}`}
        </ActionButton>
      </div>
    </div>
  );
}
