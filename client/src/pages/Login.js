import React, { useState, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import AuthShell from '../components/common/AuthShell';
import {
  MailIcon,
  LockIcon,
  EyeIcon,
  EyeOffIcon,
  AlertTriangleIcon,
  ArrowRightIcon
} from '../components/ui/Icons';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [language, setLanguage] = useState('English');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(trimmedEmail, password);
      if (res.user.role === 'admin') {
        navigate('/admin');
      } else if (res.user.role === 'worker') {
        navigate('/worker');
      } else {
        navigate('/');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid email or password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell language={language} onLanguageChange={setLanguage}>
      <div className="login-card-header">
        <h1>Welcome Back</h1>
        <div className="subtitle">Sign in to access your CivicConnect workspace</div>
      </div>

      {error && (
        <div className="login-alert-error" role="alert">
          <AlertTriangleIcon size={16} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="login-form-group">
          <label htmlFor="login-email" className="login-field-label">Email Address</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><MailIcon size={16} /></span>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              required
              autoComplete="email"
              className="login-input-field"
            />
          </div>
        </div>

        <div className="login-form-group">
          <label htmlFor="login-password" className="login-field-label">Password</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><LockIcon size={16} /></span>
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              autoComplete="current-password"
              className="login-input-field"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="login-password-toggle"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
            </button>
          </div>
        </div>

        <div className="login-meta-row">
          <span className="cc-caption-text">Role workspace routes automatically after sign in</span>
          <Link to="/forgot-password" className="forgot-password-link">Forgot Password?</Link>
        </div>

        <button type="submit" disabled={isLoading} className="login-submit-button">
          <span>{isLoading ? 'Signing In...' : 'Sign In'}</span>
          {!isLoading && <ArrowRightIcon size={16} />}
        </button>
      </form>

      <div className="register-prompt">
        Don&apos;t have a citizen account?{' '}
        <Link to="/register" className="register-link">Create Account</Link>
      </div>
    </AuthShell>
  );
};

export default Login;
