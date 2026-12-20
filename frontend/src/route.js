import Sales from './main/sales.jsx';
import Purchase from './main/purchase.jsx';

/**
 * Central frontend route registry.
 * Add new module routes here (e.g. '/inventory', '/accounting').
 */
export const routes = [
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
