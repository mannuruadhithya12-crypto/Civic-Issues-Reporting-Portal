import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import {
  PageHeader,
  FilterBar,
  SearchInput,
  Pagination,
  DetailDrawer,
  PriorityBadge,
  StatusBadge,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Toast
} from '../../components/ui';
import { BellIcon, CheckCircleIcon, RefreshIcon, ClipboardIcon } from '../../components/ui/Icons';

const PAGE_SIZE = 10;

const READABLE_EVENT = {
  issue_assigned: 'New Task Assigned',
  task_assigned: 'New Task Assigned',
  issue_updated: 'Task Updated',
  status_changed: 'Task Status Changed',
  sla_warning: 'SLA Deadline Approaching',
  sla_breach: 'SLA Deadline Breached',
  comment_added: 'New Dispatch Note',
  task_completed: 'Task Marked as Completed'
};

const formatNotificationTitle = (n) => {
  if (n.title && !n.title.includes('.') && !n.title.includes('_')) return n.title;
  const key = String(n.type || n.title || '').toLowerCase().replace(/\./g, '_');
  return READABLE_EVENT[key] || n.title || 'Task Notification';
};

const groupByDate = (items) => {
  const groups = new Map();
  const todayStr = new Date().toDateString();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toDateString();

  items.forEach((item) => {
    const dt = item.createdAt ? new Date(item.createdAt) : new Date();
    const keyStr = dt.toDateString();
    const label = keyStr === todayStr ? 'Today' : keyStr === yesterdayStr ? 'Yesterday' : dt.toLocaleDateString();
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  });
  return Array.from(groups.entries());
};

const WorkerNotifications = () => {
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const [tab, setTab] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const fetchNotifications = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/notifications');
      const list = Array.isArray(res?.data) ? res.data : (res?.data?.notifications || []);
      setItems(list);
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to fetch your notifications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const onModeChanged = () => fetchNotifications();
    window.addEventListener('dataModeChanged', onModeChanged);
    return () => window.removeEventListener('dataModeChanged', onModeChanged);
  }, []);

  const unreadCount = useMemo(() => items.filter((n) => !n.read).length, [items]);

  const availableTypes = useMemo(() => {
    const set = new Set();
    items.forEach((n) => set.add(formatNotificationTitle(n)));
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((n) => {
      if (tab === 'unread' && n.read) return false;
      const pr = String(n.priority || n.issue?.priority || 'medium').toLowerCase();
      if (priorityFilter !== 'all' && pr !== priorityFilter) return false;
      if (typeFilter !== 'all' && formatNotificationTitle(n) !== typeFilter) return false;
      if (q) {
        const hay = [formatNotificationTitle(n), n.message, n.issue?.title].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const da = new Date(a.createdAt || 0).getTime();
      const db = new Date(b.createdAt || 0).getTime();
      return sortBy === 'oldest' ? da - db : db - da;
    });
  }, [items, tab, priorityFilter, typeFilter, search, sortBy]);

  useEffect(() => setPage(1), [tab, priorityFilter, typeFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const grouped = useMemo(() => groupByDate(paged), [paged]);

  const markRead = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      setItems((prev) => prev.map((n) => (n._id === id ? { ...n, read: true } : n)));
      if (selected?._id === id) setSelected((prev) => ({ ...prev, read: true }));
      window.dispatchEvent(new CustomEvent('notificationsUpdated'));
    } catch (err) {
      setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to mark notification as read.' });
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setToast({ type: 'success', message: 'All notifications marked as read.' });
      window.dispatchEvent(new CustomEvent('notificationsUpdated'));
    } catch (err) {
      setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to mark notifications read.' });
    }
  };

  const hasFilters = tab !== 'all' || priorityFilter !== 'all' || typeFilter !== 'all' || search !== '';

  return (
    <div className="cc-page">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Notifications"
        subtitle={`${unreadCount} unread notifications across your assigned field tasks`}
        icon={<BellIcon size={20} />}
        actions={
          <>
            {unreadCount > 0 && (
              <button type="button" className="cc-btn cc-btn-secondary" onClick={markAllRead}>
                <CheckCircleIcon size={15} /> Mark All Read
              </button>
            )}
            <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchNotifications}>
              <RefreshIcon size={15} /> Refresh
            </button>
          </>
        }
      />

      <div className="cc-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'all'} className={`cc-tab ${tab === 'all' ? 'active' : ''}`} onClick={() => setTab('all')}>
          All ({items.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'unread'} className={`cc-tab ${tab === 'unread' ? 'active' : ''}`} onClick={() => setTab('unread')}>
          Unread ({unreadCount})
        </button>
      </div>

      <FilterBar
        hasActiveFilters={hasFilters}
        onClear={() => {
          setTab('all');
          setPriorityFilter('all');
          setTypeFilter('all');
          setSearch('');
        }}
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Search task notifications..." ariaLabel="Search notifications" />
        <select className="cc-select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Filter by priority">
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select className="cc-select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by event type">
          <option value="all">All Event Types</option>
          {availableTypes.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className="cc-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort order">
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
        </select>
      </FilterBar>

      {loading ? (
        <LoadingSkeleton rows={4} height={74} />
      ) : error ? (
        <ErrorState title="Could not load notifications" message={error} onRetry={fetchNotifications} />
      ) : paged.length === 0 ? (
        <EmptyState title="No notifications" description={hasFilters ? 'Try clearing filters to inspect all alerts.' : 'You are all caught up on field alerts.'} />
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {grouped.map(([dateLabel, list]) => (
              <section key={dateLabel} className="cc-card" style={{ padding: 16 }}>
                <h3 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 700, textTransform: 'uppercase', color: 'var(--cc-text-secondary)' }}>
                  {dateLabel}
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {list.map((n) => (
                    <div
                      key={n._id}
                      onClick={() => { setSelected(n); if (!n.read) markRead(n._id); }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setSelected(n);
                          if (!n.read) markRead(n._id);
                        }
                      }}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 12,
                        padding: 12,
                        borderRadius: 10,
                        border: '1px solid var(--cc-border)',
                        background: n.read ? 'var(--cc-surface)' : '#EFF6FF',
                        cursor: 'pointer'
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                          {!n.read && <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--cc-primary)' }} />}
                          <strong style={{ fontSize: 14, color: 'var(--cc-text-heading)' }}>
                            {formatNotificationTitle(n)}
                          </strong>
                          {(n.priority || n.issue?.priority) && (
                            <PriorityBadge priority={n.priority || n.issue?.priority} />
                          )}
                        </div>
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--cc-text-secondary)' }}>{n.message}</p>
                        <span style={{ fontSize: 11, color: 'var(--cc-text-muted)', display: 'inline-block', marginTop: 4 }}>
                          {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                        {!n.read && (
                          <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => markRead(n._id)}>
                            Mark Read
                          </button>
                        )}
                        {n.issue?._id && (
                          <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => navigate(`/worker/tasks/${n.issue._id}`)}>
                            Open Task
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </>
      )}

      <DetailDrawer
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? formatNotificationTitle(selected) : 'Notification'}
        subtitle={selected?.createdAt ? new Date(selected.createdAt).toLocaleString() : ''}
      >
        {selected && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <StatusBadge status={selected.read ? 'resolved' : 'assigned'} />
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{selected.message}</p>
            {selected.issue?._id && (
              <button
                type="button"
                className="cc-btn cc-btn-primary"
                onClick={() => navigate(`/worker/tasks/${selected.issue._id}`)}
              >
                <ClipboardIcon size={15} /> Go to Assigned Task
              </button>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};

export default WorkerNotifications;
