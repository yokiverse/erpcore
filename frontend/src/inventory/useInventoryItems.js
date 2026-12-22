import { useCallback, useEffect, useState } from 'react';
import { fetchItems } from '../components/inventory.js';

/**
 * Normalize a row from `/api/inventory/items/` (or from CreateItems onSave)
 * into a dropdown option usable across Sales, Purchase, and Inventory forms.
 */
export function normalizeInventoryItem(item, rateMode = 'selling') {
  const itemCode = item.item_code ?? item.itemCode ?? item.value ?? '';
  const itemName = item.item_name ?? item.itemName ?? itemCode;
  const baseUom = item.base_uom ?? item.baseUom ?? item.uom ?? 'Nos';
  const sellingRate = Number(item.standard_selling_rate ?? item.standardSellingRate ?? 0);
  const valuationRate = Number(item.valuation_rate ?? item.valuationRate ?? 0);
  const taxRate = Number(item.default_tax_rate ?? item.defaultTaxRate ?? 18);
  const itemGroup = item.item_group ?? item.itemGroup ?? 'Products';
  const totalStock = Number(item.total_stock ?? item.opening_stock ?? item.openingStock ?? 0);
  const rate =
    rateMode === 'cost'
      ? valuationRate || sellingRate
      : sellingRate || valuationRate;

  return {
    value: itemCode,
    label: `${itemCode} · ${itemName}`,
    itemName,
    itemGroup,
    subtitle: `${itemGroup} · ${baseUom} · ${rateMode === 'cost' ? 'Cost' : 'Rate'} ₹${rate.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} · Stock: ${totalStock}`,
    description: item.description || itemName,
    uom: baseUom,
    rate,
    sellingRate,
    valuationRate,
    taxRate,
    warehouse: item.default_warehouse ?? item.defaultWarehouse ?? item.warehouse ?? 'WH-MAIN',
    incomeAccount: item.income_account ?? item.incomeAccount ?? '4010',
    expenseAccount: item.expense_account ?? item.expenseAccount ?? '5010',
    totalStock,
  };
}

/**
 * Live Inventory items hook (zero dummy/mock items).
 * @param {'selling' | 'cost'} rateMode - 'selling' for Sales forms, 'cost' for Purchase/Inventory.
 */
export function useInventoryItems(rateMode = 'selling') {
  const [itemOptions, setItemOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reloadItems = useCallback(async () => {
    setLoading(true);
    const res = await fetchItems();
    if (res.ok) {
      const normalized = (res.data || [])
        .filter((it) => !it.disabled)
        .map((it) => normalizeInventoryItem(it, rateMode));
      setItemOptions(normalized);
      setError('');
    } else {
      setItemOptions([]);
      setError(res.error || 'Could not load items.');
    }
    setLoading(false);
  }, [rateMode]);

  useEffect(() => {
    let active = true;
    fetchItems().then((res) => {
      if (!active) return;
      if (res.ok) {
        const normalized = (res.data || [])
          .filter((it) => !it.disabled)
          .map((it) => normalizeInventoryItem(it, rateMode));
        setItemOptions(normalized);
        setError('');
      } else {
        setItemOptions([]);
        setError(res.error || 'Could not load items.');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [rateMode]);

  const upsertItem = useCallback(
    (createdItem) => {
      if (!createdItem) return null;
      const opt = normalizeInventoryItem(createdItem, rateMode);
      setItemOptions((prev) => {
        const filtered = prev.filter((p) => p.value !== opt.value);
        return [opt, ...filtered];
      });
      return opt;
    },
    [rateMode]
  );

  return { itemOptions, loading, error, reloadItems, upsertItem };
}

export default useInventoryItems;
