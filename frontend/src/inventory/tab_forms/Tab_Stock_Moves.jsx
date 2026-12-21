import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, RotateCcw } from 'lucide-react';
import {
  LabelTextBox,
  LabelDropdown,
  ActionButton,
  FormSection,
} from '../../components/commonItems.tsx';
import { fetchStockMoves, fetchStockBins } from '../../components/inventory.js';
import {
  WAREHOUSES,
  VOUCHER_TYPE_OPTIONS,
  formatMoney,
} from '../inventoryMockData.js';

export default function TabStockMoves() {
  const [itemCode, setItemCode] = useState('');
  const [warehouse, setWarehouse] = useState('');
  const [voucherType, setVoucherType] = useState('');
  const [voucherNo, setVoucherNo] = useState('');

  const [moves, setMoves] = useState([]);
  const [bins, setBins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadData = useCallback(async (filters = {}) => {
    setLoading(true);
    const [movesRes, binsRes] = await Promise.all([
      fetchStockMoves(filters),
      fetchStockBins({ itemCode: filters.itemCode, warehouse: filters.warehouse }),
    ]);
    if (movesRes.ok && binsRes.ok) {
      setMoves(movesRes.data);
      setBins(binsRes.data);
      setLoadError('');
    } else {
      setLoadError(movesRes.error || binsRes.error || 'Could not load stock ledger.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchStockMoves(), fetchStockBins()]).then(([movesRes, binsRes]) => {
      if (!active) return;
      if (movesRes.ok && binsRes.ok) {
        setMoves(movesRes.data);
        setBins(binsRes.data);
        setLoadError('');
      } else {
        setLoadError(movesRes.error || binsRes.error || 'Could not load stock ledger.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const currentFilters = () => ({
    itemCode: itemCode.trim(),
    warehouse: warehouse || '',
    voucherType: voucherType || '',
    voucherNo: voucherNo.trim(),
  });

  const handleApply = () => loadData(currentFilters());
  const handleReset = () => {
    setItemCode('');
    setWarehouse('');
    setVoucherType('');
    setVoucherNo('');
    loadData({});
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">Stock Moves</h2>
          <p className="erp-tab-desc">
            Unified append-only ledger &amp; live warehouse balances across Inventory, Sales, and Purchase.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <ActionButton variant="outline" icon={<RotateCcw size={14} />} label="Clear" onClick={handleReset} />
          <ActionButton variant="primary" icon={<RefreshCw size={14} />} label="Refresh" loading={loading} onClick={handleApply} />
        </div>
      </div>

      {loadError && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} /><span>{loadError}</span>
        </div>
      )}

      <FormSection title="Filter Ledger" columns={4}>
        <LabelTextBox
          label="Item Code"
          size="sm"
          value={itemCode}
          onChange={(e) => setItemCode(e.target.value)}
          placeholder="e.g. ITEM-101"
        />
        <LabelDropdown
          label="Warehouse"
          size="sm"
          options={WAREHOUSES}
          value={warehouse || null}
          onChange={(val) => setWarehouse(val || '')}
          placeholder="All warehouses"
        />
        <LabelDropdown
          label="Voucher Type"
          size="sm"
          options={VOUCHER_TYPE_OPTIONS}
          value={voucherType || null}
          onChange={(val) => setVoucherType(val || '')}
          placeholder="All vouchers"
        />
        <LabelTextBox
          label="Voucher No"
          size="sm"
          value={voucherNo}
          onChange={(e) => setVoucherNo(e.target.value)}
          placeholder="e.g. MAT-DN-2026-0001"
        />
      </FormSection>

      <FormSection title="Live Warehouse Balances" description="Real-time on-hand quantity and moving-average valuation per Item &amp; Warehouse.">
        {loading ? (
          <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading balances...</div>
        ) : bins.length === 0 ? (
          <div className="erp-empty-workspace" style={{ marginTop: 0 }}>
            No stock balances recorded yet. Submit an Opening Stock item, Purchase Receipt, Adjustment, or Sales Delivery to populate.
          </div>
        ) : (
          <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>Item Code</th>
                  <th>Warehouse</th>
                  <th>On-Hand Qty</th>
                  <th>Valuation Rate</th>
                  <th>Stock Value</th>
                </tr>
              </thead>
              <tbody>
                {bins.map((b) => {
                  const qty = Number(b.actual_qty || 0);
                  return (
                    <tr key={b.id || `${b.item_code}-${b.warehouse}`}>
                      <td><strong>{b.item_code}</strong></td>
                      <td>{b.warehouse}</td>
                      <td style={{ fontWeight: 600, color: qty < 0 ? 'var(--erp-danger-text, #b91c1c)' : 'inherit' }}>
                        {qty}
                      </td>
                      <td>{formatMoney(b.valuation_rate, 'INR')}</td>
                      <td><strong>{formatMoney(b.stock_value, 'INR')}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>

      <FormSection title="Stock Moves Audit Trail" description="Cancelled or revised documents automatically record offsetting reversal entries.">
        {loading ? (
          <div className="erp-empty-workspace" style={{ marginTop: 0 }}>Loading stock moves...</div>
        ) : moves.length === 0 ? (
          <div className="erp-empty-workspace" style={{ marginTop: 0 }}>
            No stock movements match the current filters.
          </div>
        ) : (
          <div className="erp-list-table-wrap" style={{ marginTop: 0 }}>
            <table className="erp-list-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Date</th>
                  <th>Voucher Type</th>
                  <th>Voucher No</th>
                  <th>Item Code</th>
                  <th>Warehouse</th>
                  <th>Qty Change</th>
                  <th>Qty After</th>
                  <th>Rate</th>
                  <th>Value Change</th>
                  <th>Type</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                {moves.map((m) => {
                  const change = Number(m.qty_change || 0);
                  const isRev = Boolean(m.is_reversal);
                  return (
                    <tr
                      key={m.id}
                      style={isRev ? { backgroundColor: 'rgba(245, 158, 11, 0.08)' } : undefined}
                    >
                      <td>#{m.id}</td>
                      <td>{m.posting_date} {m.posting_time ? <span style={{ color: 'var(--erp-text-muted)', fontSize: '0.78rem' }}>{m.posting_time}</span> : null}</td>
                      <td>{m.voucher_type}</td>
                      <td><strong>{m.voucher_no}</strong></td>
                      <td><strong>{m.item_code}</strong></td>
                      <td>{m.warehouse}</td>
                      <td style={{ fontWeight: 700, color: change > 0 ? 'var(--erp-success-text, #15803d)' : 'var(--erp-danger-text, #b91c1c)' }}>
                        {change > 0 ? `+${change}` : change}
                      </td>
                      <td>{Number(m.qty_after || 0)}</td>
                      <td>{formatMoney(m.valuation_rate, 'INR')}</td>
                      <td>{formatMoney(m.value_change, 'INR')}</td>
                      <td>
                        <span className={`erp-status-badge erp-status-${isRev ? 'cancelled' : 'submitted'}`}>
                          {isRev ? 'Reversal' : 'Posted'}
                        </span>
                      </td>
                      <td style={{ maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.remarks || ''}>
                        {m.remarks || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>
    </div>
  );
}
