import React from 'react';
import { Link } from 'react-router-dom';
import {
  SearchIcon,
  XIcon,
  AlertTriangleIcon,
  FileTextIcon,
  BrainIcon,
  CheckCircleIcon,
  ClockIcon,
  ChevronRightIcon
} from './Icons';

export const Breadcrumbs = ({ items = [] }) => {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <nav className="cc-breadcrumbs" aria-label="Breadcrumb">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={idx}>
            {idx > 0 && <ChevronRightIcon size={13} />}
            {item.to && !isLast ? (
              <Link to={item.to}>{item.label}</Link>
            ) : (
              <span className={isLast ? 'cc-breadcrumbs-current' : ''}>{item.label}</span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
};

export const PageHeader = ({ title, subtitle, icon, aiAccent = false, actions, meta }) => (
  <div className="cc-page-header">
    <div className="cc-page-header-left">
      {icon && (
        <div className={`cc-page-icon-box ${aiAccent ? 'ai' : ''}`} aria-hidden="true">
          {icon}
        </div>
      )}
      <div style={{ minWidth: 0 }}>
        <h1 className="cc-page-title">{title}</h1>
        {subtitle && <p className="cc-page-header-subtitle">{subtitle}</p>}
        {meta && <div className="cc-caption-text" style={{ marginTop: 4 }}>{meta}</div>}
      </div>
    </div>
    {actions && <div className="cc-page-header-actions">{actions}</div>}
  </div>
);

export const MetricCard = ({ label, value, subtitle, icon, tone = 'primary', onClick }) => (
  <div
    className={`cc-metric-card ${onClick ? 'clickable' : ''}`}
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
  >
    <div className="cc-metric-top">
      <span className="cc-metric-label">{label}</span>
      {icon && <span className={`cc-metric-icon ${tone}`} aria-hidden="true">{icon}</span>}
    </div>
    <div
      className="cc-metric-value"
      style={typeof value === 'string' && value.length > 10 ? { fontSize: 'clamp(15px, 1.3vw, 19px)', letterSpacing: '-0.01em' } : undefined}
    >
      {value === null || value === undefined ? 'Unavailable' : value}
    </div>
    {subtitle && <div className="cc-metric-sub">{subtitle}</div>}
  </div>
);

export const StatusBadge = ({ status }) => {
  const s = String(status || 'unknown').toLowerCase();
  const map = {
    reported: { label: 'Reported', tone: 'warning' },
    open: { label: 'Open', tone: 'warning' },
    verified: { label: 'Verified', tone: 'primary' },
    assigned: { label: 'Assigned', tone: 'primary' },
    in_progress: { label: 'In Progress', tone: 'primary' },
    resolved: { label: 'Resolved', tone: 'success' },
    completed: { label: 'Completed', tone: 'success' },
    closed: { label: 'Closed', tone: 'neutral' },
    reopened: { label: 'Reopened', tone: 'danger' },
    rejected: { label: 'Rejected', tone: 'danger' },
    on_duty: { label: 'On Duty', tone: 'success' },
    busy: { label: 'Busy', tone: 'warning' },
    on_break: { label: 'On Break', tone: 'warning' },
    off_duty: { label: 'Off Duty', tone: 'neutral' },
    unavailable: { label: 'Unavailable', tone: 'danger' },
    active: { label: 'Active', tone: 'success' },
    suspended: { label: 'Suspended', tone: 'danger' },
    recommended: { label: 'Recommended', tone: 'primary' },
    approved: { label: 'Approved', tone: 'warning' },
    executed: { label: 'Executed', tone: 'primary' },
    evaluated: { label: 'Evaluated', tone: 'success' },
    shadow: { label: 'Shadow (Read-Only)', tone: 'ai' },
    ready_for_rl: { label: 'Ready for RL', tone: 'success' },
    insufficient_data: { label: 'Insufficient Data', tone: 'warning' },
    prototype_only: { label: 'Prototype Only', tone: 'ai' },
    not_trained: { label: 'Not Trained', tone: 'neutral' }
  };
  const cfg = map[s] || { label: String(status || 'Unknown').replace(/_/g, ' '), tone: 'neutral' };
  return (
    <span className={`cc-badge ${cfg.tone}`} aria-label={`Status: ${cfg.label}`}>
      {cfg.label}
    </span>
  );
};

export const PriorityBadge = ({ priority }) => {
  const p = String(priority || 'normal').toLowerCase();
  const map = {
    urgent: { label: 'Urgent', tone: 'danger' },
    critical: { label: 'Critical', tone: 'danger' },
    high: { label: 'High', tone: 'danger' },
    medium: { label: 'Medium', tone: 'warning' },
    normal: { label: 'Normal', tone: 'warning' },
    low: { label: 'Low', tone: 'success' }
  };
  const cfg = map[p] || { label: String(priority || 'Normal'), tone: 'neutral' };
  return (
    <span className={`cc-badge ${cfg.tone}`} aria-label={`Priority: ${cfg.label}`}>
      {cfg.label}
    </span>
  );
};

export const SearchInput = ({ value, onChange, placeholder = 'Search...', ariaLabel = 'Search' }) => (
  <div className="cc-search-wrap">
    <span className="cc-search-icon" aria-hidden="true"><SearchIcon size={16} /></span>
    <input
      type="search"
      className="cc-input cc-search-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
    />
  </div>
);

export const FilterBar = ({ children, onClear, hasActiveFilters }) => (
  <div className="cc-filter-bar" role="region" aria-label="Filters">
    {children}
    {hasActiveFilters && onClear && (
      <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={onClear}>
        Clear Filters
      </button>
    )}
  </div>
);

export const DataTable = ({ columns, rows, onRowClick, keyField = '_id', emptyState }) => {
  if (!rows || rows.length === 0) {
    return emptyState || <EmptyState title="No records found" description="No entries match the current criteria." />;
  }
  return (
    <div className="cc-table-container">
      <table className="cc-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} style={col.align ? { textAlign: col.align } : undefined}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr
              key={row[keyField] || idx}
              className={onRowClick ? 'clickable' : ''}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((col) => (
                <td key={col.key} style={col.align ? { textAlign: col.align } : undefined}>
                  {col.render ? col.render(row) : (row[col.key] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const Pagination = ({ currentPage, totalPages, totalItems, pageSize = 10, onPageChange }) => {
  if (totalItems === 0) return null;
  const start = (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, totalItems);
  const pages = [];
  for (let p = 1; p <= totalPages; p += 1) {
    if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1) {
      pages.push(p);
    }
  }
  return (
    <div className="cc-pagination" role="navigation" aria-label="Pagination">
      <span className="cc-support-text">
        Showing {start}–{end} of {totalItems}
      </span>
      <div className="cc-pagination-pages">
        <button
          type="button"
          className="cc-page-btn"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="Previous page"
        >
          Prev
        </button>
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            className={`cc-page-btn ${p === currentPage ? 'active' : ''}`}
            onClick={() => onPageChange(p)}
            aria-current={p === currentPage ? 'page' : undefined}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          className="cc-page-btn"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="Next page"
        >
          Next
        </button>
      </div>
    </div>
  );
};

export const EmptyState = ({ title, description, action, icon }) => (
  <div className="cc-state-box">
    <div className="cc-state-icon" aria-hidden="true">
      {icon || <FileTextIcon size={22} />}
    </div>
    <h3 className="cc-card-title">{title}</h3>
    {description && <p className="cc-support-text" style={{ margin: 0, maxWidth: 420 }}>{description}</p>}
    {action && <div style={{ marginTop: 8 }}>{action}</div>}
  </div>
);

export const ErrorState = ({ title = 'Unable to load data', message, onRetry }) => (
  <div className="cc-state-box" role="alert">
    <div className="cc-state-icon danger" aria-hidden="true">
      <AlertTriangleIcon size={22} />
    </div>
    <h3 className="cc-card-title">{title}</h3>
    <p className="cc-support-text" style={{ margin: 0, maxWidth: 440 }}>
      {message || 'The server could not fulfill this request.'}
    </p>
    {onRetry && (
      <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" onClick={onRetry}>
        Retry
      </button>
    )}
  </div>
);

export const LoadingSkeleton = ({ rows = 3, height = 88 }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="cc-skeleton" style={{ height }} />
    ))}
  </div>
);

export const ConfirmDialog = ({ isOpen, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, loading = false, onConfirm, onCancel }) => {
  if (!isOpen) return null;
  return (
    <div className="cc-backdrop" role="dialog" aria-modal="true" aria-labelledby="cc-confirm-title">
      <div className="cc-modal" style={{ maxWidth: 440 }}>
        <div className="cc-modal-header">
          <h3 id="cc-confirm-title" className="cc-card-title">{title}</h3>
          <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={onCancel} aria-label="Close">
            <XIcon size={16} />
          </button>
        </div>
        <div className="cc-modal-body">
          <p className="cc-body-text" style={{ margin: 0 }}>{message}</p>
        </div>
        <div className="cc-modal-footer">
          <button type="button" className="cc-btn cc-btn-secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          <button type="button" className={`cc-btn ${danger ? 'cc-btn-danger' : 'cc-btn-primary'}`} onClick={onConfirm} disabled={loading}>
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const DetailDrawer = ({ isOpen, title, subtitle, onClose, footer, children }) => {
  if (!isOpen) return null;
  return (
    <div className="cc-drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="cc-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="cc-drawer-header">
          <div style={{ minWidth: 0 }}>
            <h3 className="cc-section-title">{title}</h3>
            {subtitle && <div className="cc-support-text">{subtitle}</div>}
          </div>
          <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={onClose} aria-label="Close drawer">
            <XIcon size={18} />
          </button>
        </div>
        <div className="cc-drawer-body">{children}</div>
        {footer && <div className="cc-drawer-footer">{footer}</div>}
      </div>
    </div>
  );
};

export const FormModal = ({ isOpen, title, onClose, onSubmit, submitLabel = 'Save', loading = false, children }) => {
  if (!isOpen) return null;
  return (
    <div className="cc-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="cc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cc-modal-header">
          <h3 className="cc-section-title">{title}</h3>
          <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={onClose} aria-label="Close modal">
            <XIcon size={18} />
          </button>
        </div>
        <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 1 }}>
          <div className="cc-modal-body">{children}</div>
          <div className="cc-modal-footer">
            <button type="button" className="cc-btn cc-btn-secondary" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="cc-btn cc-btn-primary" disabled={loading}>
              {loading ? 'Saving...' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const Timeline = ({ items = [] }) => {
  if (!items.length) {
    return <p className="cc-support-text">No activity recorded.</p>;
  }
  return (
    <div className="cc-timeline">
      {items.map((item, idx) => (
        <div key={idx} className="cc-timeline-item">
          <span className="cc-timeline-dot" aria-hidden="true" />
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)' }}>
            {item.title || item.text || 'Update'}
          </div>
          <div className="cc-caption-text">
            {item.who ? `${item.who} • ` : ''}
            {item.at || item.timestamp ? new Date(item.at || item.timestamp).toLocaleString() : ''}
          </div>
        </div>
      ))}
    </div>
  );
};

export const MapLegend = ({ items = [] }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, paddingTop: 10, fontSize: 12, color: 'var(--ui-text-secondary)' }}>
    {items.map((item, idx) => (
      <span key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: item.color }} aria-hidden="true" />
        <span>{item.label}</span>
      </span>
    ))}
  </div>
);

export const ChartCard = ({ title, subtitle, actions, children }) => (
  <div className="cc-card">
    <div className="cc-card-header">
      <div>
        <h3 className="cc-card-title">{title}</h3>
        {subtitle && <div className="cc-support-text">{subtitle}</div>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{actions}</div>}
    </div>
    <div>{children}</div>
  </div>
);

export const Toast = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const tone = toast.type === 'error' ? 'danger' : (toast.type || 'neutral');
  return (
    <div className={`cc-toast ${tone}`} role="status" aria-live="polite">
      <span style={{ flex: 1 }}>{toast.message || toast.text}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }} aria-label="Dismiss notification">
          <XIcon size={16} />
        </button>
      )}
    </div>
  );
};

