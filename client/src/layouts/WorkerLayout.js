import React, { useContext, useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import '../styles/worker.css';
import {
  HomeIcon,
  ClipboardIcon,
  MapIcon,
  MessageSquareIcon,
  BellIcon,
  UserIcon,
  HelpCircleIcon,
  LogOutIcon,
  SearchIcon,
  ChevronDownIcon,
  MenuIcon,
  XIcon
} from '../components/ui/Icons';

const getInitials = (name, username) => {
  const source = (name || username || 'FW').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.substring(0, 2).toUpperCase();
};

const WorkerLayout = ({ children }) => {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;

  const [unreadCount, setUnreadCount] = useState(0);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState('');

  const fetchUnreadNotifications = useCallback(async () => {
    try {
      const res = await api.get('/notifications/unread-count');
      const serverCount = typeof res.data?.count === 'number' ? res.data.count : 0;
      setUnreadCount(serverCount);
    } catch (err) {
      console.error('Fetch notification count notice:', err.message);
      setUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    fetchUnreadNotifications();
    const handleUpdate = () => fetchUnreadNotifications();
    window.addEventListener('civic_notifications_updated', handleUpdate);
    return () => window.removeEventListener('civic_notifications_updated', handleUpdate);
  }, [currentPath, fetchUnreadNotifications]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setProfileDropdownOpen(false);
  }, [currentPath]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = headerSearch.trim();
    if (q) {
      navigate(`/worker/tasks?search=${encodeURIComponent(q)}`);
    } else {
      navigate('/worker/tasks');
    }
  };

  const navItems = [
    { path: '/worker', label: 'Dashboard', exact: true, icon: <HomeIcon size={18} /> },
    { path: '/worker/tasks', label: 'My Tasks', icon: <ClipboardIcon size={18} /> },
    { path: '/worker/map', label: 'Task Map', icon: <MapIcon size={18} /> },
    { path: '/worker/assistant', label: 'AI Field Assistant', icon: <MessageSquareIcon size={18} /> },
    {
      path: '/worker/notifications',
      label: 'Notifications',
      badge: unreadCount > 0 ? unreadCount : null,
      icon: <BellIcon size={18} />
    },
    { path: '/worker/profile', label: 'My Profile', icon: <UserIcon size={18} /> },
    { path: '/worker/help', label: 'Help & Support', icon: <HelpCircleIcon size={18} /> }
  ];

  const mobileBottomItems = [
    { path: '/worker', label: 'Home', exact: true, icon: <HomeIcon size={18} /> },
    { path: '/worker/tasks', label: 'Tasks', icon: <ClipboardIcon size={18} /> },
    { path: '/worker/map', label: 'Map', icon: <MapIcon size={18} /> },
    { path: '/worker/assistant', label: 'AI Assistant', icon: <MessageSquareIcon size={18} /> },
    { path: '/worker/profile', label: 'Profile', icon: <UserIcon size={18} /> }
  ];

  const checkActive = (item) => {
    if (item.exact) return currentPath === item.path || currentPath === `${item.path}/`;
    return currentPath === item.path || currentPath.startsWith(`${item.path}/`);
  };

  const displayName = user?.name || user?.username || 'Field Worker';
  const displayRole = user?.department ? `${user.department} • Field Worker` : 'Field Worker';
  const initials = getInitials(user?.name, user?.username);

  return (
    <div className="cc-shell worker-app">
      {mobileMenuOpen && (
        <div className="cc-mobile-backdrop" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
      )}

      <aside className={`cc-sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`} aria-label="Worker Navigation">
        <div className="cc-sidebar-brand">
          <Link to="/worker" className="cc-brand-link">
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                backgroundColor: 'var(--ui-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="white" />
                <path d="M2 12L12 17L22 12" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2 17L12 22L22 17" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="cc-brand-text">
              <span className="cc-brand-title">CivicConnect</span>
              <span className="cc-brand-subtitle">Field Operations</span>
            </div>
          </Link>

          {mobileMenuOpen && (
            <button
              type="button"
              className="cc-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
            >
              <XIcon size={18} />
            </button>
          )}
        </div>

        <nav className="cc-sidebar-scroll">
          <div className="cc-nav-group-items">
            {navItems.map((item) => {
              const isActive = checkActive(item);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`cc-nav-link ${isActive ? 'active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <span style={{ display: 'flex', flexShrink: 0 }}>{item.icon}</span>
                  <span className="cc-nav-label">{item.label}</span>
                  {item.badge && item.badge > 0 && <span className="cc-nav-badge">{item.badge}</span>}
                </Link>
              );
            })}
          </div>
        </nav>

        <div style={{ padding: '12px 10px', borderTop: '1px solid var(--ui-border)' }}>
          <button
            type="button"
            onClick={handleLogout}
            className="cc-nav-link"
            style={{ width: '100%', border: 'none', background: 'transparent', color: 'var(--ui-danger)', cursor: 'pointer' }}
          >
            <LogOutIcon size={18} />
            <span className="cc-nav-label">Logout</span>
          </button>
        </div>
      </aside>

      <div className="cc-main">
        <header className="cc-topbar">
          <div className="cc-topbar-left">
            <button
              type="button"
              className="cc-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <MenuIcon size={20} />
            </button>

            <form onSubmit={handleSearchSubmit} style={{ position: 'relative', flex: '1 1 240px', maxWidth: 440 }}>
              <span className="cc-search-icon" aria-hidden="true"><SearchIcon size={16} /></span>
              <input
                type="search"
                className="cc-input cc-search-input"
                placeholder="Search assigned tasks, locations, or IDs..."
                aria-label="Search assigned tasks"
                value={headerSearch}
                onChange={(e) => setHeaderSearch(e.target.value)}
              />
            </form>
          </div>

          <div className="cc-topbar-right">
            <button
              type="button"
              onClick={() => navigate('/worker/notifications')}
              aria-label={`Notifications (${unreadCount} unread)`}
              title="Notifications"
              style={{
                position: 'relative',
                minWidth: 40,
                minHeight: 40,
                borderRadius: 8,
                border: '1px solid var(--ui-border)',
                background: 'var(--ui-surface)',
                color: 'var(--ui-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <BellIcon size={18} />
              {unreadCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: -4,
                    right: -4,
                    backgroundColor: 'var(--ui-danger)',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 700,
                    borderRadius: '50%',
                    minWidth: 16,
                    height: 16,
                    padding: '0 4px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {unreadCount}
                </span>
              )}
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setProfileDropdownOpen((prev) => !prev)}
                aria-expanded={profileDropdownOpen}
                aria-label="Worker profile menu"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: 8
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    backgroundColor: 'var(--ui-primary)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: 13
                  }}
                >
                  {initials}
                </div>
                <div className="hidden-md" style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)', lineHeight: 1.2 }}>
                    {displayName}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--ui-text-secondary)' }}>
                    {displayRole}
                  </div>
                </div>
                <ChevronDownIcon size={14} />
              </button>

              {profileDropdownOpen && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '100%',
                    marginTop: 8,
                    width: 200,
                    backgroundColor: '#fff',
                    borderRadius: 10,
                    boxShadow: 'var(--ui-shadow-lg)',
                    border: '1px solid var(--ui-border)',
                    zIndex: 1100,
                    padding: '6px 0'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => { navigate('/worker/profile'); setProfileDropdownOpen(false); }}
                    style={{ width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'transparent', fontSize: 13, color: 'var(--ui-text)', cursor: 'pointer', fontWeight: 500 }}
                  >
                    My Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => { navigate('/worker/notifications'); setProfileDropdownOpen(false); }}
                    style={{ width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'transparent', fontSize: 13, color: 'var(--ui-text)', cursor: 'pointer', fontWeight: 500 }}
                  >
                    Notifications
                  </button>
                  <button
                    type="button"
                    onClick={() => { navigate('/worker/help'); setProfileDropdownOpen(false); }}
                    style={{ width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'transparent', fontSize: 13, color: 'var(--ui-text)', cursor: 'pointer', fontWeight: 500 }}
                  >
                    Help & Support
                  </button>
                  <div style={{ height: 1, backgroundColor: 'var(--ui-surface-subtle)', margin: '4px 0' }} />
                  <button
                    type="button"
                    onClick={handleLogout}
                    style={{ width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'transparent', fontSize: 13, color: 'var(--ui-danger)', cursor: 'pointer', fontWeight: 600 }}
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="cc-content-scroll">
          <div className="cc-content-inner">{children}</div>
        </main>

        <nav className="cc-mobile-bottom-nav" aria-label="Worker Mobile Navigation">
          {mobileBottomItems.map((item) => {
            const isActive = checkActive(item);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`cc-mobile-bottom-item ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

export default WorkerLayout;
