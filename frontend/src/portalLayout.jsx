import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  ShoppingCart,
  Boxes,
  Factory,
  IdCard,
  Landmark,
  FileBarChart2,
  Users,
  Truck,
  UserCog,
  LayoutGrid,
  ChevronRight,
  LogOut,
  Building2,
  Settings2,
  X,
  Check,
  RotateCcw,
  Sun,
  Moon,
  Monitor,
  Sparkles,
  LayoutTemplate,
  ShieldAlert,
} from 'lucide-react';
import { routes, matchRoute, navigate, normalizePath } from './route.js';
import { fetchMe, getStoredToken, logoutUser } from './components/auth.js';
import {
  PermissionsProvider,
  MODULE_RESOURCE_KEYS,
  fetchMyPermissions,
} from './components/permissions.js';
import { queryClient } from './components/queryClient.js';
import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import './portal.css';

const ROUTE_ICONS = {
  '/dashboard': LayoutDashboard,
  '/sales': ShoppingBag,
  '/purchase': ShoppingCart,
  '/inventory': Boxes,
  '/manufacturing': Factory,
  '/hrm': IdCard,
  '/accounts': Landmark,
  '/reports': FileBarChart2,
  '/customer': Users,
  '/supplier': Truck,
  '/users': UserCog,
};

const PUBLIC_PATHS = new Set(['/', '/login', '/signup']);

const UI_PREFS_KEY = 'erp_core_ui_prefs';
const DEFAULT_UI_PREFS = {
  style: 'classic', // 'classic' | 'modern'
  mode: 'system', // 'system' | 'light' | 'dark'
  density: 'comfortable', // 'comfortable' | 'compact'
  accent: 'indigo', // 'indigo' | 'blue' | 'emerald' | 'teal' | 'slate'
};

const ACCENT_PRESETS = [
  { id: 'indigo', label: 'Indigo', color: '#4f46e5' },
  { id: 'blue', label: 'Ocean Blue', color: '#2563eb' },
  { id: 'emerald', label: 'Emerald', color: '#059669' },
  { id: 'teal', label: 'Teal', color: '#0d9488' },
  { id: 'slate', label: 'Slate', color: '#334155' },
];