export const DateRangePicker = ({ value, onChange, options = [
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' }
] }) => (
  <select
    className="cc-select"
    style={{ width: 'auto', minWidth: 145 }}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    aria-label="Date range"
  >
    {options.map((opt) => (
      <option key={opt.value} value={opt.value}>{opt.label}</option>
    ))}
  </select>
);

export const AIResponseCard = ({
  title = 'AI Advisory Synthesis',
  model,
  generatedAt,
  summary,
  metrics = [],
  findings = [],
  limitations = [],
  disclaimer = 'AI interpretation is advisory only and does not replace verified municipal authority.'
}) => (
  <div className="cc-ai-card">
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <span className="cc-ai-pill">
        <BrainIcon size={14} />
        <span>{title}</span>
      </span>
      <div className="cc-caption-text">
        {model ? `Model: ${model}` : 'Deterministic Grounded Output'}
        {generatedAt ? ` • ${new Date(generatedAt).toLocaleString()}` : ''}
      </div>
    </div>
    {summary && <p className="cc-body-text" style={{ margin: 0, fontWeight: 500 }}>{summary}</p>}
    {Array.isArray(metrics) && metrics.length > 0 && (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
        {metrics.map((m, idx) => (
          <div key={idx} style={{ background: 'var(--ui-bg)', border: '1px solid var(--ui-border)', borderRadius: 8, padding: '8px 12px' }}>
            <div className="cc-caption-text" style={{ fontWeight: 600 }}>{m.label}</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ui-heading)' }}>{m.value}</div>
          </div>
        ))}
      </div>
    )}
    {Array.isArray(findings) && findings.length > 0 && (
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ui-text)' }}>
        {findings.map((f, idx) => <li key={idx} style={{ marginBottom: 4 }}>{f}</li>)}
      </ul>
    )}
    {Array.isArray(limitations) && limitations.length > 0 && (
      <div className="cc-caption-text" style={{ fontStyle: 'italic' }}>
        Limitations: {limitations.join(' ')}
      </div>
    )}
    <div className="cc-caption-text" style={{ borderTop: '1px solid var(--ui-border)', paddingTop: 8 }}>
      {disclaimer}
    </div>
  </div>
);

