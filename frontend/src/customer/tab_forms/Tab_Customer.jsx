import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { TransactionFormButton, ActionButton } from '../../components/commonItems.tsx';
import { fetchCustomers } from '../../components/customer.js';
import CreateCustomer from '../create_forms/Create_Customer.jsx';
import ViewCustomer from '../view_forms/View_Customer.jsx';

export default function TabCustomer() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingCode, setEditingCode] = useState(null);
  const [selectedCode, setSelectedCode] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await fetchCustomers();
    if (res.ok) {
      setRecords(res.data);
      setLoadError('');
    } else {
      setLoadError(res.error || 'Could not load customers.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchCustomers().then((res) => {
      if (!active) return;
      if (res.ok) {
        setRecords(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error || 'Could not load customers.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (showCreate || editingCode) {
    return (
      <CreateCustomer
        editCustomerCode={editingCode}
        onCancel={() => { setShowCreate(false); setEditingCode(null); }}
        onSave={() => { setShowCreate(false); setEditingCode(null); loadRecords(); }}
      />
    );
  }

  return (
    <div>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Customers</h2>
          <p className="erp-tab-desc">Manage customers, payment terms, addresses, and primary contacts.</p>
        </div>
        <TransactionFormButton label="Create Customer" onClick={() => setShowCreate(true)} />
      </div>

      {loadError && (
        <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
          <AlertCircle size={16} /><span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="erp-empty-workspace">Loading customers...</div>
      ) : records.length === 0 ? (
        <div className="erp-empty-workspace">
          No customers yet. Click <strong>Create Customer</strong> to add one.
        </div>
      ) : (
        <div className="erp-list-table-wrap">
          <table className="erp-list-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Customer Name</th>
                <th>Type</th>
                <th>Group</th>
                <th>Primary Contact</th>
                <th>Mobile / Email</th>
                <th>Currency</th>
                <th>Contacts</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id || rec.customer_code} className="erp-list-row-clickable" onClick={() => setSelectedCode(rec.customer_code)}>
                  <td>
                    <button
                      type="button"
                      className="erp-list-doc-link"
                      onClick={(e) => { e.stopPropagation(); setSelectedCode(rec.customer_code); }}
                    >
                      {rec.customer_code}
                    </button>
                  </td>
                  <td><strong>{rec.customer_name}</strong></td>
                  <td>{rec.customer_type}</td>
                  <td>{rec.customer_group}</td>
                  <td>{rec.primary_contact_name || '—'}</td>
                  <td>{[rec.primary_mobile || rec.primary_phone, rec.primary_email].filter(Boolean).join(' · ') || '—'}</td>
                  <td>{rec.currency}</td>
                  <td>{rec.contacts_count ?? 0}</td>
                  <td>
                    <span className={`erp-status-badge erp-status-${rec.disabled || rec.is_frozen ? 'cancelled' : 'submitted'}`}>
                      {rec.disabled ? 'Disabled' : rec.is_frozen ? 'Frozen' : 'Active'}
                    </span>
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <ActionButton size="sm" variant="ghost" icon={<Pencil size={13} />} label="Edit" onClick={() => setEditingCode(rec.customer_code)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedCode && (
        <ViewCustomer
          customerCode={selectedCode}
          onClose={() => setSelectedCode(null)}
          onEdit={(code) => { setSelectedCode(null); setEditingCode(code); }}
        />
      )}
    </div>
  );
}
