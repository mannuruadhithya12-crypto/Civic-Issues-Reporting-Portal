import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import AuthShell from '../components/common/AuthShell';
import { LockIcon, EyeIcon, EyeOffIcon, AlertTriangleIcon, CheckCircleIcon } from '../components/ui/Icons';

const ResetPassword = () => {
  const { token } = useParams();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.post('/auth/reset-password', { token, newPassword: password });
      setMessage(res.data?.message || 'Password updated cleanly.');
      setTimeout(() => navigate('/login'), 2000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="login-card-header">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ui-primary)', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
          <LockIcon size={16} />
          <span>Credential Update</span>
        </div>
        <h1>Create New Password</h1>
        <div className="subtitle">Choose a new high-entropy password for your CivicConnect account</div>
      </div>

      {error && (
        <div className="login-alert-error" role="alert">
          <AlertTriangleIcon size={16} />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="login-alert-success" role="status">
          <CheckCircleIcon size={16} />
          <span>{message} Redirecting to Sign In...</span>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="login-form-group">
          <label htmlFor="reset-pass" className="login-field-label">New Password</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><LockIcon size={16} /></span>
            <input
              id="reset-pass"
              type={showPass ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter new password"
              required
              minLength={6}
              className="login-input-field"
            />
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              className="login-password-toggle"
              aria-label={showPass ? 'Hide password' : 'Show password'}
            >
              {showPass ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
            </button>
          </div>
        </div>

        <div className="login-form-group">
          <label htmlFor="reset-confirm" className="login-field-label">Confirm Password</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><LockIcon size={16} /></span>
            <input
              id="reset-confirm"
              type={showPass ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              required
              minLength={6}
              className="login-input-field"
            />
          </div>
        </div>

        <button type="submit" disabled={isLoading || !password} className="login-submit-button">
          {isLoading ? 'Saving Password...' : 'Save New Password'}
        </button>
      </form>

      <div className="register-prompt">
        <Link to="/login" className="register-link">← Back to Sign In</Link>
      </div>
    </AuthShell>
  );
};

export default ResetPassword;
