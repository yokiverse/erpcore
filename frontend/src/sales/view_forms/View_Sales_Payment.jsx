import { useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import {
  Modal,
  FormSection,
  ReadOnlyCell,
  TotalsSummary,
  ActionButton,
  RevisionHistoryBar,
} from '../../components/commonItems.tsx';
import { fetchSalesPaymentDetail } from '../../components/sales.js';
import { formatMoney } from '../salesMockData.js';

export default function ViewSalesPayment({ docNo, onClose, onEdit, onSelectDoc }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchSalesPaymentDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) {
        setDoc(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load Sales Payment details.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [docNo]);

  return (
    <Modal
      open={Boolean(docNo)}
      onClose={onClose}
      title={doc?.doc_no || docNo}
      subtitle="Sales Payment Entry"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'draft'}
      footer={
        <>
          {doc && onEdit && (
            <ActionButton
              variant="secondary"
              icon={<Pencil size={14} />}
              label={doc.status === 'Submitted' ? 'Revise' : 'Edit'}
              disabled={doc.status === 'Cancelled'}
              title={
                doc.status === 'Cancelled'
                  ? 'Cancelled documents cannot be edited'
                  : doc.status === 'Submitted'
                    ? 'Cancel and create a new /1, /2, /3 revision'
                    : 'Edit draft'
              }
              onClick={() => onEdit(doc.doc_no)}
            />
          )}
          <ActionButton variant="outline" label="Close" onClick={onClose} />
        </>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading details...</div>}

      {!loading && error && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {!loading && doc && (
        <>
          <RevisionHistoryBar
            chain={doc.revision_chain}
            currentDocNo={doc.doc_no}
            amendedFrom={doc.amended_from}
            amendedTo={doc.amended_to}
            cancelReason={doc.cancel_reason}
            onSelectDoc={onSelectDoc}
          />
          <FormSection title="Payment Details" columns={3}>
            <ReadOnlyCell label="Customer Name" value={doc.customer_name} emphasis="strong" />
            <ReadOnlyCell label="Payment No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Payment Type" value={doc.payment_type} emphasis="accent" />
            <ReadOnlyCell label="Posting Date" value={doc.posting_date} />
            <ReadOnlyCell label="Mode of Payment" value={doc.mode_of_payment} />
            <ReadOnlyCell label="Currency" value={doc.currency} />
            <ReadOnlyCell label="Paid From Account" value={doc.paid_from_account || '—'} />
            <ReadOnlyCell label="Paid To Account" value={doc.paid_to_account || '—'} />
            <ReadOnlyCell label="Reference / UTR No" value={doc.reference_no || '—'} />
            <ReadOnlyCell label="Reference Date" value={doc.reference_date || '—'} />
          </FormSection>

          <FormSection title="Invoice Allocations">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Type</th>
                    <th>Invoice No</th>
                    <th>Due Date</th>
                    <th>Total Amount</th>
                    <th>Outstanding</th>
                    <th>Allocated</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>
                        No invoice allocations (unallocated advance).
                      </td>
                    </tr>
                  ) : (
                    doc.details.map((row) => (
                      <tr key={row.id || row.idx}>
                        <td>{row.idx}</td>
                        <td>{row.reference_type}</td>
                        <td><strong>{row.reference_doc_no}</strong></td>
                        <td>{row.due_date || '—'}</td>
                        <td>{formatMoney(row.total_amount, doc.currency)}</td>
                        <td>{formatMoney(row.outstanding_amount, doc.currency)}</td>
                        <td><strong>{formatMoney(row.allocated_amount, doc.currency)}</strong></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </FormSection>

          <div className="erp-form-split-bottom">
            <FormSection title="Remarks" columns={1}>
              <ReadOnlyCell label="Notes" value={doc.remarks || '—'} />
            </FormSection>

            <TotalsSummary
              rows={[
                { label: 'Amount Received', value: formatMoney(doc.amount_received, doc.currency) },
                { label: 'Total Allocated', value: formatMoney(doc.total_allocated, doc.currency) },
                { label: 'Write-Off', value: formatMoney(doc.write_off_amount, doc.currency) },
                {
                  label: 'Unallocated / Advance',
                  value: formatMoney(doc.unallocated_amount, doc.currency),
                  emphasis: 'accent',
                  divider: true,
                },
              ]}
            />
          </div>
        </>
      )}
    </Modal>
  );
}
