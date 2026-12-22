import Dashboard from './main/dashboard.jsx';
import Sales from './main/sales.jsx';
import Purchase from './main/purchase.jsx';
import Inventory from './main/inventory.jsx';
import Manufacturing from './main/manufacturing.jsx';
import Hrm from './main/hrm.jsx';
import Accounts from './main/accounts.jsx';
import Reports from './main/reports.jsx';
import Customer from './main/customer.jsx';
import Supplier from './main/supplier.jsx';
import UsersPage from './main/users.jsx';

/**
 * Central protected workspace route registry.
 */
export const routes = [
  {
    path: '/dashboard',
    name: 'Dashboard',
    component: Dashboard,
  },
  {
    path: '/sales',
    name: 'Sales',
    component: Sales,
  },
  {
    path: '/purchase',
    name: 'Purchase',
    component: Purchase,
  },
  {
    path: '/inventory',
    name: 'Inventory',
    component: Inventory,
  },
  {
    path: '/manufacturing',
    name: 'Manufacturing',
    component: Manufacturing,
  },
  {
    path: '/hrm',
    name: 'HRM',
    component: Hrm,
  },
  {
    path: '/accounts',
    name: 'Accounts',
    component: Accounts,
  },
  {
    path: '/reports',
    name: 'Reports',
    component: Reports,
  },
  {
    path: '/customer',
    name: 'CRM & Customers',
    component: Customer,
  },
  {
    path: '/supplier',
    name: 'Supplier',
    component: Supplier,
  },
  {
    path: '/users',
    name: 'Users',
    component: UsersPage,
  },
];

export function normalizePath(pathname = '/') {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

export function matchRoute(pathname = '/') {
  const normalized = normalizePath(pathname);
  return routes.find((route) => normalizePath(route.path) === normalized) || null;
}

export function navigate(path) {
  const target = normalizePath(path);
  if (normalizePath(window.location.pathname) === target) return;
  window.history.pushState({}, '', target);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export default routes;
