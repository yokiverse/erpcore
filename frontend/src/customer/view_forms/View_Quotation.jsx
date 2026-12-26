import { useEffect, useState } from 'react';
import { Pencil, RotateCcw, Send, CheckCircle2, ShoppingBag } from 'lucide-react';
import {
  ActionButton,
  FormSection,
  Modal,
  ReadOnlyCell,
  RevisionHistoryBar,
} from '../../components/commonItems.tsx';
import {
  convertQuotationToSalesOrder,
  fetchQuotationDetail,
  updateQuotationStatus,
} from '../../components/customer.js';
import { navigate } from '../../route.js';
import { CRM_STATUS_STYLES, formatMoney } from '../customerConstants.js';
import { usePermissions } from '../../components/permissions.js';

export default function ViewQuotation({ docNo, onClose, onEdit, onAmend, onChanged }) {
  const { canCreate, canEdit } = usePermissions();
  const canEditDoc = canEdit('crm.quotations');
  const canCreateSO = canCreate('sales.order');
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetchQuotationDetail(docNo).then((res) => {
      if (!active) return;
      if (res.ok) setDoc(res.data);
      else setError(res.error);
      setLoading(false);
    });
    return () => { active = false; };
  }, [docNo]);

  const handleStatus = async (nextStatus) => {
    setBusy(true);
    const res = await updateQuotationStatus(docNo, nextStatus);
    setBusy(false);
    if (res.ok) {
      setDoc((p) => ({ ...p, status: nextStatus }));
      onChanged?.();
    } else setError(res.error);
  };

  const handleConvertSO = async () => {
    setBusy(true);
    setError('');
    const res = await convertQuotationToSalesOrder(docNo);
    setBusy(false);
    if (res.ok) {
      setMsg(`Created Draft Sales Order ${res.data.sales_order_no}${res.data.customer_code ? ` (Customer: ${res.data.customer_code})` : ''}`);
      setDoc((p) => ({ ...p, status: 'Ordered', converted_sales_order_no: res.data.sales_order_no }));
      onChanged?.();
    } else {
      setError(res.error);
    }
  };

  const badge = CRM_STATUS_STYLES[doc?.status] || CRM_STATUS_STYLES.Draft;

  return (
    <Modal open onClose={onClose} title={doc ? `${doc.doc_no} · ${doc.party_name}` : docNo} subtitle="Quotation" size="lg">
      {loading && <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>Loading quotation...</div>}
      {error && <div style={{ padding: '10px', borderRadius: 6, background: '#fef2f2', color: '#b91c1c', marginBottom: '12px' }}>{error}</div>}
      {msg && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: '#ecfdf5', color: '#047857', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{msg}</span>
          <ActionButton size="sm" variant="secondary" onClick={() => navigate('/sales')}>Open Sales</ActionButton>
        </div>
      )}
      {doc && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ padding: '4px 10px', borderRadius: 6, fontSize: '0.78rem', fontWeight: 600, background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}>
              {doc.status}
            </span>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {doc.status === 'Draft' && (
                <>
                  {onEdit && <ActionButton size="sm" variant="secondary" onClick={() => onEdit(doc.doc_no)}><Pencil size={13} /> Edit</ActionButton>}
                  {canEditDoc && <ActionButton size="sm" variant="primary" disabled={busy} onClick={() => handleStatus('Sent')}><Send size={13} /> Mark Sent</ActionButton>}
                </>
              )}
              {canEditDoc && doc.status === 'Sent' && (
                <ActionButton size="sm" variant="secondary" disabled={busy} onClick={() => handleStatus('Accepted')}><CheckCircle2 size={13} /> Mark Accepted</ActionButton>
              )}
              {onAmend && doc.status === 'Submitted' && (
                <ActionButton size="sm" variant="secondary" onClick={() => onAmend(doc.doc_no)}><RotateCcw size={13} /> Revise</ActionButton>
              )}
              {canCreateSO && !doc.converted_sales_order_no && doc.status !== 'Lost' && doc.status !== 'Cancelled' && (
                <ActionButton size="sm" variant="primary" disabled={busy} onClick={handleConvertSO}>
                  <ShoppingBag size={13} /> Convert to Sales Order
                </ActionButton>
              )}
            </div>
          </div>

          {doc.revision_chain?.length > 1 && (
            <RevisionHistoryBar chain={doc.revision_chain} currentDocNo={doc.doc_no} />
          )}

          <FormSection title="Quote Summary" columns={3}>
            <ReadOnlyCell label="Quotation To" value={`${doc.quotation_to}: ${doc.party_name}`} />
            <ReadOnlyCell label="Date" value={doc.transaction_date} />
            <ReadOnlyCell label="Valid Till" value={doc.valid_till || '—'} />
            <ReadOnlyCell label="Payment Terms" value={doc.payment_terms} />
            <ReadOnlyCell label="Grand Total" value={formatMoney(doc.grand_total, doc.currency)} emphasis="strong" />
            {doc.converted_sales_order_no && <ReadOnlyCell label="Sales Order" value={doc.converted_sales_order_no} />}
          </FormSection>

          <FormSection title="Quoted Items">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '8px' }}>Item</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Qty</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Rate</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Disc %</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Tax %</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(doc.items || []).map((it) => (
                    <tr key={it.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px' }}><strong>{it.item_code}</strong><div style={{ fontSize: '0.75rem', color: '#64748b' }}>{it.description}</div></td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{it.qty} {it.uom}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{formatMoney(it.rate, doc.currency)}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{it.discount_pct}%</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{it.tax_rate}%</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>{formatMoney(it.line_amount, doc.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </FormSection>
        </div>
      )}
    </Modal>
  );
}
