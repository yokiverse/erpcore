import { useEffect, useState } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import { Modal, FormSection, ReadOnlyCell, ActionButton } from '../../components/commonItems.tsx';
import { fetchItemDetail } from '../../components/inventory.js';
import { formatMoney } from '../inventoryMockData.js';

export default function ViewItems({ itemCode, onClose, onEdit }) {
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(Boolean(itemCode));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!itemCode) return;
    let active = true;
    fetchItemDetail(itemCode).then((res) => {
      if (!active) return;
      if (res.ok) {
        setItem(res.data);
        setError('');
      } else {
        setError(res.error || 'Could not load item details.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [itemCode]);

  const bins = item?.bins || [];
  const totalQty = bins.reduce((acc, b) => acc + Number(b.actual_qty || 0), 0);
  const totalVal = bins.reduce((acc, b) => acc + Number(b.stock_value || 0), 0);

  return (
    <Modal
      open={Boolean(itemCode)}
      onClose={onClose}
      title={item ? `${item.item_code} · ${item.item_name}` : itemCode}
      subtitle="Inventory Item"
      status={item ? (item.disabled ? 'Disabled' : 'Active') : undefined}
      statusTone={item?.disabled ? 'warning' : 'submitted'}
      footer={
        <div className="erp-modal-footer-split">
          <div className="erp-modal-footer-group" />
          <div className="erp-modal-footer-group">
            {item && onEdit && (
              <ActionButton variant="secondary" icon={<Pencil size={14} />} label="Edit" onClick={() => onEdit(item.item_code)} />
            )}
            <ActionButton variant="outline" label="Close" onClick={onClose} />
          </div>
        </div>
      }
    >
      {loading && <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading item details...</div>}
      {!loading && error && <div className="erp-form-banner-error" role="alert"><AlertCircle size={16} /><span>{error}</span></div>}
      {!loading && item && (
        <>
          <FormSection title="Item Overview" columns={3}>
            <ReadOnlyCell label="Item Code" value={item.item_code} emphasis="strong" />
            <ReadOnlyCell label="Item Name" value={item.item_name} emphasis="strong" />
            <ReadOnlyCell label="Item Group" value={item.item_group} />
            <ReadOnlyCell label="Base UOM" value={item.base_uom} />
            <ReadOnlyCell label="Barcode / SKU" value={item.barcode || '—'} />
            <ReadOnlyCell label="Default Warehouse" value={item.default_warehouse || '—'} />
            <ReadOnlyCell label="Standard Selling Rate" value={formatMoney(item.standard_selling_rate, 'INR')} />
            <ReadOnlyCell label="Valuation Rate" value={formatMoney(item.valuation_rate, 'INR')} />
            <ReadOnlyCell label="Default Tax Rate" value={`${Number(item.default_tax_rate || 0)}%`} />
            <ReadOnlyCell label="Valuation Method" value={item.valuation_method} />
            <ReadOnlyCell label="Reorder Level" value={Number(item.reorder_level || 0)} />
            <ReadOnlyCell label="Opening Stock" value={Number(item.opening_stock || 0)} />
            <ReadOnlyCell label="Income Account" value={item.income_account || '—'} />
            <ReadOnlyCell label="Expense Account" value={item.expense_account || '—'} />
            <ReadOnlyCell
              label="Flags"
              value={[
                item.maintain_stock ? 'Maintain Stock' : null,
                item.allow_sales ? 'Sales' : null,
                item.allow_purchase ? 'Purchase' : null,
              ].filter(Boolean).join(' · ') || '—'}
            />
          </FormSection>

          <FormSection title="Description" columns={1}>
            <ReadOnlyCell label="Specification / Notes" value={item.description || '—'} />
          </FormSection>

          <FormSection title="Live Warehouse Balances" description={`Total On Hand: ${totalQty} ${item.base_uom} · Total Stock Value: ${formatMoney(totalVal, 'INR')}`}>
            <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>Warehouse</th>
                    <th>On-Hand Qty</th>
                    <th>Valuation Rate</th>
                    <th>Stock Value</th>
                  </tr>
                </thead>
                <tbody>
                  {bins.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: 'var(--erp-text-muted)' }}>
                        No stock movements recorded yet for this item.
                      </td>
                    </tr>
                  ) : (
                    bins.map((b) => (
                      <tr key={b.warehouse}>
                        <td><strong>{b.warehouse}</strong></td>
                        <td>{Number(b.actual_qty || 0)}</td>
                        <td>{formatMoney(b.valuation_rate, 'INR')}</td>
                        <td><strong>{formatMoney(b.stock_value, 'INR')}</strong></td>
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
