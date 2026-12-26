import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, KeyRound, Save, ShieldCheck, UserCog } from 'lucide-react';
import {
  TransactionFormButton,
  Modal,
  LabelTextBox,
  LabelDropdown,
  ActionButton,
  FormSection,
} from '../components/commonItems.tsx';
import { createCompanyUser, fetchCompanyUsers } from '../components/auth.js';
import { fetchPermissionCatalog, usePermissions } from '../components/permissions.js';
import { useDebouncedValue, useInfiniteList } from '../components/useInfiniteList.js';
import { InfiniteScrollFooter, ListFilterBar } from '../components/InfiniteScrollFooter.jsx';
import { TabUserPermissions } from '../users/Tab_User_Permissions.jsx';
import { ActivityLog } from './activityLog.jsx';

const ROLE_OPTIONS = [
  { value: 'User', label: 'User' },
  { value: 'Admin', label: 'Admin' },
];

const USER_TABS = [
  { id: 'users', label: 'Team Users', resourceKey: 'users.members', Icon: UserCog },
  { id: 'permissions', label: 'Permissions', resourceKey: 'users.permissions', Icon: KeyRound },
  { id: 'activity', label: 'Activity Log', resourceKey: 'users.activity_log', Icon: ShieldCheck },
];

export function UsersPage({ currentUser }) {
  const { canRead, canCreate } = usePermissions();
  const visibleTabs = useMemo(
    () => USER_TABS.filter((t) => canRead(t.resourceKey)),
    [canRead]
  );

  const [activeTab, setActiveTab] = useState('users');
  const [selectedPermUserId, setSelectedPermUserId] = useState(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);

  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('User');
  const [preset, setPreset] = useState('read_only');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const effectiveTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : visibleTabs[0]?.id || '';

  const canAddUser = canCreate('users.members');
  const canViewPermissions = canRead('users.permissions');

  // Lazy tab loading: Team Users list only fetches when on 'users' tab
  const usersList = useInfiniteList({
    queryKey: ['users', 'members'],
    endpoint: '/company/users/',
    params: { q: debouncedSearch },
    enabled: effectiveTab === 'users',
    getItemId: (u) => String(u.id),
  });

  // Permissions tab dropdown only fetches when on 'permissions' tab
  const allUsersQuery = useQuery({
    queryKey: ['users', 'members-all'],
    enabled: effectiveTab === 'permissions',
    queryFn: async () => {
      const res = await fetchCompanyUsers();
      if (!res.ok) throw new Error(res.error || 'Could not load team members.');
      return res.data;
    },
  });

  const catalogQuery = useQuery({
    queryKey: ['permissions', 'catalog'],
    enabled: showCreate,
    queryFn: async () => {
      const res = await fetchPermissionCatalog();
      if (!res.ok) throw new Error(res.error || 'Could not load presets.');
      return res.data.presets || [];
    },
  });

  const presetOptions = useMemo(
    () =>
      (catalogQuery.data || []).map((p) => ({
        value: p.key,
        label: p.label,
        sublabel: p.description,
      })),
    [catalogQuery.data]
  );

  const handleCreate = async () => {
    if (!fullName.trim() || !email.trim()) {
      setFormError('Full Name and Email are required.');
      return;
    }
    if (password.length < 8) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }
    setFormError('');
    setSaving(true);
    const res = await createCompanyUser({
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      role,
      preset: role === 'Admin' && preset === 'read_only' ? 'full_access' : preset,
    });
    setSaving(false);
    if (!res.ok) {
      setFormError(res.error || 'Could not add team member.');
      return;
    }
    setShowCreate(false);
    setFullName('');
    setEmail('');
    setPassword('');
    setRole('User');
    setPreset('read_only');
    usersList.invalidate();
    allUsersQuery.refetch();
  };

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Users</h1>
        <p className="erp-module-subtitle">
          Manage team members, granular CRUD permissions, and the complete system activity log.
        </p>
      </div>

      <div className="erp-module-card">
        <div role="tablist" aria-label="Users Tabs" className="erp-tabs-bar">
          {visibleTabs.map((tab) => {
            const Icon = tab.Icon;
            const isActive = effectiveTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`users-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`erp-tab-btn ${isActive ? 'is-active' : ''}`}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {effectiveTab === 'activity' ? (
          <div className="erp-tab-panel">
            <ActivityLog embedded />
          </div>
        ) : effectiveTab === 'permissions' ? (
          <div className="erp-tab-panel">
            <TabUserPermissions
              key={selectedPermUserId || 'default'}
              users={allUsersQuery.data || usersList.items}
              initialUserId={selectedPermUserId}
              currentUser={currentUser}
            />
          </div>
        ) : effectiveTab === 'users' ? (
          <div className="erp-tab-panel">
            <div className="erp-tab-header">
              <div className="erp-tab-title-group">
                <h2 className="erp-tab-title">Team Members</h2>
                <p className="erp-tab-desc">
                  Every user added here can sign in at the standard ERP Core login page.
                </p>
              </div>
              {canAddUser && (
                <TransactionFormButton
                  label="Add User"
                  onClick={() => { setFormError(''); setShowCreate(true); }}
                />
              )}
            </div>

            <ListFilterBar
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search name, email, or role..."
              total={usersList.total}
              isFetching={usersList.isFetching && !usersList.isFetchingNextPage}
            />

            {usersList.isError && (
              <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
                <AlertCircle size={16} /><span>{usersList.error || 'Could not load team members.'}</span>
              </div>
            )}

            {usersList.isLoading ? (
              <div className="erp-empty-workspace">Loading team members...</div>
            ) : usersList.items.length === 0 ? (
              <div className="erp-empty-workspace">No users match your search.</div>
            ) : (
              <>
                <div className="erp-list-table-wrap">
                  <table className="erp-list-table">
                    <thead>
                      <tr>
                        <th>Name</th><th>Email (Login ID)</th><th>Role</th><th>Status</th><th>Last Login</th>
                        {canViewPermissions && <th style={{ width: '130px', textAlign: 'right' }}>Access</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {usersList.items.map((u) => (
                        <tr key={u.id}>
                          <td><strong>{u.full_name}</strong></td>
                          <td>{u.email}</td>
                          <td>{u.role}</td>
                          <td>
                            <span className={`erp-status-badge erp-status-${u.is_active ? 'submitted' : 'cancelled'}`}>
                              {u.is_active ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                          <td>{u.last_login_at ? String(u.last_login_at).slice(0, 16).replace('T', ' ') : '—'}</td>
                          {canViewPermissions && (
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPermUserId(u.id);
                                  setActiveTab('permissions');
                                }}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                                  padding: '5px 10px', borderRadius: '6px',
                                  border: '1px solid #cbd5e1', background: '#fff',
                                  color: '#334155', fontSize: '12px', fontWeight: 500, cursor: 'pointer',
                                }}
                              >
                                <KeyRound size={13} />
                                <span>{u.role === 'Owner' ? 'Locked' : 'Permissions'}</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <InfiniteScrollFooter loadedCount={usersList.loadedCount} total={usersList.total} hasMore={usersList.hasMore} isFetchingNextPage={usersList.isFetchingNextPage} sentinelRef={usersList.sentinelRef} />
              </>
            )}
          </div>
        ) : (
          <div className="erp-tab-panel">
            <div className="erp-empty-workspace">No Users tabs are accessible for your account.</div>
          </div>
        )}
      </div>

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        width={520}
        title="Add Team Member"
        subtitle="New users sign in using their email and password at the main login page."
        footer={
          <div className="erp-modal-footer-split">
            <div className="erp-modal-footer-group" />
            <div className="erp-modal-footer-group">
              <ActionButton variant="outline" label="Cancel" disabled={saving} onClick={() => setShowCreate(false)} />
              <ActionButton variant="primary" icon={<Save size={14} />} label="Create User" loading={saving} onClick={handleCreate} />
            </div>
          </div>
        }
      >
        <div className="erp-form-wrapper" style={{ gap: '14px' }}>
          {formError && (
            <div className="erp-form-banner-error" role="alert">
              <AlertCircle size={16} /><span>{formError}</span>
            </div>
          )}
          <FormSection title="Account Details" columns={1}>
            <LabelTextBox label="Full Name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Meera Nair" />
            <LabelTextBox label="Work Email (Login ID)" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="user@company.com" />
            <LabelTextBox label="Initial Password" required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 8 characters" />
            <LabelDropdown
              label="Role"
              options={ROLE_OPTIONS}
              value={role}
              clearable={false}
              onChange={(val) => {
                const nextRole = val || 'User';
                setRole(nextRole);
                setPreset(nextRole === 'Admin' ? 'full_access' : 'read_only');
              }}
            />
            {presetOptions.length > 0 && (
              <LabelDropdown
                label="Permission Preset"
                options={presetOptions}
                value={preset}
                clearable={false}
                onChange={(val) => setPreset(val || 'read_only')}
              />
            )}
          </FormSection>
        </div>
      </Modal>
    </section>
  );
}

export default UsersPage;
