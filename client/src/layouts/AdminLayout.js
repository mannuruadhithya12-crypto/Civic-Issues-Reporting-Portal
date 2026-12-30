import React, { useContext, useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { useRealTime } from '../context/RealTimeContext';
import { DataModeToggle } from '../components/common/DataModeControls';
import api from '../services/api';
import {
  HomeIcon,
  ClipboardIcon,
  UsersIcon,
  UserCheckIcon,
  MapIcon,
  ActivityIcon,
  BrainIcon,
  MessageSquareIcon,
  TargetIcon,
  CpuIcon,
  LayersIcon,
  BellIcon,
  BarChartIcon,
  SettingsIcon,
  HelpCircleIcon,
  SearchIcon,
  LogOutIcon,
  MenuIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  XIcon
} from '../components/ui/Icons';

const getInitials = (name, username) => {
  const source = (name || username || 'Admin').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.substring(0, 2).toUpperCase();
};

const AdminLayout = ({ children }) => {
  const { user, logout } = useContext(AuthContext);
  const { subscribe } = useRealTime();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('cc_admin_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState({
    Operations: true,
    People: true,
    Intelligence: true,
    Administration: true
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cc_admin_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const toggleGroup = (groupTitle) => {
    setOpenGroups((prev) => ({ ...prev, [groupTitle]: !prev[groupTitle] }));
  };

  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await api.get('/notifications');
      const list = Array.isArray(res.data) ? res.data : (res.data?.notifications || []);
      const count = list.filter((n) => !n.read).length;
      setUnreadCount(count);
    } catch (err) {
      console.error('Error fetching notifications count:', err);
    }
  }, []);

  useEffect(() => {
    fetchUnreadCount();
    const unsubscribe = subscribe('*', () => {
      fetchUnreadCount();
    });
    return () => unsubscribe();
  }, [fetchUnreadCount, subscribe]);

  useEffect(() => {
    setMobileOpen(false);
    setProfileDropdownOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setSearchOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await api.get(`/admin/command-center/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.data && res.data.success) {
          setSearchResults(res.data.results || []);
          setSearchOpen(true);
        }
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/admin/civic?search=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
    }
  };

  const navGroups = [
    {
      title: 'Operations',
      items: [
        { name: 'Command Center', path: '/admin', exact: true, icon: <HomeIcon size={18} /> },
        { name: 'Civic Issues', path: '/admin/civic', icon: <ClipboardIcon size={18} /> },
        { name: 'Live Map', path: '/admin/live-map', aliasPaths: ['/admin/live_map'], icon: <MapIcon size={18} /> },
        { name: 'Live Operations', path: '/admin/live', exact: true, icon: <ActivityIcon size={18} /> }
      ]
    },
    {
      title: 'People',
      items: [
        { name: 'Citizens', path: '/admin/citizens', icon: <UsersIcon size={18} /> },
        { name: 'Workers', path: '/admin/workers', icon: <UserCheckIcon size={18} /> }
      ]
    },
    {
      title: 'Intelligence',
      items: [
        { name: 'Intelligence Center', path: '/admin/intelligence', icon: <BrainIcon size={18} /> },
        { name: 'AI Analyst', path: '/admin/ai-analyst', icon: <MessageSquareIcon size={18} /> },
        { name: 'Intervention Center', path: '/admin/interventions', icon: <TargetIcon size={18} /> },
        { name: 'Adaptive Intelligence', path: '/admin/adaptive', icon: <LayersIcon size={18} /> },
        { name: 'RL Model Center', path: '/admin/rl', icon: <CpuIcon size={18} /> }
      ]
    },
    {
      title: 'Administration',
      items: [
        {
          name: 'Notifications',
          path: '/admin/notifications',
          badge: unreadCount > 0 ? unreadCount : null,
          icon: <BellIcon size={18} />
        },
        { name: 'Reports & Analytics', path: '/admin/reports', icon: <BarChartIcon size={18} /> },
        { name: 'Settings & Audit', path: '/admin/settings', aliasPaths: ['/admin/audit'], icon: <SettingsIcon size={18} /> },
        { name: 'Help & Support', path: '/admin/help', icon: <HelpCircleIcon size={18} /> }
      ]
    }
  ];

  const displayName = user?.name || user?.username || 'City Administrator';
  const displayRole = user?.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'Admin';
  const initials = getInitials(user?.name, user?.username);

  const checkActive = (item) => {
    const matchPath = (target) => location.pathname === target || location.pathname === `${target}/`;
    if (item.exact) {
      return matchPath(item.path) || (item.aliasPaths && item.aliasPaths.some(matchPath));
    }
    return (
      matchPath(item.path) ||
      location.pathname.startsWith(`${item.path}/`) ||
      (item.aliasPaths && item.aliasPaths.some((p) => matchPath(p) || location.pathname.startsWith(`${p}/`)))
    );
  };

  return (
    <div className="cc-shell admin-app">
      {mobileOpen && (
        <div className="cc-mobile-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      <aside className={`cc-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Admin Navigation">
        <div className="cc-sidebar-brand">
          <Link to="/admin" className="cc-brand-link" title="CivicConnect Command Center">
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
              <rect x="4" y="4" width="24" height="24" rx="6" fill="#2563EB" />
              <path d="M16 8L23 12V20L16 24L9 20V12L16 8Z" fill="#FFFFFF" fillOpacity="0.92" />
              <path d="M16 11L20 13.5V18.5L16 21L12 18.5V13.5L16 11Z" fill="#2563EB" />
            </svg>
            <div className="cc-brand-text">
              <span className="cc-brand-title">CivicConnect</span>
              <span className="cc-brand-subtitle">Municipal Operations</span>
            </div>
          </Link>

          <button
            type="button"
            className="cc-collapse-btn"
            onClick={toggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRightIcon size={16} /> : <ChevronLeftIcon size={16} />}
          </button>

          {mobileOpen && (
            <button
              type="button"
              className="cc-mobile-menu-btn"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
            >
              <XIcon size={18} />
            </button>
          )}
        </div>

        <nav className="cc-sidebar-scroll">
          {navGroups.map((group) => {
            const isOpen = openGroups[group.title] !== false;
            return (
              <div key={group.title}>
                {!collapsed && (
                  <button
                    type="button"
                    className="cc-nav-group-header"
                    onClick={() => toggleGroup(group.title)}
                    aria-expanded={isOpen}
                  >
                    <span>{group.title}</span>
                    <ChevronDownIcon
                      size={13}
                      className={isOpen ? '' : 'rotate-neg-90'}
                    />
                  </button>
                )}

                {(isOpen || collapsed) && (
                  <div className="cc-nav-group-items">
                    {group.items.map((item) => {
                      const isActive = checkActive(item);
                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          title={collapsed ? item.name : undefined}
                          className={`cc-nav-link ${isActive ? 'active' : ''}`}
                          aria-current={isActive ? 'page' : undefined}
                        >
                          <span style={{ display: 'flex', flexShrink: 0 }}>{item.icon}</span>
                          <span className="cc-nav-label">{item.name}</span>
                          {item.badge && <span className="cc-nav-badge">{item.badge}</span>}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div style={{ padding: '12px 10px', borderTop: '1px solid var(--ui-border)' }}>
          <button
            type="button"
            onClick={handleLogout}
            className="cc-nav-link"
            style={{ width: '100%', border: 'none', background: 'transparent', color: 'var(--ui-danger)', cursor: 'pointer' }}
            title="Logout"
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
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <MenuIcon size={20} />
            </button>

            <form onSubmit={handleSearchSubmit} style={{ position: 'relative', flex: '1 1 280px', maxWidth: 460 }}>
              <span className="cc-search-icon" aria-hidden="true"><SearchIcon size={16} /></span>
              <input
                type="search"
                className="cc-input cc-search-input"
                placeholder="Search issues, citizens, workers, locations..."
                aria-label="Global admin search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => { if (searchResults.length > 0) setSearchOpen(true); }}
              />

              {searchOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    marginTop: 6,
                    backgroundColor: '#ffffff',
                    border: '1px solid var(--ui-border)',
                    borderRadius: 10,
                    boxShadow: 'var(--ui-shadow-lg)',
                    zIndex: 1000,
                    maxHeight: 340,
                    overflowY: 'auto'
                  }}
                >
                  {isSearching ? (
                    <div style={{ padding: 12, fontSize: 13, color: 'var(--ui-text-secondary)', textAlign: 'center' }}>
                      Searching...
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div style={{ padding: 12, fontSize: 13, color: 'var(--ui-text-secondary)', textAlign: 'center' }}>
                      No results found.
                    </div>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        type="button"
                        key={`${item.type}-${item.id}`}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '10px 14px',
                          border: 'none',
                          borderBottom: '1px solid var(--ui-surface-subtle)',
                          background: 'transparent',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10
                        }}
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          navigate(item.route);
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)' }}>{item.title}</div>
                          <div style={{ fontSize: 12, color: 'var(--ui-text-secondary)' }}>{item.subtitle}</div>
                        </div>
                        <span className="cc-badge primary">{item.type}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </form>
          </div>

          <div className="cc-topbar-right">
            <div className="hidden-md">
              <DataModeToggle />
            </div>

            <button
              type="button"
              onClick={() => navigate('/admin/notifications')}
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
                onClick={() => setProfileDropdownOpen((p) => !p)}
                aria-expanded={profileDropdownOpen}
                aria-label="Administrator profile menu"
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
                <div className="admin-avatar">{initials}</div>
                <div className="hidden-md" style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)', lineHeight: 1.2 }}>
                    {displayName}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--ui-text-secondary)' }}>{displayRole}</div>
                </div>
                <ChevronDownIcon size={14} />
              </button>

              {profileDropdownOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: 8,
                    width: 210,
                    background: '#ffffff',
                    border: '1px solid var(--ui-border)',
                    borderRadius: 10,
                    boxShadow: 'var(--ui-shadow-lg)',
                    zIndex: 1100,
                    padding: '6px 0'
                  }}
                >
                  <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--ui-surface-subtle)' }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)' }}>{displayName}</div>
                    <div style={{ fontSize: 12, color: 'var(--ui-text-secondary)' }}>{user?.email || displayRole}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { navigate('/admin/settings'); setProfileDropdownOpen(false); }}
                    style={{ width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 500, color: 'var(--ui-text)', cursor: 'pointer' }}
                  >
                    Settings & Audit
                  </button>
                  <button
                    type="button"
                    onClick={() => { navigate('/admin/help'); setProfileDropdownOpen(false); }}
                    style={{ width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 500, color: 'var(--ui-text)', cursor: 'pointer' }}
                  >
                    Help & Support
                  </button>
                  <div style={{ height: 1, background: 'var(--ui-surface-subtle)', margin: '4px 0' }} />
                  <button
                    type="button"
                    onClick={handleLogout}
                    style={{ width: '100%', textAlign: 'left', padding: '9px 14px', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 600, color: 'var(--ui-danger)', cursor: 'pointer' }}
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
      </div>
    </div>
  );
};

export default AdminLayout;
