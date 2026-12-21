import TabSupplier from '../supplier/tab_forms/Tab_Supplier.jsx';

export function Supplier() {
  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Supplier</h1>
        <p className="erp-module-subtitle">
          Manage supplier accounts, bank details, addresses, and primary contacts.
        </p>
      </div>

      <div className="erp-module-card">
        <div className="erp-tab-panel">
          <TabSupplier />
        </div>
      </div>
    </section>
  );
}

export default Supplier;
