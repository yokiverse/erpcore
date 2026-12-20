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
import { fetchSalesReturnDetail } from '../../components/sales.js';
import { formatMoney } from '../salesMockData.js';

export default function ViewSalesReturn({ docNo, onClose, onEdit, onSelectDoc }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(docNo));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!docNo) return;
    let active = true;
    fetchSalesReturnDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) {
        setDoc(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load Sales Return details.');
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
      subtitle="Sales Return / Credit Note"
      status={doc?.status}
      statusTone={doc?.status === 'Submitted' ? 'submitted' : doc?.status === 'Cancelled' ? 'warning' : 'warning'}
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
          <FormSection title="Return Details" columns={3}>
            <ReadOnlyCell label="Customer Name" value={doc.customer_name} emphasis="strong" />
            <ReadOnlyCell label="Credit Note No" value={doc.doc_no} emphasis="strong" />
            <ReadOnlyCell label="Return Against" value={doc.return_against_no} />
            <ReadOnlyCell label="Return Date" value={doc.posting_date} />
            <ReadOnlyCell label="Return Reason" value={doc.return_reason || '—'} />
            <ReadOnlyCell label="Currency" value={doc.currency} />
            <ReadOnlyCell label="Restock Inventory" value={doc.restock_inventory ? 'Yes' : 'No'} />
            <ReadOnlyCell label="Return Warehouse" value={doc.return_warehouse || '—'} />
          </FormSection>

          <FormSection title="Returned Items">
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Item Code</th>
                    <th>Description</th>
                    <th>Original Qty</th>
                    <th>Return Qty</th>
                    <th>UOM</th>
                    <th>Rate</th>
                    <th>Tax %</th>
                    <th>Credit Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.details || []).length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>
                        No returned items.
                      </td>
                    </tr>
                  ) : (
                    doc.details.map((row) => (
                      <tr key={row.id || row.idx}>
                        <td>{row.idx}</td>
                        <td><strong>{row.item_code}</strong></td>
                        <td>{row.description || '—'}</td>
                        <td>{Number(row.original_qty || 0)}</td>
                        <td>{Number(row.return_qty || 0)}</td>
                        <td>{row.uom}</td>
                        <td>{formatMoney(row.rate, doc.currency)}</td>
                        <td>{Number(row.tax_rate || 0)}%</td>
                        <td><strong>{formatMoney(row.line_amount, doc.currency)}</strong></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </FormSection>

          <div className="erp-form-split-bottom">
            <FormSection title="Remarks" columns={1}>
              <ReadOnlyCell label="Credit Note Notes" value={doc.remarks || '—'} />
            </FormSection>

            <TotalsSummary
              rows={[
                { label: 'Total Return Qty', value: Number(doc.total_qty || 0) },
                { label: 'Net Reversal Subtotal', value: formatMoney(doc.net_subtotal, doc.currency) },
                { label: 'Tax Reversal', value: formatMoney(doc.tax_total, doc.currency) },
                {
                  label: 'Total Credit Note',
                  value: formatMoney(doc.grand_total, doc.currency),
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
