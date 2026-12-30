import React from 'react';
import { Link } from 'react-router-dom';
import {
  LayersIcon,
  ClipboardIcon,
  MapPinIcon,
  UsersIcon,
  GlobeIcon,
  ShieldIcon
} from '../ui/Icons';
import '../../styles/login.css';

const AuthShell = ({ language, onLanguageChange, children }) => (
  <div className="civic-login-page">
    <div className="civic-login-container">
      {/* Left Brand & Value Proposition Panel */}
      <aside className="login-brand-panel" aria-label="CivicConnect Platform Overview">
        <div>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
            <div className="brand-header-logo"><LayersIcon size={22} /></div>
            <div>
              <h2 className="brand-title">CivicConnect</h2>
              <p className="brand-tagline">Municipal Operations &amp; Intelligence</p>
            </div>
          </Link>

          <h1 className="hero-heading">
            Building Smarter Cities, <br />
            <span className="hero-heading-highlight">Together.</span>
          </h1>

          <p className="hero-description">
            Report civic issues, verify neighborhood conditions, and coordinate field resolutions with transparent auditability and governed AI assistance.
          </p>

          <div className="feature-columns-grid">
            <div className="feature-column-card">
              <div className="feature-icon-wrapper"><ClipboardIcon size={17} /></div>
              <span className="feature-title">Report</span>
              <span className="feature-desc">Capture defects with GPS coordinates and verified evidence.</span>
            </div>
            <div className="feature-column-card">
              <div className="feature-icon-wrapper"><MapPinIcon size={17} /></div>
              <span className="feature-title">Track</span>
              <span className="feature-desc">Follow verified status transitions and SLA deadlines.</span>
            </div>
            <div className="feature-column-card">
              <div className="feature-icon-wrapper"><UsersIcon size={17} /></div>
              <span className="feature-title">Resolve</span>
              <span className="feature-desc">Human-approved assignment and resolution verification.</span>
            </div>
          </div>
        </div>

        <div className="stats-pill-card">
          <div>
            <div className="stat-value">RBAC Protected</div>
            <div className="stat-label">JWT &amp; Rate Limited</div>
          </div>
          <div>
            <div className="stat-value">GeoJSON Ready</div>
            <div className="stat-label">Leaflet &amp; OSM</div>
          </div>
          <div>
            <div className="stat-value">Shadow Guarded</div>
            <div className="stat-label">Governed AI &amp; ML</div>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="login-auth-panel">
        <div className="login-auth-topbar">
          <Link to="/" className="login-back-link">← Back to Home</Link>
          {onLanguageChange && (
            <div className="language-selector-pill">
              <GlobeIcon size={14} />
              <select
                value={language}
                onChange={(e) => onLanguageChange(e.target.value)}
                className="language-select"
                aria-label="Interface language"
              >
                <option value="English">English</option>
                <option value="Spanish">Español</option>
                <option value="French">Français</option>
              </select>
            </div>
          )}
        </div>

        <div className="login-card-container">
          <div className="login-card">
            {children}

            <div className="security-notice-box">
              <ShieldIcon size={16} />
              <span>Protected by role-based access control, TLS transport, and strict authentication rate limiting.</span>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 12, color: 'var(--ui-text-secondary)' }}>CivicConnect Municipal Platform</div>
      </main>
    </div>
  </div>
);

export default AuthShell;
