import TabCustomer from '../customer/tab_forms/Tab_Customer.jsx';

export function Customer() {
  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Customer</h1>
        <p className="erp-module-subtitle">
          Manage customer accounts, addresses, credit limits, and primary contacts.
        </p>
      </div>

      <div className="erp-module-card">
        <div className="erp-tab-panel">
          <TabCustomer />
        </div>
      </div>
    </section>
  );
}

export default Customer;
