import { useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, ActionButton } from '../../components/commonItems.tsx';
import { fetchCustomerDetail } from '../../components/customer.js';
import { formatMoney } from '../customerConstants.js';

export default function ViewCustomer({ customerCode, onClose, onEdit }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(Boolean(customerCode));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!customerCode) return;
    let active = true;
    fetchCustomerDetail(customerCode).then((res) => {
      if (!active) return;
      if (res.ok) {
        setDoc(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load customer details.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [customerCode]);

  const contacts = doc?.contacts || [];

  return (
    <Modal
      open={Boolean(customerCode)}
      onClose={onClose}
      title={doc ? `${doc.customer_code} · ${doc.customer_name}` : customerCode}
      subtitle="Customer"
      status={doc ? (doc.disabled ? 'Disabled' : doc.is_frozen ? 'Frozen' : 'Active') : undefined}
      statusTone={doc?.disabled || doc?.is_frozen ? 'warning' : 'submitted'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group" />
          <div className="erp-modal-footer-group">
            {doc && onEdit && (
              <ActionButton variant="secondary" icon={<Pencil size={14} />} label="Edit" onClick={() => onEdit(doc.customer_code)} />
            )}
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading customer details...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!loading && doc && (
        <>
          <FormSection title="Customer Overview" columns={3}>
            <ReadOnlyCell label="Customer Code" value={doc.customer_code} emphasis="strong" />
            <ReadOnlyCell label="Customer Name" value={doc.customer_name} emphasis="strong" />
            <ReadOnlyCell label="Type" value={doc.customer_type} />
            <ReadOnlyCell label="Group" value={doc.customer_group} />
            <ReadOnlyCell label="Territory" value={doc.territory || '—'} />
            <ReadOnlyCell label="Tax ID / GSTIN" value={doc.tax_id || '—'} />
            <ReadOnlyCell label="Currency" value={doc.currency} />
            <ReadOnlyCell label="Price List" value={doc.price_list || '—'} />
            <ReadOnlyCell label="Payment Terms" value={doc.payment_terms || '—'} />
            <ReadOnlyCell label="Credit Limit" value={formatMoney(doc.credit_limit, doc.currency)} />
            <ReadOnlyCell label="Receivable Account" value={doc.receivable_account || '—'} />
            <ReadOnlyCell label="Website" value={doc.website || '—'} />
          </FormSection>

          <FormSection title="Addresses & Notes" columns={2}>
            <ReadOnlyCell label="Billing Address" value={doc.billing_address || '—'} />
            <ReadOnlyCell label="Shipping Address" value={doc.shipping_address || '—'} />
            <ReadOnlyCell label="Notes" value={doc.notes || '—'} />
          </FormSection>

          <FormSection title="Contact Details" description={`${contacts.length} contact(s) saved`}>
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>Contact Name</th>
                    <th>Designation</th>
                    <th>Mobile</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Primary</th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>
                        No contacts saved yet.
                      </td>
                    </tr>
                  ) : (
                    contacts.map((c) => (
                      <tr key={c.id || c.idx}>
                        <td><strong>{c.contact_name}</strong></td>
                        <td>{c.designation || '—'}</td>
                        <td>{c.mobile || '—'}</td>
                        <td>{c.phone || '—'}</td>
                        <td>{c.email || '—'}</td>
                        <td>
                          {c.is_primary ? (
                            <span className="erp-status-badge erp-status-submitted">Primary</span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </FormSection>
        </>
      )}
    </Modal>
  );
}