function loadUiPrefs() {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return { ...DEFAULT_UI_PREFS };
    return { ...DEFAULT_UI_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

function applyUiPrefs(prefs) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-ui-style', prefs.style || 'classic');
  root.setAttribute('data-ui-mode', prefs.mode || 'system');
  root.setAttribute('data-ui-density', prefs.density || 'comfortable');
  root.setAttribute('data-ui-accent', prefs.accent || 'indigo');
}

// Apply saved theme immediately before first React paint to avoid flicker
applyUiPrefs(loadUiPrefs());

export function PortalLayout() {
  const [pathname, setPathname] = useState(() => normalizePath(window.location.pathname));
  const [uiPrefs, setUiPrefs] = useState(loadUiPrefs);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authState, setAuthState] = useState(() => ({
    checking: Boolean(getStoredToken()),
    user: null,
    company: null,
    permissions: null,
  }));

  const updateUiPref = (key, value) => {
    setUiPrefs((prev) => {
      const next = { ...prev, [key]: value };
      applyUiPrefs(next);
      try {
        window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const resetUiPrefs = () => {
    setUiPrefs({ ...DEFAULT_UI_PREFS });
    applyUiPrefs(DEFAULT_UI_PREFS);
    try {
      window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(DEFAULT_UI_PREFS));
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    const handleLocationChange = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    const handleUnauthorized = () => {
      queryClient.clear();
      setAuthState({ checking: false, user: null, company: null, permissions: null });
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
        setAuthState({
          checking: false,
          user: res.data.user,
          company: res.data.company,
          permissions: res.data.permissions || null,
        });
      } else {
        setAuthState({ checking: false, user: null, company: null, permissions: null });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const isAuthenticated = Boolean(authState.user && authState.company);

  const canAccessPath = (routePath, permState) => {
    if (!permState) return true;
    if (permState.is_owner || permState.role === 'Owner') return true;
    const keys = MODULE_RESOURCE_KEYS[routePath];
    if (!keys || keys.length === 0) return true;
    const perms = permState.permissions || {};
    return keys.some((rk) => Boolean(perms[rk]?.read));
  };

  useEffect(() => {
    if (authState.checking) return;
    if (!isAuthenticated && !PUBLIC_PATHS.has(pathname)) {
      window.history.replaceState({}, '', '/login');
      window.dispatchEvent(new PopStateEvent('popstate'));
    } else if (isAuthenticated && PUBLIC_PATHS.has(pathname)) {
      const firstAllowed =
        routes.find((r) => canAccessPath(r.path, authState.permissions))?.path || '/dashboard';
      window.history.replaceState({}, '', firstAllowed);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }, [authState.checking, authState.permissions, isAuthenticated, pathname]);

  const handleAuthenticated = (data) => {
    const perms = data.permissions || null;
    setAuthState({
      checking: false,
      user: data.user,
      company: data.company,
      permissions: perms,
    });
    const firstAllowed =
      routes.find((r) => canAccessPath(r.path, perms))?.path || '/dashboard';
    navigate(firstAllowed);
  };

  const refreshPermissions = async () => {
    const res = await fetchMyPermissions();
    if (res.ok && res.data) {
      setAuthState((prev) => ({ ...prev, permissions: res.data }));
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    queryClient.clear();
    setAuthState({ checking: false, user: null, company: null, permissions: null });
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

  const visibleRoutes = routes.filter((r) => canAccessPath(r.path, authState.permissions));
  const defaultRoute = visibleRoutes[0] || routes[0];
  const matchedRoute = matchRoute(pathname);
  const activeRoute = matchedRoute || defaultRoute;
  const isRouteAllowed = activeRoute ? canAccessPath(activeRoute.path, authState.permissions) : false;
  const ActiveComponent = isRouteAllowed ? activeRoute?.component ?? null : null;

  return (
    <PermissionsProvider value={authState.permissions} onRefresh={refreshPermissions}>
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
          {visibleRoutes.map((route) => {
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
          <button
            type="button"
            className="erp-nav-item erp-settings-trigger"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open Workspace Settings"
          >
            <Settings2 size={16} strokeWidth={1.9} aria-hidden="true" />
            <span>Settings</span>
            <span className="erp-ui-mode-chip">
              {uiPrefs.style === 'modern' ? 'Modern' : 'Classic'}
            </span>
          </button>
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
            <span className="erp-topbar-current">{activeRoute?.name ?? 'Dashboard'}</span>
          </div>
          <div className="erp-topbar-actions">
            <button
              type="button"
              className="erp-topbar-settings-btn"
              onClick={() => setSettingsOpen(true)}
              title="Appearance & UI Settings"
            >
              <Settings2 size={15} />
              <span>{uiPrefs.style === 'modern' ? 'Modern UI' : 'Classic UI'}</span>
            </button>
          </div>
        </header>

        <main className="erp-content-area">
          {ActiveComponent ? (
            <ActiveComponent currentUser={authState.user} />
          ) : (
            <section className="erp-module">
              <div
                className="erp-module-card"
                style={{
                  padding: '48px 28px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <ShieldAlert size={36} color="#dc2626" />
                <h1 className="erp-module-title" style={{ margin: 0 }}>Access Restricted</h1>
                <p className="erp-module-subtitle" style={{ margin: 0, maxWidth: '460px' }}>
                  Your account does not have permission to view <strong>{activeRoute?.name || 'this module'}</strong>. Contact your company Owner or Admin to request access.
                </p>
                {visibleRoutes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate(visibleRoutes[0].path)}
                    style={{
                      marginTop: '8px',
                      padding: '8px 16px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                      color: '#0f172a',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Go to {visibleRoutes[0].name}
                  </button>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {settingsOpen && (
        <div
          className="erp-settings-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace Settings"
          onClick={() => setSettingsOpen(false)}
        >
          <aside className="erp-settings-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="erp-settings-drawer-header">
              <div>
                <h2 className="erp-settings-title">Settings</h2>
                <p className="erp-settings-subtitle">Customize your workspace look & feel</p>
              </div>
              <button
                type="button"
                className="erp-settings-close"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close Settings"
              >
                <X size={18} />
              </button>
            </div>

            <div className="erp-settings-body">
              {/* UI Style: Classic vs Modern */}
              <div className="erp-settings-group">
                <div className="erp-settings-label">Interface Style</div>
                <div className="erp-style-cards">
                  <button
                    type="button"
                    className={`erp-style-card ${uiPrefs.style === 'classic' ? 'selected' : ''}`}
                    onClick={() => updateUiPref('style', 'classic')}
                  >
                    <div className="erp-style-card-top">
                      <LayoutTemplate size={18} />
                      {uiPrefs.style === 'classic' && <Check size={15} className="erp-style-check" />}
                    </div>
                    <div className="erp-style-card-title">Classic UI</div>
                    <div className="erp-style-card-desc">Neat traditional ERP structure with crisp borders.</div>
                  </button>

                  <button
                    type="button"
                    className={`erp-style-card ${uiPrefs.style === 'modern' ? 'selected' : ''}`}
                    onClick={() => updateUiPref('style', 'modern')}
                  >
                    <div className="erp-style-card-top">
                      <Sparkles size={18} />
                      {uiPrefs.style === 'modern' && <Check size={15} className="erp-style-check" />}
                    </div>
                    <div className="erp-style-card-title">Modern UI</div>
                    <div className="erp-style-card-desc">Soft layered depth, pill tabs, glass bar & airy rhythm.</div>
                  </button>
                </div>
              </div>

              {/* Color Mode */}
              <div className="erp-settings-group">
                <div className="erp-settings-label">Color Mode</div>
                <div className="erp-segmented-row">
                  {[
                    { id: 'system', label: 'System', Icon: Monitor },
                    { id: 'light', label: 'Light', Icon: Sun },
                    { id: 'dark', label: 'Dark', Icon: Moon },
                  ].map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className={`erp-seg-btn ${uiPrefs.mode === id ? 'selected' : ''}`}
                      onClick={() => updateUiPref('mode', id)}
                    >
                      <Icon size={14} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Density */}
              <div className="erp-settings-group">
                <div className="erp-settings-label">Workspace Density</div>
                <div className="erp-segmented-row">
                  {[
                    { id: 'comfortable', label: 'Comfortable' },
                    { id: 'compact', label: 'Compact' },
                  ].map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      className={`erp-seg-btn ${uiPrefs.density === id ? 'selected' : ''}`}
                      onClick={() => updateUiPref('density', id)}
                    >
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Accent Color */}
              <div className="erp-settings-group">
                <div className="erp-settings-label">Brand Accent Color</div>
                <div className="erp-accent-grid">
                  {ACCENT_PRESETS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`erp-accent-swatch ${uiPrefs.accent === a.id ? 'selected' : ''}`}
                      onClick={() => updateUiPref('accent', a.id)}
                      title={a.label}
                    >
                      <span className="erp-accent-dot" style={{ background: a.color }}>
                        {uiPrefs.accent === a.id && <Check size={12} color="#fff" />}
                      </span>
                      <span>{a.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="erp-settings-footer">
              <button type="button" className="erp-settings-reset" onClick={resetUiPrefs}>
                <RotateCcw size={14} />
                <span>Reset to Classic Defaults</span>
              </button>
              <button type="button" className="erp-settings-done" onClick={() => setSettingsOpen(false)}>
                Done
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
    </PermissionsProvider>
  );
}

export default PortalLayout;
