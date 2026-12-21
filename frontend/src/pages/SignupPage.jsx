import { useState } from 'react';
import { AlertCircle, ArrowLeft, Loader2, ArrowRight } from 'lucide-react';
import { LabelTextBox, LabelDropdown } from '../components/commonItems.tsx';
import { signupCompany } from '../components/auth.js';
import { navigate } from '../route.js';
import './landing.css';

const CURRENCY_OPTIONS = [
  { value: 'INR', label: 'INR (₹) — Indian Rupee' },
  { value: 'USD', label: 'USD ($) — US Dollar' },
  { value: 'EUR', label: 'EUR (€) — Euro' },
  { value: 'GBP', label: 'GBP (£) — British Pound' },
];

export default function SignupPage({ onAuthenticated }) {
  const [companyName, setCompanyName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!companyName.trim() || !fullName.trim() || !email.trim()) {
      setErrorMsg('Please fill in company name, full name, and work email.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    const res = await signupCompany({
      companyName: companyName.trim(),
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      currency,
    });
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not create company account.');
      return;
    }
    onAuthenticated?.(res.data);
  };

  return (
    <div className="ec-auth-shell">
      <div style={{ width: '100%', maxWidth: '520px' }}>
        <button type="button" className="ec-auth-back" onClick={() => navigate('/')}>
          <ArrowLeft size={15} />
          <span>Back to ERP Core</span>
        </button>

        <div className="ec-auth-card ec-auth-card-wide">
          <div className="ec-auth-header">
            <span className="ec-brand-mark" style={{ width: '40px', height: '40px', fontSize: '0.9rem' }}>
              EC
            </span>
            <h1 className="ec-auth-title">Create your company workspace</h1>
            <p className="ec-auth-sub">We’ll set up a dedicated environment for your organization</p>
          </div>

          <form className="ec-auth-form" onSubmit={handleSubmit}>
            {errorMsg && (
              <div className="ec-auth-error" role="alert">
                <AlertCircle size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            {loading && (
              <div className="ec-auth-status" role="status">
                <Loader2 size={16} className="erp-spin" />
                <span>Setting up your company workspace. This may take a few seconds...</span>
              </div>
            )}

            <LabelTextBox
              label="Company Name"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Acme Industrial Pvt Ltd"
            />

            <div className="ec-auth-row-2">
              <LabelTextBox
                label="Your Full Name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Karthik Rajan"
              />
              <LabelDropdown
                label="Default Currency"
                options={CURRENCY_OPTIONS}
                value={currency}
                clearable={false}
                onChange={(val) => setCurrency(val || 'INR')}
              />
            </div>

            <LabelTextBox
              label="Work Email (Login ID)"
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@company.com"
              autoComplete="email"
            />

            <div className="ec-auth-row-2">
              <LabelTextBox
                label="Password"
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 characters"
                autoComplete="new-password"
              />
              <LabelTextBox
                label="Confirm Password"
                required
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="ec-btn ec-btn-primary ec-btn-lg"
              style={{ width: '100%', marginTop: '6px' }}
            >
              <span>{loading ? 'Creating Workspace...' : 'Sign Up & Launch Workspace'}</span>
              {!loading && <ArrowRight size={16} />}
            </button>
          </form>

          <div className="ec-auth-footer">
            Already have an account?{' '}
            <button type="button" className="ec-auth-link" onClick={() => navigate('/login')}>
              Login here
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
