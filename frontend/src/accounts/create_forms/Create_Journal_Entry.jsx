import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  ActionButton,
  FormHeader,
  FormSection,
  LabelDropdown,
  LabelTextArea,
  LabelTextBox,
  SearchableDropdown,
  TextBox,
} from '../../components/commonItems.tsx';
import {
  amendJournalEntry,
  createJournalEntry,
  fetchJournalEntryDetail,
  updateJournalEntry,
} from '../../components/accounts.js';
import { useAccounts } from '../useAccounts.js';
import {
  JOURNAL_ENTRY_TYPES,
  PARTY_TYPES,
  fmtMoney,
  todayIso,
} from '../accountsConstants.js';

const blankLine = () => ({
  account_code: '',
  party_type: '',
  party_code: '',
  party_name: '',
  debit: '',
  credit: '',
  cost_center: '',
  description: '',
});

export default function CreateJournalEntry({ editDocNo = null, isAmend = false, onSaved, onCancel }) {
  const { accountOptions } = useAccounts();
  const [entryType, setEntryType] = useState('Journal Entry');
  const [postingDate, setPostingDate] = useState(todayIso());
  const [referenceNo, setReferenceNo] = useState('');
  const [referenceDate, setReferenceDate] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [remarks, setRemarks] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [lines, setLines] = useState([blankLine(), blankLine()]);
  const [loading, setLoading] = useState(Boolean(editDocNo));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!editDocNo) return;
    let active = true;
    fetchJournalEntryDetail(editDocNo).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const d = res.data;
        setEntryType(d.entry_type || 'Journal Entry');
        setPostingDate(d.posting_date || todayIso());
        setReferenceNo(d.reference_no || '');
        setReferenceDate(d.reference_date || '');
        setCurrency(d.currency || 'INR');
        setRemarks(d.remarks || '');
        const loaded = (d.lines || []).map((ln) => ({
          account_code: ln.account_code || '',
          party_type: ln.party_type || '',
          party_code: ln.party_code || '',
          party_name: ln.party_name || '',
          debit: Number(ln.debit) > 0 ? String(ln.debit) : '',
          credit: Number(ln.credit) > 0 ? String(ln.credit) : '',
          cost_center: ln.cost_center || '',
          description: ln.description || '',
        }));
        setLines(loaded.length >= 2 ? loaded : [blankLine(), blankLine()]);
      } else {
        setError(res.error || 'Failed to load Journal Entry.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [editDocNo]);

  const totalDebit = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
  const diff = Math.round((totalDebit - totalCredit) * 100) / 100;
  const isBalanced = totalDebit > 0 && diff === 0;

  const updateLine = (idx, field, val) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [field]: val };
        if (field === 'debit' && Number(val) > 0) next.credit = '';
        if (field === 'credit' && Number(val) > 0) next.debit = '';
        return next;
      })
    );
  };

  const handleSave = async (status) => {
    setError('');
    if (status === 'Submitted' && !isBalanced) {
      setError(`Entry must be balanced before submitting (difference: ${fmtMoney(diff, currency)}).`);
      return;
    }
    const payload = {
      entry_type: entryType,
      posting_date: postingDate,
      reference_no: referenceNo,
      reference_date: referenceDate || null,
      currency,
      remarks,
      status,
      cancel_reason: cancelReason,
      lines: lines.filter((l) => l.account_code && (Number(l.debit) > 0 || Number(l.credit) > 0)),
    };
    setSaving(true);
    let res;
    if (isAmend && editDocNo) {
      res = await amendJournalEntry(editDocNo, payload);
    } else if (editDocNo) {
      res = await updateJournalEntry(editDocNo, payload);
    } else {
      res = await createJournalEntry(payload);
    }
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved?.(res.data);
  };

  if (loading) {
    return <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>Loading Journal Entry...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <FormHeader
        title={isAmend ? `Revise ${editDocNo}` : editDocNo ? `Edit ${editDocNo}` : 'New Journal Entry'}
        subtitle="Post balanced debit and credit entries directly to the General Ledger."
        onBack={onCancel}
      />

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      <FormSection title="Voucher Details">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px' }}>
          <LabelDropdown
            label="Entry Type"
            required
            options={JOURNAL_ENTRY_TYPES}
            value={entryType}
            onChange={(val) => setEntryType(val || 'Journal Entry')}
          />
          <LabelTextBox
            label="Posting Date"
            required
            type="date"
            value={postingDate}
            onChange={(e) => setPostingDate(e.target.value)}
          />
          <LabelTextBox
            label="Reference No."
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
            placeholder="Cheque / ref / memo no."
          />
          <LabelTextBox
            label="Reference Date"
            type="date"
            value={referenceDate}
            onChange={(e) => setReferenceDate(e.target.value)}
          />
          {isAmend && (
            <LabelTextBox
              label="Revision Reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for revising submitted entry"
            />
          )}
        </div>
      </FormSection>

      <FormSection title="Accounting Entries" subtitle="Total Debit must equal Total Credit to submit.">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '820px' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', fontSize: '0.78rem', color: '#475569' }}>
                <th style={{ padding: '10px 8px', width: '32px' }}>#</th>
                <th style={{ padding: '10px 8px', width: '260px' }}>Account</th>
                <th style={{ padding: '10px 8px', width: '120px' }}>Party Type</th>
                <th style={{ padding: '10px 8px', width: '130px' }}>Party Code</th>
                <th style={{ padding: '10px 8px', width: '125px', textAlign: 'right' }}>Debit</th>
                <th style={{ padding: '10px 8px', width: '125px', textAlign: 'right' }}>Credit</th>
                <th style={{ padding: '10px 8px' }}>Description</th>
                <th style={{ padding: '10px 8px', width: '40px' }} />
              </tr>
            </thead>
            <tbody>
              {lines.map((row, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px', color: '#94a3b8', fontSize: '0.82rem' }}>{idx + 1}</td>
                  <td style={{ padding: '6px' }}>
                    <SearchableDropdown
                      options={accountOptions}
                      value={row.account_code}
                      onChange={(val) => updateLine(idx, 'account_code', val || '')}
                      placeholder="Select account..."
                      size="sm"
                    />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <SearchableDropdown
                      options={PARTY_TYPES}
                      value={row.party_type}
                      onChange={(val) => updateLine(idx, 'party_type', val || '')}
                      placeholder="None"
                      size="sm"
                    />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <TextBox
                      size="sm"
                      value={row.party_code}
                      onChange={(e) => updateLine(idx, 'party_code', e.target.value)}
                      placeholder="Optional"
                    />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <TextBox
                      size="sm"
                      type="number"
                      step="0.01"
                      min="0"
                      value={row.debit}
                      onChange={(e) => updateLine(idx, 'debit', e.target.value)}
                      placeholder="0.00"
                      style={{ textAlign: 'right' }}
                    />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <TextBox
                      size="sm"
                      type="number"
                      step="0.01"
                      min="0"
                      value={row.credit}
                      onChange={(e) => updateLine(idx, 'credit', e.target.value)}
                      placeholder="0.00"
                      style={{ textAlign: 'right' }}
                    />
                  </td>
                  <td style={{ padding: '6px' }}>
                    <TextBox
                      size="sm"
                      value={row.description}
                      onChange={(e) => updateLine(idx, 'description', e.target.value)}
                      placeholder="Line note"
                    />
                  </td>
                  <td style={{ padding: '6px', textAlign: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setLines((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== idx) : prev))}
                      style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
                      title="Remove line"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '12px' }}>
          <ActionButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setLines((prev) => [...prev, blankLine()])}
          >
            <Plus size={14} /> Add Line
          </ActionButton>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', fontSize: '0.88rem' }}>
            <span>Total Debit: <strong>{fmtMoney(totalDebit, currency)}</strong></span>
            <span>Total Credit: <strong>{fmtMoney(totalCredit, currency)}</strong></span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: 6,
                fontWeight: 600,
                fontSize: '0.82rem',
                background: isBalanced ? '#ecfdf5' : '#fef3c7',
                color: isBalanced ? '#047857' : '#b45309',
                border: `1px solid ${isBalanced ? '#a7f3d0' : '#fde68a'}`,
              }}
            >
              {isBalanced ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              {isBalanced ? 'Balanced' : `Difference: ${fmtMoney(Math.abs(diff), currency)}`}
            </span>
          </div>
        </div>
      </FormSection>

      <FormSection title="Notes">
        <LabelTextArea
          label="Narration / Remarks"
          rows={2}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Explain the purpose of this journal entry..."
        />
      </FormSection>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
        <ActionButton type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </ActionButton>
        <ActionButton type="button" variant="secondary" disabled={saving} onClick={() => handleSave('Draft')}>
          Save Draft
        </ActionButton>
        <ActionButton type="button" variant="primary" disabled={saving || !isBalanced} onClick={() => handleSave('Submitted')}>
          {saving ? 'Posting...' : isAmend ? 'Cancel & Post Revision' : 'Submit & Post'}
        </ActionButton>
      </div>
    </div>
  );
}
