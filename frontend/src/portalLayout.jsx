import { useEffect, useState } from 'react';
import { ShoppingBag, ShoppingCart, LayoutGrid, ChevronRight } from 'lucide-react';
import { routes, matchRoute, navigate, normalizePath } from './route.js';
import './portal.css';

const ROUTE_ICONS = {
  '/sales': ShoppingBag,
  '/purchase': ShoppingCart,
};

export function PortalLayout() {
  const [pathname, setPathname] = useState(() => normalizePath(window.location.pathname));

  useEffect(() => {
    const handleLocationChange = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handleLocationChange);
    return () => window.removeEventListener('popstate', handleLocationChange);
  }, []);

  const defaultRoute = routes[0];
  const matchedRoute = matchRoute(pathname);
  const activeRoute = matchedRoute || defaultRoute;

  useEffect(() => {
    if (!matchedRoute && defaultRoute) {
      window.history.replaceState({}, '', defaultRoute.path);
    }
  }, [matchedRoute, defaultRoute]);

  const ActiveComponent = activeRoute?.component ?? null;

  return (
    <div className="erp-shell">
      <aside className="erp-sidebar" aria-label="Sidebar Navigation">
        <div className="erp-brand">
          <div className="erp-brand-mark" aria-hidden="true">
            EC
          </div>
          <div className="erp-brand-text">
            <span className="erp-brand-title">ERP Core</span>
            <span className="erp-brand-subtitle">Business Workspace</span>
          </div>
        </div>

        <div className="erp-nav-section-label">Modules</div>
        <nav className="erp-sidebar-nav" aria-label="Main Modules">
          {routes.map((route) => {
            const isActive = activeRoute?.path === route.path;
            const Icon = ROUTE_ICONS[route.path] || LayoutGrid;
            return (
              <a
                key={route.path}
                href={route.path}
                aria-current={isActive ? 'page' : undefined}
                className={`erp-nav-item ${isActive ? 'active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(route.path);
                }}
              >
                <Icon size={17} strokeWidth={isActive ? 2.1 : 1.8} aria-hidden="true" />
                <span>{route.name}</span>
              </a>
            );
          })}
        </nav>
      </aside>

      <div className="erp-main-column">
        <header className="erp-topbar">
          <div className="erp-topbar-breadcrumb" aria-label="Breadcrumb">
            <span>Workspace</span>
            <ChevronRight size={14} aria-hidden="true" />
            <span className="erp-topbar-current">{activeRoute?.name ?? 'Sales'}</span>
          </div>
        </header>

        <main className="erp-content-area">
          {ActiveComponent ? <ActiveComponent /> : null}
        </main>
      </div>
    </div>
  );
}

export default PortalLayout;
