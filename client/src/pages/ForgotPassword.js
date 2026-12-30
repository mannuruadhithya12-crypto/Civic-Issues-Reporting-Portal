import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import AuthShell from '../components/common/AuthShell';
import { MailIcon, KeyIcon, AlertTriangleIcon, CheckCircleIcon } from '../components/ui/Icons';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email: trimmedEmail });
      setMessage(res.data?.message || 'If an account matches that email, recovery instructions have been issued.');
      setEmail('');
    } catch (err) {
      setError(err.response?.data?.message || 'Password recovery is currently unavailable or rate-limited.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <div className="login-card-header">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ui-primary)', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
          <KeyIcon size={16} />
          <span>Account Recovery</span>
        </div>
        <h1>Reset Password</h1>
        <div className="subtitle">Enter your registered email address to request reset instructions</div>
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
          <span>{message}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="login-form-group">
          <label htmlFor="forgot-email" className="login-field-label">Email Address</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><MailIcon size={16} /></span>
            <input
              id="forgot-email"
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

        <button type="submit" disabled={isLoading || !email.trim()} className="login-submit-button">
          {isLoading ? 'Sending Instructions...' : 'Send Reset Instructions'}
        </button>
      </form>

      <div className="register-prompt">
        <Link to="/login" className="register-link">← Back to Sign In</Link>
      </div>
    </AuthShell>
  );
};

export default ForgotPassword;
