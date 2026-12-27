import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
    PageHeader,
    StatusBadge,
    PriorityBadge,
    EmptyState,
    ErrorState,
    LoadingSkeleton,
    Toast
} from '../ui';
import {
    HelpCircleIcon,
    ShieldIcon,
    CpuIcon,
    WrenchIcon,
    UsersIcon,
    FileTextIcon,
    RefreshIcon
} from '../ui/Icons';

const AdminHelpSupport = () => {
    const [activeSection, setActiveSection] = useState('guide');
    const [contactInfo, setContactInfo] = useState(null);
    const [systemStatus, setSystemStatus] = useState(null);
    const [geminiDiag, setGeminiDiag] = useState(null);
    const [tickets, setTickets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [replyMap, setReplyMap] = useState({});
    const [newTicket, setNewTicket] = useState({ subject: '', category: 'TECHNICAL', priority: 'MEDIUM', description: '' });
    const [submitting, setSubmitting] = useState(false);
    const [toast, setToast] = useState(null);

    const loadAll = async () => {
        setLoading(true);
        setError(null);
        try {
            const [cRes, sRes, gRes, tRes] = await Promise.all([
                api.get('/support/contact-info').catch(() => ({ data: { isConfigured: false } })),
                api.get('/admin/command-center/system-status').catch(() => ({ data: null })),
                api.get('/admin/gemini/diagnostics').catch(() => ({ data: null })),
                api.get('/support/admin/tickets').catch(() => ({ data: [] }))
            ]);
            setContactInfo(cRes?.data || { isConfigured: false });
            setSystemStatus(sRes?.data || null);
            setGeminiDiag(gRes?.data || null);
            setTickets(Array.isArray(tRes?.data) ? tRes.data : []);
        } catch (err) {
            setError('Unable to load administrator support tools.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    const handleCreateTicket = async (e) => {
        e.preventDefault();
        if (!newTicket.subject.trim() || !newTicket.description.trim()) {
            setToast({ type: 'error', message: 'Subject and description are required.' });
            return;
        }
        setSubmitting(true);
        try {
            const res = await api.post('/support/tickets', newTicket);
            setTickets((prev) => [res.data, ...prev]);
            setNewTicket({ subject: '', category: 'TECHNICAL', priority: 'MEDIUM', description: '' });
            setToast({ type: 'success', message: 'Support request recorded.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to submit support request.' });
        } finally {
            setSubmitting(false);
        }
    };

    const handleReply = async (ticketId) => {
        const message = (replyMap[ticketId] || '').trim();
        if (!message) return;
        try {
            const res = await api.post(`/support/tickets/${ticketId}/reply`, { message });
            setTickets((prev) => prev.map((t) => (t._id === ticketId ? res.data : t)));
            setReplyMap((m) => ({ ...m, [ticketId]: '' }));
            setToast({ type: 'success', message: 'Reply recorded.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Failed to send reply.' });
        }
    };

    if (loading) return <div className="cc-page"><LoadingSkeleton rows={4} height={90} /></div>;
    if (error) return <div className="cc-page"><ErrorState title="Help center unavailable" message={error} onRetry={loadAll} /></div>;

    return (
        <div className="cc-page">
            <Toast toast={toast} onDismiss={() => setToast(null)} />

            <PageHeader
                title="Administrator Help & Operations Support"
                subtitle="Municipal platform manuals, live system diagnostics, and support request triage"
                icon={<HelpCircleIcon size={20} />}
                actions={
                    <button type="button" className="cc-btn cc-btn-secondary" onClick={loadAll}>
                        <RefreshIcon size={15} /> Refresh Diagnostics
                    </button>
                }
            />

            <div className="cc-tabs" role="tablist">
                {[
                    { id: 'guide', label: 'Administrative Guide' },
                    { id: 'diagnostics', label: 'System Diagnostics' },
                    { id: 'tickets', label: `Support Requests (${tickets.length})` }
                ].map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={activeSection === t.id}
                        className={`cc-tab ${activeSection === t.id ? 'active' : ''}`}
                        onClick={() => setActiveSection(t.id)}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {activeSection === 'guide' && (
                <div className="cc-grid-main">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <section className="cc-card">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                <FileTextIcon size={18} />
                                <h2 className="cc-card-title" style={{ margin: 0 }}>Issue Lifecycle & Verification</h2>
                            </div>
                            <p style={{ margin: 0, fontSize: 14, color: 'var(--cc-text-secondary)', lineHeight: 1.6 }}>
                                Civic reports follow strict server-validated transitions: Reported → Verified → Assigned → In Progress → Resolved → Closed (or Rejected with mandatory reason). Administrators review evidence in the Civic Issues drawer before assigning field crews.
                            </p>
                        </section>

                        <section className="cc-card">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                <UsersIcon size={18} />
                                <h2 className="cc-card-title" style={{ margin: 0 }}>Workforce & Dispatch Allocation</h2>
                            </div>
                            <p style={{ margin: 0, fontSize: 14, color: 'var(--cc-text-secondary)', lineHeight: 1.6 }}>
                                Assignments validate worker department alignment, duty availability, and active task workload. Use Live Operations to dispatch teams and monitor polling refreshes.
                            </p>
                        </section>

                        <section className="cc-card">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                <CpuIcon size={18} />
                                <h2 className="cc-card-title" style={{ margin: 0 }}>AI Intelligence, RL & Governance Gates</h2>
                            </div>
                            <p style={{ margin: 0, fontSize: 14, color: 'var(--cc-text-secondary)', lineHeight: 1.6 }}>
                                DBSCAN clustering, Random Forest risk scoring, Gemini advisory explanations, and DQN Shadow Mode never execute municipal actions automatically. Production RL training remains blocked until verified post-intervention transition counts satisfy the governance floor (50 transitions).
                            </p>
                        </section>
                    </div>

                    <aside className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <ShieldIcon size={18} />
                            <h2 className="cc-card-title" style={{ margin: 0 }}>Verified Operations Contacts</h2>
                        </div>
                        {contactInfo?.isConfigured ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
                                {contactInfo.email && <div><strong>Email:</strong> {contactInfo.email}</div>}
                                {contactInfo.phone && <div><strong>Phone:</strong> {contactInfo.phone} {contactInfo.phoneHours ? `(${contactInfo.phoneHours})` : ''}</div>}
                                {contactInfo.address && <div><strong>Operations Desk:</strong> {contactInfo.address}</div>}
                                {contactInfo.responseTimeText && <div style={{ color: 'var(--cc-text-secondary)' }}>{contactInfo.responseTimeText}</div>}
                            </div>
                        ) : (
                            <EmptyState
                                title="Contact channels not configured"
                                description="Configure verified municipal support email, helpline, or office address in Settings → General."
                            />
                        )}
                    </aside>
                </div>
            )}

            {activeSection === 'diagnostics' && (
                <section className="cc-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                    <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--cc-border)', background: 'var(--cc-bg-subtle)' }}>
                        <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>API & Database Health</div>
                        <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{systemStatus?.database || systemStatus?.status || 'Unavailable'}</div>
                    </div>
                    <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--cc-border)', background: 'var(--cc-bg-subtle)' }}>
                        <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>Gemini Advisory Engine</div>
                        <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>
                            {(geminiDiag?.available ?? geminiDiag?.enabled) ? `Enabled (${geminiDiag.model})` : 'Unavailable'}
                        </div>
                    </div>
                    <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--cc-border)', background: 'var(--cc-bg-subtle)' }}>
                        <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>Server Uptime</div>
                        <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>
                            {systemStatus?.uptimeSeconds ? `${Math.round(systemStatus.uptimeSeconds / 60)} min` : 'Active'}
                        </div>
                    </div>
                </section>
            )}

            {activeSection === 'tickets' && (
                <div className="cc-grid-main">
                    <section className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <h2 className="cc-card-title">Support Tickets Queue</h2>
                        {tickets.length === 0 ? (
                            <EmptyState title="No support requests" description="Citizen, worker, and admin support requests will appear here." />
                        ) : (
                            tickets.map((t) => (
                                <div key={t._id} style={{ padding: 14, borderRadius: 10, border: '1px solid var(--cc-border)', background: 'var(--cc-bg-subtle)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                                        <strong>{t.subject}</strong>
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            <PriorityBadge priority={String(t.priority || 'medium').toLowerCase()} />
                                            <StatusBadge status={String(t.status || 'open').toLowerCase()} />
                                        </div>
                                    </div>
                                    <div style={{ fontSize: 12, color: 'var(--cc-text-muted)', marginBottom: 6 }}>
                                        {t.user?.name || 'User'} ({t.senderRole || t.user?.role || 'member'}) · {t.category} · {new Date(t.createdAt).toLocaleString()}
                                    </div>
                                    <p style={{ margin: '0 0 10px', fontSize: 13 }}>{t.description}</p>
                                    {Array.isArray(t.replies) && t.replies.length > 0 && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10, paddingLeft: 10, borderLeft: '2px solid var(--cc-primary)' }}>
                                            {t.replies.map((r, i) => (
                                                <div key={i} style={{ fontSize: 12 }}>
                                                    <strong>{r.senderRole || 'Staff'}:</strong> {r.message}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            type="text"
                                            className="cc-input"
                                            placeholder="Reply to request..."
                                            value={replyMap[t._id] || ''}
                                            onChange={(e) => setReplyMap((m) => ({ ...m, [t._id]: e.target.value }))}
                                        />
                                        <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" onClick={() => handleReply(t._id)}>
                                            Reply
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </section>

                    <form className="cc-card" onSubmit={handleCreateTicket} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <WrenchIcon size={18} />
                            <h2 className="cc-card-title" style={{ margin: 0 }}>Log Platform Issue</h2>
                        </div>
                        <input
                            type="text"
                            className="cc-input"
                            placeholder="Subject"
                            value={newTicket.subject}
                            onChange={(e) => setNewTicket((p) => ({ ...p, subject: e.target.value }))}
                            required
                        />
                        <select className="cc-select" value={newTicket.category} onChange={(e) => setNewTicket((p) => ({ ...p, category: e.target.value }))}>
                            <option value="TECHNICAL">Technical / System</option>
                            <option value="LOCATION">GIS & Mapping</option>
                            <option value="NOTIFICATIONS">Notifications</option>
                            <option value="OTHER">Operational Policy</option>
                        </select>
                        <select className="cc-select" value={newTicket.priority} onChange={(e) => setNewTicket((p) => ({ ...p, priority: e.target.value }))}>
                            <option value="LOW">Low</option>
                            <option value="MEDIUM">Medium</option>
                            <option value="HIGH">High</option>
                            <option value="URGENT">Urgent</option>
                        </select>
                        <textarea
                            className="cc-input"
                            rows={4}
                            placeholder="Describe technical issue or escalation..."
                            value={newTicket.description}
                            onChange={(e) => setNewTicket((p) => ({ ...p, description: e.target.value }))}
                            required
                        />
                        <button type="submit" className="cc-btn cc-btn-primary" disabled={submitting}>
                            {submitting ? 'Submitting...' : 'Submit Support Request'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
};

export default AdminHelpSupport;
