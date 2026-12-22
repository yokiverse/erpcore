import { useEffect, useState } from 'react';
import { Save, AlertCircle, Maximize2, Minimize2 } from 'lucide-react';
import {
  Modal,
  LabelTextBox,
  LabelTextArea,
  LabelDropdown,
  CheckBox,
  ReadOnlyCell,
  ActionButton,
  FormHeader,
  FormSection,
} from '../../components/commonItems.tsx';
import {
  ITEM_GROUPS,
  WAREHOUSES,
  UOM_OPTIONS,
  TAX_RATE_OPTIONS,
  VALUATION_METHODS,
  INCOME_ACCOUNTS,
  EXPENSE_ACCOUNTS,
} from '../inventoryMockData.js';
import {
  createItem,
  updateItem,
  fetchItemDetail,
} from '../../components/inventory.js';

export default function CreateItems({
  onCancel,
  onSave,
  editItemCode = null,
  quickMode = false,
  initialName = '',
  defaultWarehouseOverride = 'WH-MAIN',
  defaultItemGroupOverride = 'Products',
}) {
  const isEditMode = Boolean(editItemCode);
  const [expanded, setExpanded] = useState(!quickMode);

  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState(initialName || '');
  const [itemGroup, setItemGroup] = useState(defaultItemGroupOverride || 'Products');
  const [description, setDescription] = useState('');
  const [baseUom, setBaseUom] = useState('Nos');
  const [barcode, setBarcode] = useState('');
  const [defaultWarehouse, setDefaultWarehouse] = useState(defaultWarehouseOverride || 'WH-MAIN');
  const [standardSellingRate, setStandardSellingRate] = useState('0');
  const [valuationRate, setValuationRate] = useState('0');
  const [defaultTaxRate, setDefaultTaxRate] = useState(18);
  const [openingStock, setOpeningStock] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('0');
  const [valuationMethod, setValuationMethod] = useState('Moving Average');
  const [incomeAccount, setIncomeAccount] = useState('4010');
  const [expenseAccount, setExpenseAccount] = useState('5010');
  const [maintainStock, setMaintainStock] = useState(true);
  const [allowSales, setAllowSales] = useState(true);
  const [allowPurchase, setAllowPurchase] = useState(true);
  const [disabled, setDisabled] = useState(false);

  const [loadingDoc, setLoadingDoc] = useState(Boolean(editItemCode));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!editItemCode) return;
    let active = true;
    fetchItemDetail(editItemCode).then((res) => {
      if (!active) return;
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load item details.');
        setLoadingDoc(false);
        return;
      }
      const d = res.data;
      setItemCode(d.item_code || editItemCode);
      setItemName(d.item_name || '');
      setItemGroup(d.item_group || 'Products');
      setDescription(d.description || '');
      setBaseUom(d.base_uom || 'Nos');
      setBarcode(d.barcode || '');
      setDefaultWarehouse(d.default_warehouse || 'WH-MAIN');
      setStandardSellingRate(String(d.standard_selling_rate ?? 0));
      setValuationRate(String(d.valuation_rate ?? 0));
      setDefaultTaxRate(Number(d.default_tax_rate ?? 18));
      setOpeningStock(String(d.opening_stock ?? 0));
      setReorderLevel(String(d.reorder_level ?? 0));
      setValuationMethod(d.valuation_method || 'Moving Average');
      setIncomeAccount(d.income_account || '4010');
      setExpenseAccount(d.expense_account || '5010');
      setMaintainStock(Boolean(d.maintain_stock));
      setAllowSales(Boolean(d.allow_sales));
      setAllowPurchase(Boolean(d.allow_purchase));
      setDisabled(Boolean(d.disabled));
      setLoadingDoc(false);
    });
    return () => { active = false; };
  }, [editItemCode]);

  const handleSubmit = async () => {
    if (!itemCode.trim() || !itemName.trim()) {
      setErrorMsg('Item Code and Item Name are required.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    const payload = {
      itemCode: itemCode.trim(),
      itemName: itemName.trim(),
      itemGroup,
      description,
      baseUom,
      barcode,
      defaultWarehouse,
      standardSellingRate: Number(standardSellingRate) || 0,
      valuationRate: Number(valuationRate) || 0,
      defaultTaxRate: Number(defaultTaxRate) || 0,
      openingStock: Number(openingStock) || 0,
      reorderLevel: Number(reorderLevel) || 0,
      valuationMethod,
      incomeAccount,
      expenseAccount,
      maintainStock,
      allowSales,
      allowPurchase,
      disabled,
    };
    const result = isEditMode
      ? await updateItem(editItemCode, payload)
      : await createItem(payload);
    setSaving(false);
    if (!result.ok) {
      setErrorMsg(result.error || 'Failed to save item.');
      return;
    }
    onSave?.({
      ...result.data,
      item_code: payload.itemCode,
      item_name: payload.itemName,
      item_group: payload.itemGroup,
      description: payload.description,
      base_uom: payload.baseUom,
      default_warehouse: payload.defaultWarehouse,
      standard_selling_rate: payload.standardSellingRate,
      valuation_rate: payload.valuationRate,
      default_tax_rate: payload.defaultTaxRate,
      opening_stock: payload.openingStock,
      income_account: payload.incomeAccount,
      expense_account: payload.expenseAccount,
    });
  };

  const showFullFields = !quickMode || expanded;

  const actionButtons = (
    <>
      <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={onCancel} />
      <ActionButton
        variant="primary"
        icon={<Save size={15} />}
        label={isEditMode ? 'Update Item' : 'Save Item'}
        loading={saving}
        onClick={handleSubmit}
      />
    </>
  );

  const formSections = (
    <>
      {errorMsg && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {showFullFields ? (
        <>
          <FormSection title="Basic Information" columns={3}>
            {isEditMode ? (
              <ReadOnlyCell label="Item Code" value={itemCode} emphasis="strong" />
            ) : (
              <LabelTextBox
                label="Item Code"
                required
                value={itemCode}
                onChange={(e) => setItemCode(e.target.value)}
                placeholder="e.g. ITEM-201"
              />
            )}
            <LabelTextBox
              label="Item Name"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Steel Storage Rack"
            />
            <LabelDropdown
              label="Item Group"
              required
              options={ITEM_GROUPS}
              value={itemGroup}
              clearable={false}
              onChange={(val) => setItemGroup(val || 'Products')}
            />

            <LabelDropdown
              label="Base UOM"
              required
              options={UOM_OPTIONS}
              value={baseUom}
              clearable={false}
              onChange={(val) => setBaseUom(val || 'Nos')}
            />
            <LabelTextBox
              label="Barcode / SKU"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Optional barcode"
            />
            <LabelDropdown
              label="Default Warehouse"
              options={WAREHOUSES}
              value={defaultWarehouse}
              clearable={false}
              onChange={(val) => setDefaultWarehouse(val || 'WH-MAIN')}
            />
          </FormSection>

          <FormSection title="Pricing, Valuation & Stock Settings" columns={3}>
            <LabelTextBox
              label="Standard Selling Rate"
              type="number"
              min="0"
              align="right"
              value={standardSellingRate}
              onChange={(e) => setStandardSellingRate(e.target.value)}
            />
            <LabelTextBox
              label="Valuation / Cost Rate"
              type="number"
              min="0"
              align="right"
              value={valuationRate}
              onChange={(e) => setValuationRate(e.target.value)}
            />
            <LabelDropdown
              label="Default Tax Rate"
              options={TAX_RATE_OPTIONS}
              value={defaultTaxRate}
              clearable={false}
              onChange={(val) => setDefaultTaxRate(Number(val) || 0)}
            />

            {isEditMode ? (
              <ReadOnlyCell label="Opening Stock (initial)" value={openingStock} />
            ) : (
              <LabelTextBox
                label="Opening Stock"
                type="number"
                min="0"
                align="right"
                value={openingStock}
                onChange={(e) => setOpeningStock(e.target.value)}
                placeholder="Initial on-hand qty"
              />
            )}
            <LabelTextBox
              label="Reorder Level"
              type="number"
              min="0"
              align="right"
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
            />
            <LabelDropdown
              label="Valuation Method"
              options={VALUATION_METHODS}
              value={valuationMethod}
              clearable={false}
              onChange={(val) => setValuationMethod(val || 'Moving Average')}
            />

            <LabelDropdown
              label="Income Account"
              options={INCOME_ACCOUNTS}
              value={incomeAccount}
              clearable={false}
              onChange={(val) => setIncomeAccount(val || '4010')}
            />
            <LabelDropdown
              label="Expense / COGS Account"
              options={EXPENSE_ACCOUNTS}
              value={expenseAccount}
              clearable={false}
              onChange={(val) => setExpenseAccount(val || '5010')}
            />
          </FormSection>

          <FormSection title="Description & Flags" columns={2}>
            <LabelTextArea
              label="Description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detailed specification or notes..."
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '8px' }}>
              <CheckBox label="Maintain Stock" checked={maintainStock} onChange={(e) => setMaintainStock(e.target.checked)} />
              <CheckBox label="Allow Sales" checked={allowSales} onChange={(e) => setAllowSales(e.target.checked)} />
              <CheckBox label="Allow Purchase" checked={allowPurchase} onChange={(e) => setAllowPurchase(e.target.checked)} />
              <CheckBox label="Disabled" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
            </div>
          </FormSection>
        </>
      ) : (
        <FormSection title="Essential Details" columns={2}>
          <LabelTextBox
            label="Item Code"
            required
            value={itemCode}
            onChange={(e) => setItemCode(e.target.value)}
            placeholder="e.g. ITEM-201"
          />
          <LabelTextBox
            label="Item Name"
            required
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="e.g. Steel Storage Rack"
          />
          <LabelDropdown
            label="Item Group"
            required
            options={ITEM_GROUPS}
            value={itemGroup}
            clearable={false}
            onChange={(val) => setItemGroup(val || 'Products')}
          />
          <LabelDropdown
            label="Base UOM"
            required
            options={UOM_OPTIONS}
            value={baseUom}
            clearable={false}
            onChange={(val) => setBaseUom(val || 'Nos')}
          />
          <LabelTextBox
            label="Standard Selling Rate"
            type="number"
            min="0"
            align="right"
            value={standardSellingRate}
            onChange={(e) => setStandardSellingRate(e.target.value)}
          />
          <LabelTextBox
            label="Valuation / Cost Rate"
            type="number"
            min="0"
            align="right"
            value={valuationRate}
            onChange={(e) => setValuationRate(e.target.value)}
          />
          <LabelDropdown
            label="Default Tax Rate"
            options={TAX_RATE_OPTIONS}
            value={defaultTaxRate}
            clearable={false}
            onChange={(val) => setDefaultTaxRate(Number(val) || 0)}
          />
          <LabelDropdown
            label="Default Warehouse"
            options={WAREHOUSES}
            value={defaultWarehouse}
            clearable={false}
            onChange={(val) => setDefaultWarehouse(val || 'WH-MAIN')}
          />
          <LabelTextBox
            label="Opening Stock"
            type="number"
            min="0"
            align="right"
            value={openingStock}
            onChange={(e) => setOpeningStock(e.target.value)}
            placeholder="Initial on-hand qty"
          />
          <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: '8px' }}>
            <CheckBox label="Maintain Stock" checked={maintainStock} onChange={(e) => setMaintainStock(e.target.checked)} />
          </div>
        </FormSection>
      )}
    </>
  );

  if (quickMode) {
    return (
      <Modal
        open
        onClose={onCancel}
        width={expanded ? 960 : 620}
        title={expanded ? 'Create Item — Full Form' : 'Quick Create Item'}
        subtitle={
          expanded
            ? 'All item settings are visible below. Save to add and select immediately.'
            : 'Enter the essentials or expand to configure all fields.'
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
          {formSections}
        </div>
      </Modal>
    );
  }

  if (loadingDoc) {
    return <div className="erp-empty-workspace">Loading {editItemCode}...</div>;
  }

  return (
    <div className="erp-form-wrapper">
      <FormHeader
        title={isEditMode ? 'Edit Item' : 'New Item'}
        subtitle={isEditMode ? `Item Code: ${editItemCode}` : 'Create an inventory item master record'}
        status={disabled ? 'Disabled' : 'Active'}
        statusTone={disabled ? 'warning' : 'submitted'}
        onBack={onCancel}
        actions={actionButtons}
      />

      {formSections}

      <div className="erp-form-footer-bar" style={{ justifyContent: 'flex-end' }}>
        <div className="erp-form-header-actions">{actionButtons}</div>
      </div>
    </div>
  );
}
