import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import '../styles/landing.css';
import {
  LayersIcon,
  MapPinIcon,
  ShieldIcon,
  BrainIcon,
  TargetIcon,
  CpuIcon,
  CheckCircleIcon,
  ClipboardIcon,
  UsersIcon,
  WrenchIcon,
  MenuIcon,
  XIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  ChevronRightIcon
} from '../components/ui/Icons';

const FAQS = [
  {
    q: 'How does CivicConnect handle new citizen issue reports?',
    a: 'Authenticated citizens submit a structured category, factual description, map location, and optional photographic evidence. Submissions enter the "reported" state and undergo reviewer verification before assignment to field workers.'
  },
  {
    q: 'What does "Research-Validated" vs. "Production-Gated" mean for AI models?',
    a: 'Verified software workflows (issue tracking, spatial clustering, deterministic prioritization, RBAC) operate directly on platform data. Trained BBMP and NYC forecasting bundles remain research-only and shadow-mode restricted, while local prediction and production DQN training remain gated until sufficient verified field records accumulate.'
  },
  {
    q: 'Are AI suggestions automatically executed on municipal tickets?',
    a: 'No. Gemini explanations, duplicate advisories, and intervention recommendations are strictly advisory. Administrators must inspect evidence and explicitly confirm assignments or interventions.'
  },
  {
    q: 'Can anyone register as an administrator or field worker from the public sign-up page?',
    a: 'No. Public registration creates Citizen accounts only. Field worker and administrator roles are governed strictly through authorized administrative provisioning and backend RBAC.'
  }
];

