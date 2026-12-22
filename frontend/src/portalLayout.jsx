import { useEffect, useState } from 'react';
import {
  ShoppingBag,
  ShoppingCart,
  Boxes,
  Factory,
  IdCard,
  Landmark,
  Users,
  Truck,
  UserCog,
  LayoutGrid,
  ChevronRight,
  LogOut,
  Building2,
} from 'lucide-react';
import { routes, matchRoute, navigate, normalizePath } from './route.js';
import { fetchMe, getStoredToken, logoutUser } from './components/auth.js';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import './portal.css';

const ROUTE_ICONS = {
  '/sales': ShoppingBag,
  '/purchase': ShoppingCart,
  '/inventory': Boxes,
  '/manufacturing': Factory,
  '/hrm': IdCard,
  '/accounts': Landmark,
  '/customer': Users,
  '/supplier': Truck,
  '/users': UserCog,
};

const PUBLIC_PATHS = new Set(['/', '/login', '/signup']);

export function PortalLayout() {
  const [pathname, setPathname] = useState(() => normalizePath(window.location.pathname));
  const [authState, setAuthState] = useState(() => ({
    checking: Boolean(getStoredToken()),
    user: null,
    company: null,
  }));

  useEffect(() => {
    const handleLocationChange = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    const handleUnauthorized = () => {
      setAuthState({ checking: false, user: null, company: null });
      navigate('/login');
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('erp-auth-unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('erp-auth-unauthorized', handleUnauthorized);
    };
  }, []);

  useEffect(() => {
    if (!getStoredToken()) return;
    let active = true;
    fetchMe().then((res) => {
      if (!active) return;
      if (res.ok && res.data?.user && res.data?.company) {
        setAuthState({ checking: false, user: res.data.user, company: res.data.company });
      } else {
        setAuthState({ checking: false, user: null, company: null });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const isAuthenticated = Boolean(authState.user && authState.company);

  useEffect(() => {
    if (authState.checking) return;
    if (!isAuthenticated && !PUBLIC_PATHS.has(pathname)) {
      window.history.replaceState({}, '', '/login');
      window.dispatchEvent(new PopStateEvent('popstate'));
    } else if (isAuthenticated && PUBLIC_PATHS.has(pathname)) {
      window.history.replaceState({}, '', '/sales');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }, [authState.checking, isAuthenticated, pathname]);

  const handleAuthenticated = (data) => {
    setAuthState({ checking: false, user: data.user, company: data.company });
    navigate('/sales');
  };

  const handleLogout = async () => {
    await logoutUser();
    setAuthState({ checking: false, user: null, company: null });
    navigate('/');
  };

  if (authState.checking) {
    return (
      <div className="erp-auth-loading">
        <div className="erp-brand-mark">EC</div>
        <span>Loading ERP Core...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (pathname === '/login') return <LoginPage onAuthenticated={handleAuthenticated} />;
    if (pathname === '/signup') return <SignupPage onAuthenticated={handleAuthenticated} />;
    return <LandingPage />;
  }

  const defaultRoute = routes[0];
  const matchedRoute = matchRoute(pathname);
  const activeRoute = matchedRoute || defaultRoute;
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
            <span className="erp-brand-subtitle">{authState.company?.company_name || 'Business Workspace'}</span>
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

        <div className="erp-sidebar-footer">
          <div className="erp-sidebar-company">
            <Building2 size={14} aria-hidden="true" />
            <span>{authState.company?.company_name}</span>
          </div>
          <div className="erp-sidebar-user">
            <div className="erp-sidebar-user-meta">
              <span className="erp-sidebar-user-name">{authState.user?.full_name}</span>
              <span className="erp-sidebar-user-role">{authState.user?.role} · {authState.user?.email}</span>
            </div>
            <button
              type="button"
              className="erp-sidebar-logout"
              onClick={handleLogout}
              title="Logout"
              aria-label="Logout"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      <div className="erp-main-column">
        <header className="erp-topbar">
          <div className="erp-topbar-breadcrumb" aria-label="Breadcrumb">
            <span>{authState.company?.company_name || 'Workspace'}</span>
            <ChevronRight size={14} aria-hidden="true" />
            <span className="erp-topbar-current">{activeRoute?.name ?? 'Sales'}</span>
          </div>
        </header>

        <main className="erp-content-area">
          {ActiveComponent ? <ActiveComponent currentUser={authState.user} /> : null}
        </main>
      </div>
    </div>
  );
}

export default PortalLayout;