export { CheckCircleIcon, ClockIcon };

/* === UIX-01 Canonical Component Exports & Aliases === */
export const SearchField = SearchInput;
export const StatCard = MetricCard;
export const ConfirmationDialog = ConfirmDialog;
export const ActivityTimeline = Timeline;

export const MetricTrend = ({ value, label, tone = 'neutral' }) => {
  if (value === null || value === undefined) return null;
  return (
    <span className={`cc-metric-trend ${tone}`}>
      <span>{value}</span>
      {label && <span>{label}</span>}
    </span>
  );
};

export const MapCard = ({ title, subtitle, legend, actions, height = 380, children }) => (
  <div className="cc-card">
    <div className="cc-card-header">
      <div>
        <h3 className="cc-card-title">{title}</h3>
        {subtitle && <div className="cc-support-text">{subtitle}</div>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{actions}</div>}
    </div>
    <div style={{ height, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--ui-border)' }}>
      {children}
    </div>
    {legend && <div style={{ marginTop: 12 }}><MapLegend items={legend} /></div>}
  </div>
);

export const Tabs = ({ tabs = [], activeTab, onChange }) => (
  <div className="cc-tabs" role="tablist">
    {tabs.map((t) => {
      const id = typeof t === 'string' ? t : t.id;
      const label = typeof t === 'string' ? t : t.label;
      const isActive = activeTab === id;
      return (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={isActive}
          className={`cc-tab ${isActive ? 'active' : ''}`}
          onClick={() => onChange(id)}
        >
          {t.icon && <span aria-hidden="true">{t.icon}</span>}
          <span>{label}</span>
        </button>
      );
    })}
  </div>
);

export const FormField = ({ label, htmlFor, required = false, error, helpText, children }) => (
  <div className="cc-field-group">
    {label && (
      <label htmlFor={htmlFor} className="cc-label-text">
        {label} {required && <span style={{ color: 'var(--ui-danger)' }} aria-hidden="true">*</span>}
      </label>
    )}
    {children}
    {error && <div className="cc-field-error" role="alert">{error}</div>}
    {!error && helpText && <div className="cc-field-help">{helpText}</div>}
  </div>
);

export const EvidenceCard = ({ title, imageSrc, caption, metadata, emptyLabel = 'No photographic evidence attached' }) => (
  <div className="cc-evidence-card">
    {imageSrc ? (
      <img src={imageSrc} alt={title || 'Submitted evidence'} style={{ width: '100%', maxHeight: 220, objectFit: 'cover' }} />
    ) : (
      <div style={{ padding: '28px 16px', textAlign: 'center', background: 'var(--ui-surface-subtle)', color: 'var(--ui-text-secondary)', fontSize: 13 }}>
        {emptyLabel}
      </div>
    )}
    {(title || caption || metadata) && (
      <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {title && <div className="cc-card-title" style={{ fontSize: 14 }}>{title}</div>}
        {caption && <div className="cc-support-text">{caption}</div>}
        {metadata && <div className="cc-caption-text">{metadata}</div>}
      </div>
    )}
  </div>
);
