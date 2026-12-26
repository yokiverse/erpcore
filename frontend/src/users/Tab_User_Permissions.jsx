import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  ActionButton,
  LabelDropdown,
} from '../components/commonItems.tsx';
import {
  applyUserPreset,
  fetchPermissionCatalog,
  fetchUserPermissions,
  saveUserPermissions,
  usePermissions,
} from '../components/permissions.js';

const ACTIONS = [
  { key: 'read', label: 'Read (Tab)' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit / Revise' },
  { key: 'delete', label: 'Delete' },
];

function cloneMap(map) {
  const out = {};
  if (!map) return out;
  Object.keys(map).forEach((k) => {
    out[k] = {
      read: Boolean(map[k]?.read),
      create: Boolean(map[k]?.create),
      edit: Boolean(map[k]?.edit),
      delete: Boolean(map[k]?.delete),
    };
  });
  return out;
}

function countDiffs(a, b, resources) {
  let n = 0;
  for (const res of resources) {
    const ra = a[res.resource_key] || {};
    const rb = b[res.resource_key] || {};
    for (const act of res.supports) {
      if (Boolean(ra[act]) !== Boolean(rb[act])) n += 1;
    }
  }
  return n;
}

export function TabUserPermissions({ users = [], initialUserId = null, currentUser }) {
  const { canEdit, refreshPermissions } = usePermissions();
  const canModifyPerms = canEdit('users.permissions');

  const [resources, setResources] = useState([]);
  const [presets, setPresets] = useState([]);
  const [catalogError, setCatalogError] = useState('');

  const [pickedUserId, setPickedUserId] = useState(() =>
    initialUserId ? String(initialUserId) : ''
  );
  const selectedUserId = useMemo(() => {
    if (pickedUserId && users.some((u) => String(u.id) === pickedUserId)) {
      return pickedUserId;
    }
    if (initialUserId) return String(initialUserId);
    const nonOwner = users.find((u) => u.role !== 'Owner');
    return (nonOwner || users[0]) ? String((nonOwner || users[0]).id) : '';
  }, [pickedUserId, initialUserId, users]);
  const [selectedPreset, setSelectedPreset] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const [meta, setMeta] = useState({
    is_owner: false,
    is_customized: false,
    role: 'User',
  });
  const [originalMap, setOriginalMap] = useState({});
  const [draftMap, setDraftMap] = useState({});
  const [loadingUser, setLoadingUser] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applyingPreset, setApplyingPreset] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Load 43-resource catalog & starter presets once
  useEffect(() => {
    let active = true;
    fetchPermissionCatalog().then((res) => {
      if (!active) return;
      if (res.ok) {
        setResources(res.data.resources || []);
        setPresets(res.data.presets || []);
        setCatalogError('');
      } else {
        setCatalogError(res.error || 'Could not load permissions catalog.');
      }
    });
    return () => { active = false; };
  }, []);

  const loadTargetPermissions = useCallback(async (uid) => {
    if (!uid) return;
    setLoadingUser(true);
    setErrorMsg('');
    setSuccessMsg('');
    const res = await fetchUserPermissions(uid);
    if (res.ok && res.data) {
      const permCopy = cloneMap(res.data.permissions);
      setOriginalMap(permCopy);
      setDraftMap(cloneMap(permCopy));
      setMeta({
        is_owner: Boolean(res.data.is_owner),
        is_customized: Boolean(res.data.is_customized),
        role: res.data.role || 'User',
      });
    } else {
      setErrorMsg(res.error || 'Could not load user permissions.');
    }
    setLoadingUser(false);
  }, []);

  useEffect(() => {
    if (!selectedUserId) return;
    let active = true;
    fetchUserPermissions(selectedUserId).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const permCopy = cloneMap(res.data.permissions);
        setOriginalMap(permCopy);
        setDraftMap(cloneMap(permCopy));
        setMeta({
          is_owner: Boolean(res.data.is_owner),
          is_customized: Boolean(res.data.is_customized),
          role: res.data.role || 'User',
        });
        setErrorMsg('');
      } else {
        setErrorMsg(res.error || 'Could not load user permissions.');
      }
      setLoadingUser(false);
    });
    return () => { active = false; };
  }, [selectedUserId]);

  const selectedUserObj = useMemo(
    () => users.find((u) => String(u.id) === String(selectedUserId)) || null,
    [users, selectedUserId]
  );

  const isLocked = meta.is_owner || !canModifyPerms;

  const userOptions = useMemo(
    () =>
      users.map((u) => ({
        value: String(u.id),
        label: `${u.full_name} (${u.role})`,
        sublabel: u.email,
      })),
    [users]
  );

  const presetOptions = useMemo(
    () =>
      presets.map((p) => ({
        value: p.key,
        label: p.label,
        sublabel: p.description,
      })),
    [presets]
  );

  // Filter & group resources by module
  const groupedModules = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const groups = [];
    const byKey = new Map();
    for (const res of resources) {
      if (
        q &&
        !res.label.toLowerCase().includes(q) &&
        !res.module_label.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!byKey.has(res.module_key)) {
        const entry = {
          module_key: res.module_key,
          module_label: res.module_label,
          items: [],
        };
        byKey.set(res.module_key, entry);
        groups.push(entry);
      }
      byKey.get(res.module_key).items.push(res);
    }
    return groups;
  }, [resources, searchTerm]);

  const unsavedCount = useMemo(
    () => countDiffs(originalMap, draftMap, resources),
    [originalMap, draftMap, resources]
  );

  // Smart cell toggle with Read <-> Create/Edit/Delete coupling
  const toggleCell = (res, action) => {
    if (isLocked || !res.supports.includes(action)) return;
    setSuccessMsg('');
    setDraftMap((prev) => {
      const next = cloneMap(prev);
      const row = next[res.resource_key] || { read: false, create: false, edit: false, delete: false };
      const targetVal = !row[action];
      row[action] = targetVal;
      if (action === 'read' && !targetVal) {
        row.create = false;
        row.edit = false;
        row.delete = false;
      } else if (action !== 'read' && targetVal) {
        row.read = true;
      }
      next[res.resource_key] = row;
      return next;
    });
  };

  // Toggle every supported action on one row
  const toggleRowAll = (res) => {
    if (isLocked) return;
    setSuccessMsg('');
    setDraftMap((prev) => {
      const next = cloneMap(prev);
      const row = next[res.resource_key] || { read: false, create: false, edit: false, delete: false };
      const allOn = res.supports.every((act) => Boolean(row[act]));
      const targetVal = !allOn;
      res.supports.forEach((act) => {
        row[act] = targetVal;
      });
      next[res.resource_key] = row;
      return next;
    });
  };

  // Toggle every supported action in one module group
  const toggleModuleAll = (group) => {
    if (isLocked) return;
    setSuccessMsg('');
    setDraftMap((prev) => {
      const next = cloneMap(prev);
      const allOn = group.items.every((res) =>
        res.supports.every((act) => Boolean(next[res.resource_key]?.[act]))
      );
      const targetVal = !allOn;
      group.items.forEach((res) => {
        const row = next[res.resource_key] || { read: false, create: false, edit: false, delete: false };
        res.supports.forEach((act) => {
          row[act] = targetVal;
        });
        next[res.resource_key] = row;
      });
      return next;
    });
  };

  // Column header master toggle across visible rows
  const toggleColumnAll = (action) => {
    if (isLocked) return;
    setSuccessMsg('');
    const visibleItems = groupedModules.flatMap((g) => g.items);
    const eligible = visibleItems.filter((res) => res.supports.includes(action));
    if (eligible.length === 0) return;
    setDraftMap((prev) => {
      const next = cloneMap(prev);
      const allOn = eligible.every((res) => Boolean(next[res.resource_key]?.[action]));
      const targetVal = !allOn;
      eligible.forEach((res) => {
        const row = next[res.resource_key] || { read: false, create: false, edit: false, delete: false };
        row[action] = targetVal;
        if (action === 'read' && !targetVal) {
          row.create = false;
          row.edit = false;
          row.delete = false;
        } else if (action !== 'read' && targetVal) {
          row.read = true;
        }
        next[res.resource_key] = row;
      });
      return next;
    });
  };

  const handleSave = async () => {
    if (!selectedUserId || isLocked) return;
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    const res = await saveUserPermissions(selectedUserId, draftMap);
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save permissions.');
      return;
    }
    const permCopy = cloneMap(res.data.permissions);
    setOriginalMap(permCopy);
    setDraftMap(cloneMap(permCopy));
    setMeta((prev) => ({ ...prev, is_customized: true }));
    setSuccessMsg(`Saved permissions for ${selectedUserObj?.full_name || 'user'}.`);
    if (String(currentUser?.id) === String(selectedUserId)) {
      await refreshPermissions();
    }
  };

  const handleApplyPreset = async () => {
    if (!selectedUserId || !selectedPreset || isLocked) return;
    setApplyingPreset(true);
    setErrorMsg('');
    setSuccessMsg('');
    const res = await applyUserPreset(selectedUserId, selectedPreset);
    setApplyingPreset(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not apply preset.');
      return;
    }
    const permCopy = cloneMap(res.data.permissions);
    setOriginalMap(permCopy);
    setDraftMap(cloneMap(permCopy));
    setMeta((prev) => ({ ...prev, is_customized: true }));
    const presetLabel = presets.find((p) => p.key === selectedPreset)?.label || selectedPreset;
    setSuccessMsg(`Applied "${presetLabel}" preset to ${selectedUserObj?.full_name || 'user'}.`);
    setSelectedPreset('');
    if (String(currentUser?.id) === String(selectedUserId)) {
      await refreshPermissions();
    }
  };

  const visibleItems = groupedModules.flatMap((g) => g.items);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="erp-tab-header">
        <div className="erp-tab-title-group">
          <h2 className="erp-tab-title">User Permissions</h2>
          <p className="erp-tab-desc">
            Control Read (tab visibility), Create, Edit / Revise, and Delete access for every module and transaction.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {selectedUserObj && (
            <button
              type="button"
              className="erp-icon-btn"
              title="Reload permissions"
              onClick={() => loadTargetPermissions(selectedUserId)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 11px',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                background: '#fff',
                color: '#334155',
                cursor: 'pointer',
                fontSize: '12.5px',
                fontWeight: 500,
              }}
            >
              <RotateCcw size={14} />
              <span>Reload</span>
            </button>
          )}
        </div>
      </div>

      {/* Controls Bar: Select User + Quick Preset + Search */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '12px',
          alignItems: 'end',
          padding: '14px',
          borderRadius: '10px',
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
        }}
      >
        <LabelDropdown
          label="Select Team Member"
          options={userOptions}
          value={selectedUserId}
          clearable={false}
          onChange={(val) => {
            setLoadingUser(true);
            setPickedUserId(val || '');
          }}
        />

        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <LabelDropdown
              label="Quick Preset Template"
              placeholder="Choose a preset..."
              options={presetOptions}
              value={selectedPreset}
              disabled={isLocked || applyingPreset}
              onChange={(val) => setSelectedPreset(val || '')}
            />
          </div>
          <ActionButton
            variant="outline"
            icon={<Sparkles size={14} />}
            label="Apply"
            loading={applyingPreset}
            disabled={isLocked || !selectedPreset || !selectedUserId}
            onClick={handleApplyPreset}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <label
            htmlFor="perm-search-input"
            style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}
          >
            Filter Modules / Tabs
          </label>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              id="perm-search-input"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search Sales, Invoice, Payroll..."
              style={{
                width: '100%',
                height: '36px',
                padding: '0 10px 0 32px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '13px',
                background: '#fff',
                color: '#0f172a',
              }}
            />
          </div>
        </div>
      </div>

      {/* Status Banners */}
      {meta.is_owner && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '8px',
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: '#1e40af',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          <Lock size={15} />
          <span>
            <strong>Full Access (Locked):</strong> Company Owners always retain full access so nobody can lock themselves out.
          </span>
        </div>
      )}

      {!meta.is_owner && meta.role === 'Admin' && !meta.is_customized && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '8px',
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            fontSize: '13px',
          }}
        >
          <ShieldCheck size={15} />
          <span>
            This <strong>Admin</strong> currently uses the default Full Access policy. Save changes below to customize their access.
          </span>
        </div>
      )}

      {(catalogError || errorMsg) && (
        <div className="erp-form-banner-error" role="alert">
          <AlertCircle size={16} />
          <span>{catalogError || errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '8px',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Matrix Table */}
      {loadingUser ? (
        <div className="erp-empty-workspace">Loading permission matrix...</div>
      ) : !selectedUserId ? (
        <div className="erp-empty-workspace">Select a user above to manage their permissions.</div>
      ) : (
        <div className="erp-list-table-wrap" style={{ overflowX: 'auto' }}>
          <table className="erp-list-table">
            <thead>
              <tr>
                <th style={{ minWidth: '240px' }}>Module / Tab / Transaction</th>
                <th style={{ width: '76px', textAlign: 'center' }}>All</th>
                {ACTIONS.map((act) => {
                  const eligible = visibleItems.filter((r) => r.supports.includes(act.key));
                  const allColOn =
                    eligible.length > 0 &&
                    eligible.every((r) => Boolean(draftMap[r.resource_key]?.[act.key]));
                  return (
                    <th key={act.key} style={{ width: '112px', textAlign: 'center' }}>
                      <label
                        style={{
                          display: 'inline-flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '4px',
                          cursor: isLocked ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <span>{act.label}</span>
                        <input
                          type="checkbox"
                          checked={allColOn}
                          disabled={isLocked || eligible.length === 0}
                          onChange={() => toggleColumnAll(act.key)}
                          aria-label={`Toggle all ${act.label}`}
                        />
                      </label>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {groupedModules.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                    No modules or tabs match &ldquo;{searchTerm}&rdquo;.
                  </td>
                </tr>
              ) : (
                groupedModules.map((group) => {
                  const groupAllOn = group.items.every((res) =>
                    res.supports.every((act) => Boolean(draftMap[res.resource_key]?.[act]))
                  );
                  return [
                    <tr
                      key={`grp-${group.module_key}`}
                      style={{ background: '#f1f5f9' }}
                    >
                      <td
                        style={{
                          fontWeight: 700,
                          fontSize: '12px',
                          letterSpacing: '0.04em',
                          textTransform: 'uppercase',
                          color: '#334155',
                          padding: '9px 14px',
                        }}
                      >
                        {group.module_label}
                      </td>
                      <td style={{ textAlign: 'center', padding: '9px 8px' }}>
                        <input
                          type="checkbox"
                          checked={groupAllOn}
                          disabled={isLocked}
                          onChange={() => toggleModuleAll(group)}
                          title={`Toggle all in ${group.module_label}`}
                          aria-label={`Toggle all permissions in ${group.module_label}`}
                        />
                      </td>
                      <td colSpan={4} style={{ fontSize: '11.5px', color: '#64748b', padding: '9px 14px' }}>
                        {group.items.length} tab{group.items.length === 1 ? '' : 's'}
                      </td>
                    </tr>,
                    ...group.items.map((res) => {
                      const row = draftMap[res.resource_key] || {};
                      const rowAllOn = res.supports.every((act) => Boolean(row[act]));
                      return (
                        <tr key={res.resource_key}>
                          <td style={{ paddingLeft: '24px' }}>
                            <span style={{ fontWeight: 500, color: '#0f172a' }}>{res.label}</span>
                            {res.supports.length === 1 && (
                              <span
                                style={{
                                  marginLeft: '8px',
                                  fontSize: '11px',
                                  padding: '1px 6px',
                                  borderRadius: '999px',
                                  background: '#f1f5f9',
                                  color: '#64748b',
                                }}
                              >
                                View only
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={rowAllOn}
                              disabled={isLocked}
                              onChange={() => toggleRowAll(res)}
                              aria-label={`Toggle all for ${res.label}`}
                            />
                          </td>
                          {ACTIONS.map((act) => {
                            const supported = res.supports.includes(act.key);
                            return (
                              <td key={act.key} style={{ textAlign: 'center' }}>
                                {supported ? (
                                  <input
                                    type="checkbox"
                                    checked={Boolean(row[act.key])}
                                    disabled={isLocked}
                                    onChange={() => toggleCell(res, act.key)}
                                    aria-label={`${res.label} ${act.label}`}
                                    style={{ width: '16px', height: '16px', cursor: isLocked ? 'not-allowed' : 'pointer' }}
                                  />
                                ) : (
                                  <span style={{ color: '#cbd5e1', fontSize: '13px' }}>—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    }),
                  ];
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Sticky Save Bar */}
      {!isLocked && (
        <div
          style={{
            position: 'sticky',
            bottom: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '12px 16px',
            borderRadius: '10px',
            background: '#ffffff',
            border: unsavedCount > 0 ? '1px solid #6366f1' : '1px solid #e2e8f0',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
            zIndex: 10,
          }}
        >
          <span style={{ fontSize: '13px', color: unsavedCount > 0 ? '#4338ca' : '#64748b', fontWeight: unsavedCount > 0 ? 600 : 400 }}>
            {unsavedCount > 0
              ? `${unsavedCount} unsaved change${unsavedCount === 1 ? '' : 's'} for ${selectedUserObj?.full_name || 'user'}`
              : 'All changes saved'}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <ActionButton
              variant="outline"
              label="Reset"
              disabled={unsavedCount === 0 || saving}
              onClick={() => {
                setDraftMap(cloneMap(originalMap));
                setSuccessMsg('');
              }}
            />
            <ActionButton
              variant="primary"
              icon={<Save size={14} />}
              label="Save Permissions"
              loading={saving}
              disabled={unsavedCount === 0}
              onClick={handleSave}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default TabUserPermissions;
