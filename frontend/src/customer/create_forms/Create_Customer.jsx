import { useEffect, useState } from 'react';
import { Save, AlertCircle, Trash2, Maximize2, Minimize2 } from 'lucide-react';
import {
  Modal,
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  TextBox,
  CheckBox,
  ReadOnlyCell,
  ActionButton,
  FormHeader,
  FormSection,
  EditableGrid,
} from '../../components/commonItems.tsx';
import {
  CUSTOMER_TYPES,
  CUSTOMER_GROUPS,
  TERRITORIES,
  CURRENCIES,
  PRICE_LISTS,
  PAYMENT_TERMS,
  RECEIVABLE_ACCOUNTS,
  makeEmptyContactRow,
} from '../customerConstants.js';
import {
  createCustomer,
  updateCustomer,
  fetchCustomerDetail,
} from '../../components/customer.js';

export default function CreateCustomer({
  onCancel,
  onSave,
  editCustomerCode = null,
  quickMode = false,
  initialName = '',
}) {
  const isEditMode = Boolean(editCustomerCode);
  const [expanded, setExpanded] = useState(!quickMode);

  const [customerCode, setCustomerCode] = useState('');
  const [customerName, setCustomerName] = useState(initialName || '');
  const [customerType, setCustomerType] = useState('Company');
  const [customerGroup, setCustomerGroup] = useState('Commercial');
  const [territory, setTerritory] = useState('India');
  const [taxId, setTaxId] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [priceList, setPriceList] = useState('Standard Selling');
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [creditLimit, setCreditLimit] = useState('0');
  const [receivableAccount, setReceivableAccount] = useState('1200');
  const [website, setWebsite] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [isFrozen, setIsFrozen] = useState(false);
  const [disabled, setDisabled] = useState(false);

  const [contacts, setContacts] = useState(() => [makeEmptyContactRow(true)]);

  const [loadingDoc, setLoadingDoc] = useState(Boolean(editCustomerCode));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!editCustomerCode) return;
    let active = true;
    fetchCustomerDetail(editCustomerCode).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load customer details.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setCustomerCode(d.customer_code || editCustomerCode);
      setCustomerName(d.customer_name || '');
      setCustomerType(d.customer_type || 'Company');
      setCustomerGroup(d.customer_group || 'Commercial');
      setTerritory(d.territory || 'India');
      setTaxId(d.tax_id || '');
      setCurrency(d.currency || 'INR');
      setPriceList(d.price_list || 'Standard Selling');
      setPaymentTerms(d.payment_terms || 'Net 30');
      setCreditLimit(String(d.credit_limit ?? 0));
      setReceivableAccount(d.receivable_account || '1200');
      setWebsite(d.website || '');
      setBillingAddress(d.billing_address || '');
      setShippingAddress(d.shipping_address || '');
      setNotes(d.notes || '');
      setIsFrozen(Boolean(d.is_frozen));
      setDisabled(Boolean(d.disabled));
      const rows = (d.contacts || []).map((c) => ({
        id: c.id || `${c.idx}-${Math.random().toString(36).slice(2, 6)}`,
        contactName: c.contact_name || '',
        designation: c.designation || '',
        department: c.department || '',
        phone: c.phone || '',
        mobile: c.mobile || '',
        email: c.email || '',
        isPrimary: Boolean(c.is_primary),
        notes: c.notes || '',
      }));
      setContacts(rows.length > 0 ? rows : [makeEmptyContactRow(true)]);
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editCustomerCode]);

  const handleContactChange = (idx, field, value) => {
    setContacts((prev) =>
      prev.map((row, i) => {
        if (field === 'isPrimary') {
          if (value) {
            return { ...row, isPrimary: i === idx };
          }
          return i === idx ? { ...row, isPrimary: false } : row;
        }
        return i === idx ? { ...row, [field]: value } : row;
      })
    );
  };

  const handleAddContact = () => {
    setContacts((prev) => {
      const hasPrimary = prev.some((c) => c.isPrimary);
      return [...prev, makeEmptyContactRow(!hasPrimary && prev.length === 0)];
    });
  };

  const handleRemoveContact = (idx) => {
    setContacts((prev) => {
      if (prev.length <= 1) return [makeEmptyContactRow(true)];
      const removedWasPrimary = prev[idx]?.isPrimary;
      const next = prev.filter((_, i) => i !== idx);
      if (removedWasPrimary && next.length > 0 && !next.some((c) => c.isPrimary)) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!customerName.trim()) {
      setErrorMsg('Customer Name is required.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      customerCode: customerCode.trim(),
      customerName: customerName.trim(),
      customerType,
      customerGroup,
      territory,
      taxId,
      currency,
      priceList,
      paymentTerms,
      creditLimit: Number(creditLimit) || 0,
      receivableAccount,
      website,
      billingAddress,
      shippingAddress,
      notes,
      isFrozen,
      disabled,
      contacts,
    };
    const result = isEditMode
      ? await updateCustomer(editCustomerCode, payload)
      : await createCustomer(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save customer.');
      return;
    }
    onSave?.({
      ...result.data,
      customer_code: result.data.customer_code || payload.customerCode,
      customer_name: result.data.customer_name || payload.customerName,
      tax_id: payload.taxId,
      territory: payload.territory,
      currency: payload.currency,
      price_list: payload.priceList,
      payment_terms: payload.paymentTerms,
      billing_address: payload.billingAddress,
      shipping_address: payload.shippingAddress,
    });
  };

  const contactColumns = [
    {
      key: 'isPrimary',
      label: 'Primary',
      width: '72px',
      align: 'center',
      render: (row, idx) => (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <CheckBox
            checked={Boolean(row.isPrimary)}
            onChange={(e) => handleContactChange(idx, 'isPrimary', e.target.checked)}
            aria-label={`Set ${row.contactName || `contact ${idx + 1}`} as primary`}
          />
        </div>
      ),
    },
    {
      key: 'contactName',
      label: 'Contact Name',
      minWidth: '170px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.contactName}
          onChange={(e) => handleContactChange(idx, 'contactName', e.target.value)}
          placeholder="Full name"
        />
      ),
    },
    {
      key: 'designation',
      label: 'Designation',
      minWidth: '130px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.designation}
          onChange={(e) => handleContactChange(idx, 'designation', e.target.value)}
          placeholder="e.g. Manager"
        />
      ),
    },
    {
      key: 'mobile',
      label: 'Mobile',
      minWidth: '130px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.mobile}
          onChange={(e) => handleContactChange(idx, 'mobile', e.target.value)}
          placeholder="+91 98..."
        />
      ),
    },
    {
      key: 'phone',
      label: 'Phone',
      minWidth: '120px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.phone}
          onChange={(e) => handleContactChange(idx, 'phone', e.target.value)}
          placeholder="Office phone"
        />
      ),
    },
    {
      key: 'email',
      label: 'Email',
      minWidth: '180px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          type="email"
          value={row.email}
          onChange={(e) => handleContactChange(idx, 'email', e.target.value)}
          placeholder="name@company.com"
        />
      ),
    },
    {
      key: 'department',
      label: 'Department',
      minWidth: '120px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.department}
          onChange={(e) => handleContactChange(idx, 'department', e.target.value)}
          placeholder="Accounts / Ops"
        />
      ),
    },
    {
      key: 'notes',
      label: 'Notes',
      minWidth: '140px',
      render: (row, idx) => (
        <TextBox
          size="sm"
          value={row.notes}
          onChange={(e) => handleContactChange(idx, 'notes', e.target.value)}
          placeholder="Optional note"
        />
      ),
    },
    {
      key: 'actions',
      label: '',
      width: '40px',
      align: 'center',
      render: (_row, idx) => (
        <ActionButton
          size="sm"
          variant="ghost"
          iconOnly
          title="Remove contact"
          icon={<Trash2 size={14} />}
          onClick={() => handleRemoveContact(idx)}
        />
      ),
    },
  ];

  const showFullFields = !quickMode || expanded;
  const primaryRow = contacts[0] || makeEmptyContactRow(true);

  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton
        variant="primary"
        icon={<Save size={15} />}
        label={isEditMode ? 'Update Customer' : 'Save Customer'}
        loading={saving}
        onClick={handleSubmit}
      />
    </>
  );

  const formBody = (
    <>
      {errorMsg && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {showFullFields ? (
        <>
          <FormSection title="Customer Details" columns={3}>
            {isEditMode ? (
              <ReadOnlyCell label="Customer Code" value={customerCode} emphasis="strong" />
            ) : (
              <LabelTextBox
                label="Customer Code"
                value={customerCode}
                onChange={(e) => setCustomerCode(e.target.value)}
                placeholder="Auto-generated if blank"
              />
            )}
            <LabelTextBox
              label="Customer Name"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Aarav Industrial Supplies"
            />
            <LabelDropdown
              label="Customer Type"
              required
              options={CUSTOMER_TYPES}
              value={customerType}
              clearable={false}
              onChange={(val) => setCustomerType(val || 'Company')}
            />
            <LabelDropdown
              label="Customer Group"
              options={CUSTOMER_GROUPS}
              value={customerGroup}
              clearable={false}
              onChange={(val) => setCustomerGroup(val || 'Commercial')}
            />
            <LabelDropdown
              label="Territory"
              options={TERRITORIES}
              value={territory}
              clearable={false}
              onChange={(val) => setTerritory(val || 'India')}
            />
            <LabelTextBox
              label="Tax ID / GSTIN"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="Optional GSTIN / VAT"
            />
          </FormSection>

          <FormSection title="Currency, Credit & Accounts" columns={3}>
            <LabelDropdown
              label="Default Currency"
              required
              options={CURRENCIES}
              value={currency}
              clearable={false}
              onChange={(val) => setCurrency(val || 'INR')}
            />
            <LabelDropdown
              label="Default Price List"
              options={PRICE_LISTS}
              value={priceList}
              clearable={false}
              onChange={(val) => setPriceList(val || 'Standard Selling')}
            />
            <LabelDropdown
              label="Payment Terms"
              options={PAYMENT_TERMS}
              value={paymentTerms}
              clearable={false}
              onChange={(val) => setPaymentTerms(val || 'Net 30')}
            />
            <LabelTextBox
              label="Credit Limit"
              type="number"
              min="0"
              align="right"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
            />
            <LabelDropdown
              label="Receivable Account"
              options={RECEIVABLE_ACCOUNTS}
              value={receivableAccount}
              clearable={false}
              onChange={(val) => setReceivableAccount(val || '1200')}
            />
            <LabelTextBox
              label="Website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://example.com"
            />
          </FormSection>

          <FormSection
            title="Contact Details"
            description="Store multiple contacts for this customer. Only one contact can be marked Primary."
          >
            <EditableGrid
              columns={contactColumns}
              rows={contacts}
              onAddRow={handleAddContact}
              addRowLabel="Add Contact"
            />
          </FormSection>

          <FormSection title="Addresses & Notes" columns={2}>
            <LabelTextArea
              label="Billing Address"
              rows={3}
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              placeholder="Street, city, state, postal code"
            />
            <LabelTextArea
              label="Shipping Address"
              rows={3}
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Delivery destination address"
            />
            <LabelTextArea
              label="Notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Internal notes..."
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '8px' }}>
              <CheckBox label="Freeze Transactions" checked={isFrozen} onChange={(e) => setIsFrozen(e.target.checked)} />
              <CheckBox label="Disabled" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
            </div>
          </FormSection>
        </>
      ) : (
        <>
          <FormSection title="Customer Basics" columns={2}>
            <LabelTextBox
              label="Customer Name"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Aarav Industrial Supplies"
            />
            <LabelDropdown
              label="Customer Type"
              required
              options={CUSTOMER_TYPES}
              value={customerType}
              clearable={false}
              onChange={(val) => setCustomerType(val || 'Company')}
            />
            <LabelDropdown
              label="Customer Group"
              options={CUSTOMER_GROUPS}
              value={customerGroup}
              clearable={false}
              onChange={(val) => setCustomerGroup(val || 'Commercial')}
            />
            <LabelTextBox
              label="Tax ID / GSTIN"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="Optional"
            />
            <LabelDropdown
              label="Currency"
              options={CURRENCIES}
              value={currency}
              clearable={false}
              onChange={(val) => setCurrency(val || 'INR')}
            />
            <LabelDropdown
              label="Payment Terms"
              options={PAYMENT_TERMS}
              value={paymentTerms}
              clearable={false}
              onChange={(val) => setPaymentTerms(val || 'Net 30')}
            />
          </FormSection>

          <FormSection title="Primary Contact" columns={3}>
            <LabelTextBox
              label="Contact Name"
              value={primaryRow.contactName}
              onChange={(e) => handleContactChange(0, 'contactName', e.target.value)}
              placeholder="Primary contact person"
            />
            <LabelTextBox
              label="Mobile"
              value={primaryRow.mobile}
              onChange={(e) => handleContactChange(0, 'mobile', e.target.value)}
              placeholder="+91 98..."
            />
            <LabelTextBox
              label="Email"
              type="email"
              value={primaryRow.email}
              onChange={(e) => handleContactChange(0, 'email', e.target.value)}
              placeholder="name@company.com"
            />
          </FormSection>

          <FormSection title="Address" columns={1}>
            <LabelTextArea
              label="Billing Address"
              rows={2}
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              placeholder="Street, city, state, postal code"
            />
          </FormSection>
        </>
      )}
    </>
  );

  if (quickMode) {
    return (
      <Modal
        open
        onClose={onCancel}
        width={expanded ? 980 : 660}
        title={expanded ? 'Create Customer — Full Form' : 'Quick Create Customer'}
        subtitle={
          expanded
            ? 'Configure all details and multiple contacts. Only one contact can be Primary.'
            : 'Code is auto-generated if left blank. Expand to add multiple contacts.'
        }
        footer={
          <div className="erp-modal-footer-split">
            <div className="erp-modal-footer-group">
              <ActionButton
                size="sm"
                variant="ghost"
                icon={expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                label={expanded ? 'Compact View' : 'Expand Full Form'}
                onClick={() => setExpanded((prev) => !prev)}
              />
            </div>
            <div className="erp-modal-footer-group">{actionButtons}</div>
          </div>
        }
      >
        <div className="erp-form-wrapper" style={{ gap: '14px' }}>
          {formBody}
        </div>
      </Modal>
    );
  }

  if (loadingDoc) {
    return <div className="erp-empty-workspace">Loading {editCustomerCode}...</div>;
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isEditMode ? 'Edit Customer' : 'New Customer'}
        subtitle={isEditMode ? `Customer Code: ${editCustomerCode}` : 'Code auto-generates if left blank'}
        status={disabled ? 'Disabled' : isFrozen ? 'Frozen' : 'Active'}
        statusTone={disabled || isFrozen ? 'warning' : 'submitted'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {formBody}

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>
    </div>
  );
}
