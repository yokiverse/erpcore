import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Save, UserCog, ShieldCheck } from 'lucide-react';
import {
  TransactionFormButton,
  Modal,
  LabelTextBox,
  LabelDropdown,
  ActionButton,
  FormSection,
} from '../components/commonItems.tsx';
import { fetchCompanyUsers, createCompanyUser } from '../components/auth.js';
import { ActivityLog } from './activityLog.jsx';

const ROLE_OPTIONS = [
  { value: 'User', label: 'User' },
  { value: 'Admin', label: 'Admin' },
];

export function UsersPage({ currentUser }) {
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'activity'
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('User');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const canManage = currentUser?.role === 'Owner' || currentUser?.role === 'Admin';

  const loadUsers = useCallback(async () => {
    setLoading(true);
    const res = await fetchCompanyUsers();
    if (res.ok) {
      setUsers(res.data);
      setLoadError('');
    } else {
      setLoadError(res.error || 'Could not load team members.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchCompanyUsers().then((res) => {
      if (!active) return;
      if (res.ok) {
        setUsers(res.data);
        setLoadError('');
      } else {
        setLoadError(res.error || 'Could not load team members.');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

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
    loadUsers();
  };

  return (
    <section className="erp-module">
      <div className="erp-module-header">
        <h1 className="erp-module-title">Users</h1>
        <p className="erp-module-subtitle">
          Manage team members and inspect the complete system activity log.
        </p>
      </div>

      <div className="erp-module-card">
        <div role="tablist" aria-label="Users Tabs" className="erp-tabs-bar">
          <button
            id="users-tab-members"
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            onClick={() => setActiveTab('users')}
            className={`erp-tab-btn ${activeTab === 'users' ? 'is-active' : ''}`}
          >
            <UserCog size={15} />
            <span>Team Users</span>
          </button>
          <button
            id="users-tab-activity"
            type="button"
            role="tab"
            aria-selected={activeTab === 'activity'}
            onClick={() => setActiveTab('activity')}
            className={`erp-tab-btn ${activeTab === 'activity' ? 'is-active' : ''}`}
          >
            <ShieldCheck size={15} />
            <span>Activity Log</span>
          </button>
        </div>

        {activeTab === 'activity' ? (
          <div className="erp-tab-panel">
            <ActivityLog embedded />
          </div>
        ) : (
        <div className="erp-tab-panel">
          <div className="erp-tab-header">
            <div className="erp-tab-title-group">
              <h2 className="erp-tab-title">Team Members</h2>
              <p className="erp-tab-desc">
                Every user added here can sign in at the standard ERP Core login page.
              </p>
            </div>
            {canManage && (
              <TransactionFormButton label="Add User" onClick={() => { setFormError(''); setShowCreate(true); }} />
            )}
          </div>

          {loadError && (
            <div className="erp-form-banner-error" role="alert" style={{ marginTop: '14px' }}>
              <AlertCircle size={16} /><span>{loadError}</span>
            </div>
          )}

          {loading ? (
            <div className="erp-empty-workspace">Loading team members...</div>
          ) : users.length === 0 ? (
            <div className="erp-empty-workspace">No users found.</div>
          ) : (
            <div className="erp-list-table-wrap">
              <table className="erp-list-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email (Login ID)</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last Login</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
            <LabelDropdown label="Role" options={ROLE_OPTIONS} value={role} clearable={false} onChange={(val) => setRole(val || 'User')} />
          </FormSection>
        </div>
      </Modal>
    </section>
  );
}

export default UsersPage;
