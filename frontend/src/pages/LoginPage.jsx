import { useState } from 'react';
import { AlertCircle, ArrowLeft, LogIn } from 'lucide-react';
import { LabelTextBox } from '../components/commonItems.tsx';
import { loginUser } from '../components/auth.js';
import { navigate } from '../route.js';
import './landing.css';

export default function LoginPage({ onAuthenticated }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your email and password.');
      return;
    }
    setErrorMsg('');
    setLoading(true);
    const res = await loginUser({ email: email.trim(), password });
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Invalid email or password.');
      return;
    }
    onAuthenticated?.(res.data);
  };

  return (
    <div className="ec-auth-shell">
      <div style={{ width: '100%', maxWidth: '460px' }}>
        <button type="button" className="ec-auth-back" onClick={() => navigate('/')}>
          <ArrowLeft size={15} />
          <span>Back to ERP Core</span>
        </button>

        <div className="ec-auth-card">
          <div className="ec-auth-header">
            <span className="ec-brand-mark" style={{ width: '40px', height: '40px', fontSize: '0.9rem' }}>
              EC
            </span>
            <h1 className="ec-auth-title">Welcome back</h1>
            <p className="ec-auth-sub">Sign in to access your company workspace</p>
          </div>

          <form className="ec-auth-form" onSubmit={handleSubmit}>
            {errorMsg && (
              <div className="ec-auth-error" role="alert">
                <AlertCircle size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            <LabelTextBox
              label="Work Email"
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
            />

            <LabelTextBox
              label="Password"
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
            />

            <button
              type="submit"
              disabled={loading}
              className="ec-btn ec-btn-primary ec-btn-lg"
              style={{ width: '100%', marginTop: '6px' }}
            >
              <LogIn size={16} />
              <span>{loading ? 'Signing in...' : 'Login'}</span>
            </button>
          </form>

          <div className="ec-auth-footer">
            New to ERP Core?{' '}
            <button type="button" className="ec-auth-link" onClick={() => navigate('/signup')}>
              Create a company account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
