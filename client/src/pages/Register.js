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
  CheckCircleIcon,
  UserIcon
} from '../components/ui/Icons';

const Register = () => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [language, setLanguage] = useState('English');

  const { register } = useContext(AuthContext);
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const getPasswordStrength = () => {
    if (!password) return 0;
    let score = 0;
    if (password.length >= 8) score += 25;
    if (/[A-Z]/.test(password)) score += 25;
    if (/[0-9]/.test(password)) score += 25;
    if (/[^A-Za-z0-9]/.test(password)) score += 25;
    return score;
  };

  const strength = getPasswordStrength();
  let strengthColor = '#CBD5E1';
  let strengthText = 'Too short';
  if (strength >= 25) { strengthColor = '#DC2626'; strengthText = 'Weak'; }
  if (strength >= 50) { strengthColor = '#D97706'; strengthText = 'Fair'; }
  if (strength >= 75) { strengthColor = '#2563EB'; strengthText = 'Good'; }
  if (strength === 100) { strengthColor = '#059669'; strengthText = 'Strong'; }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!firstName.trim() || !lastName.trim()) {
      setError('Please enter your first and last name.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms of Service and Privacy Policy.');
      return;
    }

    const fullName = `${firstName.trim()} ${lastName.trim()}`;
    setIsLoading(true);
    try {
      await register(fullName, email.trim(), phone.trim(), password, 'citizen');
      setSuccessMsg('Citizen account created successfully. Redirecting to sign in...');
      setTimeout(() => navigate('/login'), 1200);
    } catch (err) {
      const serverMsg = err.response?.data?.message || err.response?.data?.error || err.message;
      setError(serverMsg || 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell language={language} onLanguageChange={setLanguage}>
      <div className="login-card-header">
        <h1>Create Citizen Account</h1>
        <div className="subtitle">Register to submit civic reports and track neighborhood updates</div>
      </div>

      {error && (
        <div className="login-alert-error" role="alert">
          <AlertTriangleIcon size={16} />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="login-alert-success" role="status">
          <CheckCircleIcon size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="login-row-split">
          <div className="login-form-group">
            <label htmlFor="reg-first" className="login-field-label">First Name</label>
            <div className="login-input-wrapper">
              <span className="login-input-icon"><UserIcon size={15} /></span>
              <input
                id="reg-first"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First name"
                required
                className="login-input-field"
              />
            </div>
          </div>

          <div className="login-form-group">
            <label htmlFor="reg-last" className="login-field-label">Last Name</label>
            <div className="login-input-wrapper">
              <input
                id="reg-last"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last name"
                required
                className="login-input-field no-icon"
              />
            </div>
          </div>
        </div>

        <div className="login-form-group">
          <label htmlFor="reg-email" className="login-field-label">Email Address</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><MailIcon size={16} /></span>
            <input
              id="reg-email"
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
          <label htmlFor="reg-phone" className="login-field-label">Phone Number (Optional)</label>
          <div className="login-input-wrapper">
            <input
              id="reg-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Contact number"
              autoComplete="tel"
              className="login-input-field no-icon"
            />
          </div>
        </div>

        <div className="login-form-group">
          <label htmlFor="reg-password" className="login-field-label">Password</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><LockIcon size={16} /></span>
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              required
              minLength={6}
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
          {password && (
            <div>
              <div className="strength-bar-track">
                <div className="strength-bar-fill" style={{ width: `${strength}%`, backgroundColor: strengthColor }} />
              </div>
              <div className="cc-caption-text" style={{ marginTop: 4 }}>
                Strength: <strong style={{ color: strengthColor }}>{strengthText}</strong>
              </div>
            </div>
          )}
        </div>

        <div className="login-form-group">
          <label htmlFor="reg-confirm" className="login-field-label">Confirm Password</label>
          <div className="login-input-wrapper">
            <span className="login-input-icon"><LockIcon size={16} /></span>
            <input
              id="reg-confirm"
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              required
              className="login-input-field"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((v) => !v)}
              className="login-password-toggle"
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            >
              {showConfirmPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
            </button>
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5, color: 'var(--ui-text-secondary)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            style={{ marginTop: 3 }}
          />
          <span>
            I acknowledge CivicConnect Terms of Service and Privacy Policy (public accounts are registered strictly as Citizen).
          </span>
        </label>

        <button type="submit" disabled={isLoading} className="login-submit-button">
          {isLoading ? 'Creating Citizen Account...' : 'Create Citizen Account'}
        </button>
      </form>

      <div className="register-prompt">
        Already have an account?{' '}
        <Link to="/login" className="register-link">Sign In</Link>
      </div>
    </AuthShell>
  );
};

export default Register;
