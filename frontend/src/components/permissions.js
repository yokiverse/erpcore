import { createContext, createElement, useCallback, useContext, useMemo } from 'react';
import apiClient from './apiClient.js';

function extractError(err) {
  if (err?.response?.data?.error) return err.response.data.error;
  if (typeof err?.response?.data === 'string' && err.response.data.trim()) {
    return err.response.data;
  }
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Please check that the backend service is running.';
  }
  return err?.message || 'Unexpected error communicating with the server.';
}

// ============================================================================
// API CONNECTORS
// ============================================================================
export async function fetchPermissionCatalog() {
  try {
    const res = await apiClient.get('/company/permissions/catalog/');
    return {
      ok: true,
      data: {
        resources: res.data?.resources || [],
        presets: res.data?.presets || [],
      },
      error: null,
    };
  } catch (err) {
    return { ok: false, data: { resources: [], presets: [] }, error: extractError(err) };
  }
}

export async function fetchMyPermissions() {
  try {
    const res = await apiClient.get('/company/permissions/me/');
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function fetchUserPermissions(userId) {
  try {
    const res = await apiClient.get(`/company/permissions/${userId}/`);
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function saveUserPermissions(userId, permissions) {
  try {
    const res = await apiClient.put(`/company/permissions/${userId}/`, { permissions });
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

export async function applyUserPreset(userId, presetKey) {
  try {
    const res = await apiClient.post(`/company/permissions/${userId}/preset/`, {
      preset: presetKey,
    });
    return { ok: true, data: res.data, error: null };
  } catch (err) {
    return { ok: false, data: null, error: extractError(err) };
  }
}

// ============================================================================
// ROUTE -> RESOURCE KEYS MAP
// ============================================================================
export const MODULE_RESOURCE_KEYS = {
  '/dashboard': ['dashboard.owner'],
  '/sales': ['sales.order', 'sales.delivery', 'sales.invoice', 'sales.payment', 'sales.return'],
  '/purchase': ['purchase.order', 'purchase.receipt', 'purchase.invoice', 'purchase.payment', 'purchase.return'],
  '/inventory': [
    'inventory.items',
    'inventory.adjustment',
    'inventory.disposal',
    'inventory.transfer',
    'inventory.stock_moves',
  ],
  '/manufacturing': [
    'manufacturing.bom',
    'manufacturing.work_order',
    'manufacturing.material_issue',
    'manufacturing.production_entry',
  ],
  '/hrm': ['hrm.employees', 'hrm.attendance', 'hrm.leave', 'hrm.payroll', 'hrm.setup'],
  '/accounts': [
    'accounts.gl',
    'accounts.journal',
    'accounts.banking',
    'accounts.coa',
    'accounts.reports',
    'accounts.setup',
  ],
  '/reports': ['reports.center'],
  '/customer': [
    'crm.pipeline',
    'crm.leads',
    'crm.opportunities',
    'crm.quotations',
    'crm.activities',
    'crm.customers',
    'crm.setup',
  ],
  '/supplier': ['supplier.suppliers'],
  '/users': ['users.members', 'users.permissions', 'users.activity_log'],
};

// Fallback permissive context for isolated previews/stories outside PortalLayout
const DEFAULT_CONTEXT = {
  loading: false,
  isOwner: true,
  role: 'Owner',
  hasFullAccess: true,
  permissions: {},
  can: () => true,
  canRead: () => true,
  canCreate: () => true,
  canEdit: () => true,
  canDelete: () => true,
  canAccessModule: () => true,
  refreshPermissions: async () => {},
};

const PermissionsContext = createContext(DEFAULT_CONTEXT);

export function PermissionsProvider({ value, onRefresh, children }) {
  const isOwner = Boolean(value?.is_owner || value?.role === 'Owner');
  const hasFullAccess = Boolean(isOwner || value?.has_full_access);
  const perms = useMemo(() => value?.permissions || {}, [value]);

  const can = useCallback(
    (resourceKey, action = 'read') => {
      if (isOwner) return true;
      if (!resourceKey) return true;
      const row = perms[resourceKey];
      if (!row) return false;
      return Boolean(row[action]);
    },
    [isOwner, perms]
  );

  const canRead = useCallback((rk) => can(rk, 'read'), [can]);
  const canCreate = useCallback((rk) => can(rk, 'create'), [can]);
  const canEdit = useCallback((rk) => can(rk, 'edit'), [can]);
  const canDelete = useCallback((rk) => can(rk, 'delete'), [can]);

  const canAccessModule = useCallback(
    (routePath) => {
      if (isOwner) return true;
      const keys = MODULE_RESOURCE_KEYS[routePath];
      if (!keys || keys.length === 0) return true;
      return keys.some((rk) => Boolean(perms[rk]?.read));
    },
    [isOwner, perms]
  );

  const refreshPermissions = useCallback(async () => {
    if (typeof onRefresh === 'function') {
      await onRefresh();
    }
  }, [onRefresh]);

  const ctx = useMemo(
    () => ({
      loading: false,
      isOwner,
      role: value?.role || 'User',
      hasFullAccess,
      permissions: perms,
      can,
      canRead,
      canCreate,
      canEdit,
      canDelete,
      canAccessModule,
      refreshPermissions,
    }),
    [
      isOwner,
      value?.role,
      hasFullAccess,
      perms,
      can,
      canRead,
      canCreate,
      canEdit,
      canDelete,
      canAccessModule,
      refreshPermissions,
    ]
  );

  return createElement(PermissionsContext.Provider, { value: ctx }, children);
}

export function usePermissions() {
  return useContext(PermissionsContext);
}
