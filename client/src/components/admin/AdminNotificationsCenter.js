import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import {
    PageHeader,
    MetricCard,
    FilterBar,
    SearchInput,
    Pagination,
    DetailDrawer,
    StatusBadge,
    PriorityBadge,
    EmptyState,
    ErrorState,
    LoadingSkeleton,
    Toast
} from '../ui';
import { BellIcon, CheckCircleIcon, RefreshIcon, AlertTriangleIcon, UsersIcon, ClipboardIcon } from '../ui/Icons';

const READABLE_TYPES = {
    issue_created: 'New Civic Issue Reported',
    issue_verified: 'Issue Verified',
    issue_assigned: 'Worker Assigned',
    issue_in_progress: 'Work Started',
    issue_resolved: 'Issue Resolved',
    issue_rejected: 'Issue Rejected',
    sla_breach: 'SLA Deadline Breached',
    sla_warning: 'SLA Deadline Approaching',
    worker_blocker: 'Field Blocker Escalated',
    status_update: 'Status Updated'
};

const formatReadableEvent = (n) => {
    if (n.title && !n.title.includes('.') && !n.title.includes('_')) return n.title;
    const raw = (n.eventType || n.type || n.title || '').toLowerCase().replace(/\./g, '_');
    return READABLE_TYPES[raw] || n.title || 'System Notification';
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

const AdminNotificationsCenter = () => {
    const navigate = useNavigate();

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [kpis, setKpis] = useState({ total: { count: 0 }, unread: { count: 0 }, highPriority: { count: 0 }, workers: { count: 0 } });
    const [notifications, setNotifications] = useState([]);
    const [pagination, setPagination] = useState({ totalItems: 0, totalPages: 1, currentPage: 1, pageSize: 12 });

    const [category, setCategory] = useState('All');
    const [statusFilter, setStatusFilter] = useState('all');
    const [priorityFilter, setPriorityFilter] = useState('all');
    const [search, setSearch] = useState('');
    const [sortBy, setSortBy] = useState('newest');
    const [page, setPage] = useState(1);

    const [selected, setSelected] = useState(null);
    const [commentText, setCommentText] = useState('');
    const [toast, setToast] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const searchRef = useRef(search);
    searchRef.current = search;

    const fetchNotifications = useCallback(async (targetPage = page) => {
        setLoading(true);
        setError(null);
        try {
            const res = await api.get('/admin/notifications/center', {
                params: {
                    category: category === 'All' ? undefined : category,
                    status: statusFilter === 'all' ? undefined : statusFilter,
                    priority: priorityFilter === 'all' ? undefined : priorityFilter,
                    search: searchRef.current.trim() || undefined,
                    page: targetPage,
                    limit: 12
                }
            });
            const data = res?.data?.data || {};
            setKpis(data.kpis || { total: { count: 0 }, unread: { count: 0 }, highPriority: { count: 0 }, workers: { count: 0 } });
            setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
            setPagination(data.pagination || { totalItems: 0, totalPages: 1, currentPage: targetPage, pageSize: 12 });
        } catch (err) {
            setError(err?.response?.data?.message || 'Unable to load notifications center.');
        } finally {
            setLoading(false);
        }
    }, [category, statusFilter, priorityFilter, page]);

    useEffect(() => {
        fetchNotifications(page);
    }, [fetchNotifications, page]);

    const sortedItems = useMemo(() => {
        const list = [...notifications];
        if (sortBy === 'oldest') {
            return list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        }
        return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }, [notifications, sortBy]);

    const grouped = useMemo(() => groupByDate(sortedItems), [sortedItems]);

    const handleMarkRead = async (id) => {
        try {
            await api.patch(`/notifications/${id}/read`);
            setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, read: true } : n)));
            setKpis((prev) => ({
                ...prev,
                unread: { count: Math.max(0, (prev.unread?.count || 0) - 1) }
            }));
            if (selected?._id === id) setSelected((prev) => ({ ...prev, read: true }));
            window.dispatchEvent(new CustomEvent('notificationsUpdated'));
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Failed to mark as read.' });
        }
    };

    const handleMarkAllRead = async () => {
        try {
            await api.patch('/notifications/read-all');
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            setKpis((prev) => ({ ...prev, unread: { count: 0 } }));
            setToast({ type: 'success', message: 'All notifications marked as read.' });
            window.dispatchEvent(new CustomEvent('notificationsUpdated'));
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Failed to update notifications.' });
        }
    };

    const handleAddAdminComment = async (e) => {
        e.preventDefault();
        if (!selected?.issue?._id && !selected?.issueId) return;
        if (!commentText.trim()) return;
        setSubmitting(true);
        try {
            await api.post('/admin/notifications/comment', {
                issueId: selected.issue?._id || selected.issueId,
                comment: commentText.trim()
            });
            setCommentText('');
            setToast({ type: 'success', message: 'Admin note added to linked issue.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to post comment.' });
        } finally {
            setSubmitting(false);
        }
    };

    const hasFilters = category !== 'All' || statusFilter !== 'all' || priorityFilter !== 'all' || search.trim() !== '';

    return (
        <div className="cc-page">
            <Toast toast={toast} onDismiss={() => setToast(null)} />

            <PageHeader
                title="Notifications Center"
                subtitle="Operational alerts, SLA warnings, and field escalation notifications"
                icon={<BellIcon size={20} />}
                actions={
                    <>
                        <button type="button" className="cc-btn cc-btn-secondary" onClick={handleMarkAllRead}>
                            <CheckCircleIcon size={15} /> Mark All Read
                        </button>
                        <button type="button" className="cc-btn cc-btn-secondary" onClick={() => fetchNotifications(page)}>
                            <RefreshIcon size={15} /> Refresh
                        </button>
                    </>
                }
            />

            <section className="cc-metrics-grid">
                <MetricCard label="Total Alerts" value={kpis.total?.count ?? 0} subtitle="Recorded administrative notices" icon={<BellIcon size={18} />} tone="primary" />
                <MetricCard label="Unread" value={kpis.unread?.count ?? 0} subtitle="Requiring review" icon={<AlertTriangleIcon size={18} />} tone="warning" onClick={() => { setStatusFilter('unread'); setPage(1); }} />
                <MetricCard label="High Priority" value={kpis.highPriority?.count ?? 0} subtitle="Urgent & SLA notices" icon={<AlertTriangleIcon size={18} />} tone="danger" onClick={() => { setPriorityFilter('High Priority'); setPage(1); }} />
                <MetricCard label="Workforce Updates" value={kpis.workers?.count ?? 0} subtitle="Field assignments & blockers" icon={<UsersIcon size={18} />} tone="ai" onClick={() => { setCategory('Workers'); setPage(1); }} />
            </section>

            <div className="cc-tabs" role="tablist">
                {['All', 'Civic Issues', 'Workers', 'Operations', 'System'].map((tab) => (
                    <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={category === tab}
                        className={`cc-tab ${category === tab ? 'active' : ''}`}
                        onClick={() => { setCategory(tab); setPage(1); }}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            <FilterBar
                hasActiveFilters={hasFilters}
                onClear={() => {
                    setCategory('All');
                    setStatusFilter('all');
                    setPriorityFilter('all');
                    setSearch('');
                    setPage(1);
                }}
            >
                <SearchInput value={search} onChange={setSearch} placeholder="Search notifications..." ariaLabel="Search notifications" />
                <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => { setPage(1); fetchNotifications(1); }}>
                    Apply Search
                </button>
                <select className="cc-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} aria-label="Status filter">
                    <option value="all">All Status</option>
                    <option value="unread">Unread Only</option>
                    <option value="read">Read Only</option>
                </select>
                <select className="cc-select" value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }} aria-label="Priority filter">
                    <option value="all">All Priorities</option>
                    <option value="High Priority">High Priority</option>
                    <option value="Normal">Normal</option>
                </select>
                <select className="cc-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort order">
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                </select>
            </FilterBar>

            {loading ? (
                <LoadingSkeleton rows={4} height={72} />
            ) : error ? (
                <ErrorState title="Unable to load notifications" message={error} onRetry={() => fetchNotifications(page)} />
            ) : sortedItems.length === 0 ? (
                <EmptyState title="No notifications found" description="Try clearing filters or wait for new civic activity." />
            ) : (
                <>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                        {grouped.map(([dateLabel, items]) => (
                            <section key={dateLabel} className="cc-card" style={{ padding: 16 }}>
                                <h3 style={{ margin: '0 0 12px', fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--cc-text-secondary)' }}>
                                    {dateLabel}
                                </h3>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    {items.map((n) => (
                                        <div
                                            key={n._id}
                                            onClick={() => {
                                                setSelected(n);
                                                if (!n.read) handleMarkRead(n._id);
                                            }}
                                            role="button"
                                            tabIndex={0}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    setSelected(n);
                                                    if (!n.read) handleMarkRead(n._id);
                                                }
                                            }}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'flex-start',
                                                justifyContent: 'space-between',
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
                                                        {formatReadableEvent(n)}
                                                    </strong>
                                                    {n.priorityLabel && (
                                                        <PriorityBadge priority={n.priorityLabel.toLowerCase().includes('high') ? 'high' : 'low'} />
                                                    )}
                                                    {n.category && (
                                                        <span style={{ fontSize: 11, color: 'var(--cc-text-secondary)', background: 'var(--cc-bg-subtle)', padding: '2px 8px', borderRadius: 999 }}>
                                                            {n.category}
                                                        </span>
                                                    )}
                                                </div>
                                                <p style={{ margin: 0, fontSize: 13, color: 'var(--cc-text-secondary)' }}>{n.message}</p>
                                                <span style={{ fontSize: 11, color: 'var(--cc-text-muted)', display: 'inline-block', marginTop: 4 }}>
                                                    {n.createdAt ? new Date(n.createdAt).toLocaleString() : ''}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                                                {!n.read && (
                                                    <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => handleMarkRead(n._id)}>
                                                        Mark Read
                                                    </button>
                                                )}
                                                {(n.issue?._id || n.issueId) && (
                                                    <button
                                                        type="button"
                                                        className="cc-btn cc-btn-secondary cc-btn-sm"
                                                        onClick={() => navigate(`/admin/civic?search=${encodeURIComponent(n.issue?._id || n.issueId)}`)}
                                                    >
                                                        Inspect Issue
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
                        currentPage={pagination.currentPage || page}
                        totalPages={pagination.totalPages || 1}
                        totalItems={pagination.totalItems || sortedItems.length}
                        pageSize={pagination.pageSize || 12}
                        onPageChange={setPage}
                    />
                </>
            )}

            <DetailDrawer
                isOpen={Boolean(selected)}
                onClose={() => setSelected(null)}
                title={selected ? formatReadableEvent(selected) : 'Notification Detail'}
                subtitle={selected?.createdAt ? new Date(selected.createdAt).toLocaleString() : ''}
            >
                {selected && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <StatusBadge status={selected.read ? 'resolved' : 'assigned'} />
                            {selected.category && (
                                <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 999, background: 'var(--cc-bg-subtle)' }}>
                                    {selected.category}
                                </span>
                            )}
                        </div>
                        <p style={{ margin: 0, fontSize: 14, color: 'var(--cc-text-body)', lineHeight: 1.5 }}>{selected.message}</p>

                        {(selected.issue?._id || selected.issueId) && (
                            <>
                                <div style={{ padding: 12, borderRadius: 10, background: 'var(--cc-bg-subtle)', border: '1px solid var(--cc-border)' }}>
                                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cc-text-secondary)', marginBottom: 4 }}>Linked Civic Issue</div>
                                    <div style={{ fontWeight: 600, color: 'var(--cc-text-heading)', marginBottom: 8 }}>
                                        {selected.issue?.title || `Issue #${String(selected.issue?._id || selected.issueId).slice(-6)}`}
                                    </div>
                                    <button
                                        type="button"
                                        className="cc-btn cc-btn-primary cc-btn-sm"
                                        onClick={() => navigate(`/admin/civic?search=${encodeURIComponent(selected.issue?._id || selected.issueId)}`)}
                                    >
                                        <ClipboardIcon size={14} /> Open in Civic Issues
                                    </button>
                                </div>

                                <form onSubmit={handleAddAdminComment} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                    <label style={{ fontSize: 13, fontWeight: 600 }}>Add Administrative Note to Linked Issue</label>
                                    <textarea
                                        className="cc-input"
                                        rows={3}
                                        value={commentText}
                                        onChange={(e) => setCommentText(e.target.value)}
                                        placeholder="Write an internal or operational note..."
                                    />
                                    <button type="submit" className="cc-btn cc-btn-secondary cc-btn-sm" disabled={submitting || !commentText.trim()}>
                                        {submitting ? 'Saving...' : 'Post Note'}
                                    </button>
                                </form>
                            </>
                        )}
                    </div>
                )}
            </DetailDrawer>
        </div>
    );
};

export default AdminNotificationsCenter;
