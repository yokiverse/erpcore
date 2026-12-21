import { useCallback, useEffect, useState } from 'react';
import { fetchSuppliers } from '../components/supplier.js';

export function normalizeSupplierOption(s) {
  const code = s.supplier_code ?? s.supplierCode ?? s.value ?? '';
  const name = s.supplier_name ?? s.supplierName ?? s.label ?? code;
  const taxId = s.tax_id ?? s.taxId ?? '';
  const country = s.country ?? '';
  const primaryContact = s.primary_contact_name ?? s.primaryContactName ?? '';
  const subtitleParts = [
    taxId ? `Tax ID: ${taxId}` : null,
    primaryContact ? `Contact: ${primaryContact}` : null,
    country || null,
  ].filter(Boolean);

  return {
    value: code,
    label: name,
    subtitle: subtitleParts.join(' · ') || code,
    currency: s.currency || 'INR',
    contactPerson: primaryContact,
    primaryMobile: s.primary_mobile ?? s.primaryMobile ?? '',
    primaryEmail: s.primary_email ?? s.primaryEmail ?? '',
    billingAddress: s.billing_address ?? s.billingAddress ?? '',
    shippingAddress: s.shipping_address ?? s.shippingAddress ?? '',
    paymentTerms: s.payment_terms ?? s.paymentTerms ?? 'Net 30',
    priceList: s.price_list ?? s.priceList ?? 'Standard Buying',
  };
}

/**
 * Live Suppliers hook (zero dummy data).
 */
export function useSuppliers() {
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reloadSuppliers = useCallback(async () => {
    setLoading(true);
    const res = await fetchSuppliers();
    if (res.ok) {
      setSupplierOptions(
        (res.data || []).filter((s) => !s.disabled).map(normalizeSupplierOption)
      );
      setError('');
    } else {
      setSupplierOptions([]);
      setError(res.error || 'Could not load suppliers.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchSuppliers().then((res) => {
      if (!active) return;
      if (res.ok) {
        setSupplierOptions(
          (res.data || []).filter((s) => !s.disabled).map(normalizeSupplierOption)
        );
        setError('');
      } else {
        setSupplierOptions([]);
        setError(res.error || 'Could not load suppliers.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const upsertSupplier = useCallback((created) => {
    if (!created) return null;
    const opt = normalizeSupplierOption(created);
    setSupplierOptions((prev) => [opt, ...prev.filter((p) => p.value !== opt.value)]);
    return opt;
  }, []);

  return { supplierOptions, loading, error, reloadSuppliers, upsertSupplier };
}

export default useSuppliers;