const PublicLandingPage = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="cc-landing" id="top">
      {/* Navigation */}
      <header className="cc-landing-nav">
        <div className="cc-landing-nav-inner">
          <a href="#top" className="cc-landing-brand">
            <div className="cc-landing-logo-box">
              <LayersIcon size={20} />
            </div>
            <span className="cc-landing-brand-name">CivicConnect</span>
          </a>

          <nav className="cc-landing-links" aria-label="Public navigation">
            <a href="#top" className="cc-landing-link">Home</a>
            <a href="#features" className="cc-landing-link">Features</a>
            <a href="#how-it-works" className="cc-landing-link">How It Works</a>
            <a href="#platform-intelligence" className="cc-landing-link">Platform Intelligence</a>
            <a href="#about" className="cc-landing-link">About</a>
            <Link to="/help" className="cc-landing-link">Contact</Link>
          </nav>

          <div className="cc-landing-nav-actions">
            <Link to="/login" className="cc-btn cc-btn-secondary cc-btn-sm">Sign In</Link>
            <Link to="/submit" className="cc-btn cc-btn-primary cc-btn-sm">Report an Issue</Link>
            <button
              type="button"
              className="cc-landing-mobile-toggle"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
            </button>
          </div>
        </div>

        <div className={`cc-landing-mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
          <a href="#top" className="cc-landing-link" onClick={() => setMobileMenuOpen(false)}>Home</a>
          <a href="#features" className="cc-landing-link" onClick={() => setMobileMenuOpen(false)}>Features</a>
          <a href="#how-it-works" className="cc-landing-link" onClick={() => setMobileMenuOpen(false)}>How It Works</a>
          <a href="#platform-intelligence" className="cc-landing-link" onClick={() => setMobileMenuOpen(false)}>Platform Intelligence</a>
          <a href="#about" className="cc-landing-link" onClick={() => setMobileMenuOpen(false)}>About</a>
          <Link to="/help" className="cc-landing-link" onClick={() => setMobileMenuOpen(false)}>Contact</Link>
          <div style={{ display: 'flex', gap: 10, paddingTop: 6 }}>
            <Link to="/login" className="cc-btn cc-btn-secondary cc-btn-sm" style={{ flex: 1 }}>Sign In</Link>
            <Link to="/submit" className="cc-btn cc-btn-primary cc-btn-sm" style={{ flex: 1 }}>Report an Issue</Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="cc-hero">
        <div className="cc-landing-container cc-hero-grid">
          <div>
            <div className="cc-hero-eyebrow">
              <ShieldIcon size={14} />
              <span>Civic Technology • Geospatial Operations • Governed AI</span>
            </div>

            <h1 className="cc-hero-headline">Building Smarter Cities, Together.</h1>
            <p className="cc-hero-lead">
              Report civic issues, track resolutions and help communities build cleaner, safer and more responsive cities.
            </p>

            <div className="cc-hero-cta-row">
              <Link to="/submit" className="cc-btn cc-btn-primary">
                <span>Report an Issue</span>
                <ArrowRightIcon size={16} />
              </Link>
              <a href="#platform-intelligence" className="cc-btn cc-btn-secondary">
                Explore CivicConnect
              </a>
            </div>

            <div className="cc-hero-trust-row">
              <span className="cc-hero-trust-item"><CheckCircleIcon size={15} /> GeoJSON &amp; Leaflet Mapping</span>
              <span className="cc-hero-trust-item"><CheckCircleIcon size={15} /> Strict Role-Based Access</span>
              <span className="cc-hero-trust-item"><CheckCircleIcon size={15} /> Human-Approved Workflows</span>
            </div>
          </div>

          {/* Authentic Architecture & Indian Municipal Environment Preview */}
          <div className="cc-preview-shell" aria-label="CivicConnect Platform Preview">
            <div className="cc-preview-topbar">
              <span>CivicConnect Operations Shell</span>
              <span style={{ color: '#93C5FD' }}>Three-Portal Architecture</span>
            </div>
            <div className="cc-preview-body">
              <div className="cc-preview-urban-banner">
                <div>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#93C5FD', fontWeight: 700 }}>
                    Indian Urban Civic Context
                  </div>
                  <div style={{ fontFamily: 'var(--font-family-display)', fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                    Unified Citizen, Field Crew &amp; Municipal Command
                  </div>
                  <div style={{ fontSize: 12.5, color: '#CBD5E1', marginTop: 4 }}>
                    Tracks roads, sanitation, drainage, streetlighting, and water maintenance with verifiable audit trails.
                  </div>
                </div>
                <svg width="72" height="56" viewBox="0 0 80 64" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
                  <rect x="6" y="22" width="16" height="36" rx="2" fill="#38BDF8" fillOpacity="0.3" stroke="#7DD3FC" />
                  <rect x="28" y="10" width="22" height="48" rx="2" fill="#60A5FA" fillOpacity="0.35" stroke="#93C5FD" />
                  <rect x="56" y="28" width="18" height="30" rx="2" fill="#2DD4BF" fillOpacity="0.3" stroke="#5EEAD4" />
                  <path d="M2 58H78" stroke="#E2E8F0" strokeWidth="2" />
                </svg>
              </div>

              <div className="cc-preview-cards">
                <div className="cc-preview-mini">
                  <div className="cc-caption-text" style={{ fontWeight: 700 }}>Intake &amp; Triage</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ui-heading)', marginTop: 4 }}>Photo + GPS Pin</div>
                  <div className="cc-caption-text" style={{ marginTop: 2 }}>Advisory AI &amp; duplicate check</div>
                </div>
                <div className="cc-preview-mini">
                  <div className="cc-caption-text" style={{ fontWeight: 700 }}>Spatial Engine</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ui-heading)', marginTop: 4 }}>DBSCAN Hotspots</div>
                  <div className="cc-caption-text" style={{ marginTop: 2 }}>Clustered zone monitoring</div>
                </div>
                <div className="cc-preview-mini">
                  <div className="cc-caption-text" style={{ fontWeight: 700 }}>Governance</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ui-ai)', marginTop: 4 }}>Shadow-Mode Guard</div>
                  <div className="cc-caption-text" style={{ marginTop: 2 }}>Production ML/RL gated</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Core Capabilities */}
      <section className="cc-section" id="features">
        <div className="cc-landing-container">
          <div className="cc-section-header">
            <div className="cc-section-kicker">Core Capabilities</div>
            <h2 className="cc-section-h2">Built for Operational Accountability</h2>
            <p className="cc-body-text">
              Every issue progresses through structured status transitions with verifiable evidence, SLA tracking, and role-scoped visibility.
            </p>
          </div>

          <div className="cc-grid-3">
            <div className="cc-feature-card">
              <div className="cc-feature-icon"><ClipboardIcon size={20} /></div>
              <h3 className="cc-card-title">Guided Issue Reporting</h3>
              <p className="cc-support-text">Structured category selection, GPS map pin placement, photo upload support, and duplicate detection before submission.</p>
            </div>
            <div className="cc-feature-card">
              <div className="cc-feature-icon teal"><MapPinIcon size={20} /></div>
              <h3 className="cc-card-title">Transparent Issue Tracking</h3>
              <p className="cc-support-text">Live status timelines from reported and verified states through worker assignment, resolution proof, and citizen confirmation.</p>
            </div>
            <div className="cc-feature-card">
              <div className="cc-feature-icon ai"><BrainIcon size={20} /></div>
              <h3 className="cc-card-title">Grounded AI Assistants</h3>
              <p className="cc-support-text">Role-scoped Gemini assistants for Citizens, Field Workers, and Administrators constrained strictly to verified records.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. How CivicConnect Works */}
      <section className="cc-section cc-section-alt" id="how-it-works">
        <div className="cc-landing-container">
          <div className="cc-section-header">
            <div className="cc-section-kicker">Workflow</div>
            <h2 className="cc-section-h2">How CivicConnect Works</h2>
            <p className="cc-body-text">A verifiable end-to-end municipal resolution lifecycle with human approval at every operational gate.</p>
          </div>

          <div className="cc-grid-5">
            {[
              ['1. Report', 'Citizens capture defect details, coordinates, and evidence.'],
              ['2. Verify', 'Reviewers validate details, duplicates, and category routing.'],
              ['3. Dispatch', 'Administrators assign tasks and SLA deadlines to field crews.'],
              ['4. Resolve', 'Field workers execute repairs and upload resolution proof.'],
              ['5. Track', 'Audit logs, timelines, and notifications update stakeholders.']
            ].map(([title, desc]) => (
              <div className="cc-feature-card" key={title}>
                <div style={{ fontFamily: 'var(--font-family-display)', fontSize: 15, fontWeight: 700, color: 'var(--ui-primary)' }}>{title}</div>
                <p className="cc-support-text" style={{ margin: 0 }}>{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Role-Based Portals Overview */}
      <section className="cc-section">
        <div className="cc-landing-container">
          <div className="cc-section-header">
            <div className="cc-section-kicker">Multi-Portal Architecture</div>
            <h2 className="cc-section-h2">Dedicated Experiences for Every Stakeholder</h2>
          </div>

          <div className="cc-grid-3">
            <div className="cc-feature-card">
              <div className="cc-feature-icon"><UsersIcon size={20} /></div>
              <h3 className="cc-card-title">Citizen Portal</h3>
              <p className="cc-support-text">Submit defects cleanly, view neighborhood civic maps, inspect public issue timelines, and ask the Citizen AI Assistant.</p>
              <Link to="/map" className="cc-label-text" style={{ color: 'var(--ui-primary)' }}>Explore Public Civic Map →</Link>
            </div>
            <div className="cc-feature-card">
              <div className="cc-feature-icon teal"><ShieldIcon size={20} /></div>
              <h3 className="cc-card-title">Administrator Command Center</h3>
              <p className="cc-support-text">Monitor SLAs, manage citizens and field crews, inspect spatial hotspots, review AI analyst findings, and govern ML models.</p>
              <Link to="/login" className="cc-label-text" style={{ color: 'var(--ui-primary)' }}>Sign In to Portal →</Link>
            </div>
            <div className="cc-feature-card">
              <div className="cc-feature-icon warn"><WrenchIcon size={20} /></div>
              <h3 className="cc-card-title">Field Worker Portal</h3>
              <p className="cc-support-text">Mobile-friendly assigned queue, task routing map, SOP safety guidance, and proof-of-completion submission.</p>
              <Link to="/login" className="cc-label-text" style={{ color: 'var(--ui-primary)' }}>Crew Sign In →</Link>
            </div>
          </div>
        </div>
      </section>

      {/* 4, 5, 6. Intelligence, Hotspots & Research Governance Transparency */}
      <section className="cc-section cc-section-alt" id="platform-intelligence">
        <div className="cc-landing-container">
          <div className="cc-section-header">
            <div className="cc-section-kicker">Responsible AI &amp; Geospatial Intelligence</div>
            <h2 className="cc-section-h2">Honest Separation Between Operations and ML Research</h2>
            <p className="cc-body-text">
              CivicConnect enforces strict model provenance, geographic domain validation, and shadow-mode governance boundaries.
            </p>
          </div>

          <div className="cc-grid-3">
            <div className="cc-feature-card">
              <span className="cc-badge success" style={{ alignSelf: 'flex-start' }}>Verified Software</span>
              <h3 className="cc-card-title">Hotspot &amp; Duplicate Intelligence</h3>
              <p className="cc-support-text">DBSCAN geographic clustering, hybrid semantic duplicate scoring, SLA deadline tracking, and RBAC-enforced audit logs run on real platform state.</p>
            </div>
            <div className="cc-feature-card">
              <span className="cc-badge ai" style={{ alignSelf: 'flex-start' }}>Research-Validated / Shadow Mode</span>
              <h3 className="cc-card-title">BBMP &amp; NYC Predictive Models</h3>
              <p className="cc-support-text">Trained Random Forest, XGBoost, and LinearSVC bundles are isolated inside the Python inference registry with `productionEligible = false` and strict city/domain guards.</p>
            </div>
            <div className="cc-feature-card">
              <span className="cc-badge warning" style={{ alignSelf: 'flex-start' }}>Production-Gated</span>
              <h3 className="cc-card-title">Intervention Optimization &amp; DQN</h3>
              <p className="cc-support-text">Deterministic intervention planning remains human-approved; production DQN training stays locked at the minimum 50 genuine transition threshold (`INSUFFICIENT_DATA`).</p>
            </div>
          </div>
        </div>
      </section>

      {/* 7 & 8. Community Participation & Academic Context */}
      <section className="cc-section" id="about">
        <div className="cc-landing-container cc-grid-2">
          <div className="cc-feature-card">
            <div className="cc-feature-icon"><TargetIcon size={20} /></div>
            <h3 className="cc-card-title">Community Participation &amp; Transparency</h3>
            <p className="cc-support-text">
              Citizens can track public issues on the interactive OpenStreetMap view, avoid duplicate reports, receive timely notifications, and verify final resolution evidence.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
              <Link to="/register" className="cc-btn cc-btn-primary cc-btn-sm">Create Citizen Account</Link>
              <Link to="/issues" className="cc-btn cc-btn-secondary cc-btn-sm">Browse Public Issues</Link>
            </div>
          </div>

          <div className="cc-feature-card">
            <div className="cc-feature-icon ai"><CpuIcon size={20} /></div>
            <h3 className="cc-card-title">About CivicConnect</h3>
            <p className="cc-support-text">
              Developed as an academic municipal engineering platform (Kalasalingam Academy of Research and Education — Community Service Project), designed for rigorous reliability, privacy protection, and auditability.
            </p>
            <Link to="/help" className="cc-label-text" style={{ color: 'var(--ui-primary)' }}>Visit Help &amp; Support Center →</Link>
          </div>
        </div>
      </section>

      {/* 9. Frequently Asked Questions */}
      <section className="cc-section cc-section-alt">
        <div className="cc-landing-container">
          <div className="cc-section-header">
            <div className="cc-section-kicker">FAQ</div>
            <h2 className="cc-section-h2">Frequently Asked Questions</h2>
          </div>

          <div className="cc-faq-list">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div className="cc-faq-item" key={idx}>
                  <button
                    type="button"
                    className="cc-faq-btn"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    {isOpen ? <ChevronDownIcon size={18} /> : <ChevronRightIcon size={18} />}
                  </button>
                  {isOpen && <div className="cc-faq-ans">{item.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 10. Final Call To Action */}
      <section className="cc-section">
        <div className="cc-landing-container">
          <div className="cc-cta-banner">
            <div>
              <h2 style={{ fontFamily: 'var(--font-family-display)', fontSize: 28, fontWeight: 800, color: '#ffffff', margin: '0 0 8px 0' }}>
                Ready to report or review municipal issues?
              </h2>
              <p style={{ color: '#CBD5E1', margin: 0, fontSize: 15 }}>
                Sign in with your Citizen, Field Worker, or Administrator credentials to access your role workspace.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link to="/submit" className="cc-btn cc-btn-primary">Report an Issue</Link>
              <Link to="/login" className="cc-btn cc-btn-secondary">Sign In</Link>
            </div>
          </div>
        </div>
      </section>

      {/* 11. Footer */}
      <footer className="cc-landing-footer">
        <div className="cc-landing-container">
          <div className="cc-footer-grid">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <div className="cc-landing-logo-box" style={{ width: 32, height: 32 }}><LayersIcon size={16} /></div>
                <span className="cc-landing-brand-name" style={{ fontSize: 16 }}>CivicConnect</span>
              </div>
              <p className="cc-support-text" style={{ margin: 0, maxWidth: 320 }}>
                AI-powered civic issue reporting, field operations, and municipal intelligence platform.
              </p>
            </div>

            <div>
              <div className="cc-label-text" style={{ marginBottom: 10 }}>Platform</div>
              <div className="cc-footer-links">
                <Link to="/map">Civic Issue Map</Link>
                <Link to="/issues">Public Issue Tracker</Link>
                <Link to="/submit">Report an Issue</Link>
              </div>
            </div>

            <div>
              <div className="cc-label-text" style={{ marginBottom: 10 }}>Access</div>
              <div className="cc-footer-links">
                <Link to="/login">Sign In</Link>
                <Link to="/register">Citizen Registration</Link>
                <Link to="/forgot-password">Password Recovery</Link>
              </div>
            </div>

            <div>
              <div className="cc-label-text" style={{ marginBottom: 10 }}>Support</div>
              <div className="cc-footer-links">
                <Link to="/help">Help &amp; FAQ</Link>
                <a href="#platform-intelligence">Model Governance</a>
                <a href="#about">About Project</a>
              </div>
            </div>
          </div>

          <div className="cc-caption-text" style={{ borderTop: '1px solid var(--ui-border)', paddingTop: 18, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <span>CivicConnect Municipal Operations Platform</span>
            <span>Research &amp; shadow-mode AI governance active</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PublicLandingPage;
