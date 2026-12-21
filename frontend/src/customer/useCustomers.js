import { useCallback, useEffect, useState } from 'react';
import { fetchCustomers } from '../components/customer.js';

export function normalizeCustomerOption(c) {
  const code = c.customer_code ?? c.customerCode ?? c.value ?? '';
  const name = c.customer_name ?? c.customerName ?? c.label ?? code;
  const taxId = c.tax_id ?? c.taxId ?? '';
  const territory = c.territory ?? '';
  const primaryContact = c.primary_contact_name ?? c.primaryContactName ?? '';
  const subtitleParts = [
    taxId ? `Tax ID: ${taxId}` : null,
    primaryContact ? `Contact: ${primaryContact}` : null,
    territory || null,
  ].filter(Boolean);

  return {
    value: code,
    label: name,
    subtitle: subtitleParts.join(' · ') || code,
    currency: c.currency || 'INR',
    contactPerson: primaryContact,
    primaryMobile: c.primary_mobile ?? c.primaryMobile ?? '',
    primaryEmail: c.primary_email ?? c.primaryEmail ?? '',
    billingAddress: c.billing_address ?? c.billingAddress ?? '',
    shippingAddress: c.shipping_address ?? c.shippingAddress ?? '',
    paymentTerms: c.payment_terms ?? c.paymentTerms ?? 'Net 30',
    priceList: c.price_list ?? c.priceList ?? 'Standard Selling',
  };
}

/**
 * Live Customers hook (zero dummy data).
 */
export function useCustomers() {
  const [customerOptions, setCustomerOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reloadCustomers = useCallback(async () => {
    setLoading(true);
    const res = await fetchCustomers();
    if (res.ok) {
      setCustomerOptions(
        (res.data || []).filter((c) => !c.disabled).map(normalizeCustomerOption)
      );
      setError('');
    } else {
      setCustomerOptions([]);
      setError(res.error || 'Could not load customers.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchCustomers().then((res) => {
      if (!active) return;
      if (res.ok) {
        setCustomerOptions(
          (res.data || []).filter((c) => !c.disabled).map(normalizeCustomerOption)
        );
        setError('');
      } else {
        setCustomerOptions([]);
        setError(res.error || 'Could not load customers.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const upsertCustomer = useCallback((created) => {
    if (!created) return null;
    const opt = normalizeCustomerOption(created);
    setCustomerOptions((prev) => [opt, ...prev.filter((p) => p.value !== opt.value)]);
    return opt;
  }, []);

  return { customerOptions, loading, error, reloadCustomers, upsertCustomer };
}

export default useCustomers;
