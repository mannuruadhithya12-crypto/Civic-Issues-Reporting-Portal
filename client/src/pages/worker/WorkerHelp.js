import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
    PageHeader,
    StatusBadge,
    PriorityBadge,
    EmptyState,
    Toast
} from '../../components/ui';
import {
    HelpCircleIcon,
    WrenchIcon,
    ShieldIcon,
    FileTextIcon,
    AlertTriangleIcon
} from '../../components/ui/Icons';

const WORKER_FAQS = [
    {
        q: 'How do I start and complete a field task?',
        a: 'Open any assigned task from My Tasks, inspect its photo evidence and map pin, click Start Work to transition to In Progress, record progress notes as needed, and upload an after-work completion photo (JPEG/PNG up to 5 MB) with resolution notes.'
    },
    {
        q: 'What should I do if a site is blocked or hazardous?',
        a: 'Do not proceed with unsafe work. Report a Field Blocker directly inside the Task Details page or submit a Blocked Task / Safety Incident report below so dispatch can reallocate equipment or support.'
    },
    {
        q: 'How does the AI Field Assistant prioritize recommendations?',
        a: 'Recommendations are grounded strictly in your active assignments and department SOPs. All AI notes and safety reminders are advisory—follow supervisor instructions and approved municipal safety rules.'
    }
];

const WorkerHelp = () => {
    const [contactInfo, setContactInfo] = useState(null);
    const [tickets, setTickets] = useState([]);
    const [form, setForm] = useState({
        subject: '',
        category: 'TECHNICAL',
        priority: 'HIGH',
        description: ''
    });
    const [submitting, setSubmitting] = useState(false);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        api.get('/support/contact-info')
            .then((res) => setContactInfo(res?.data || { isConfigured: false }))
            .catch(() => setContactInfo({ isConfigured: false }));

        api.get('/support/tickets')
            .then((res) => setTickets(Array.isArray(res?.data) ? res.data : []))
            .catch(() => setTickets([]));
    }, []);

    const handleSubmitIncident = async (e) => {
        e.preventDefault();
        if (!form.subject.trim() || !form.description.trim()) {
            setToast({ type: 'error', message: 'Please provide a subject and detailed description.' });
            return;
        }
        setSubmitting(true);
        try {
            const res = await api.post('/support/tickets', form);
            setTickets((prev) => [res.data, ...prev]);
            setForm({ subject: '', category: 'TECHNICAL', priority: 'HIGH', description: '' });
            setToast({ type: 'success', message: 'Incident / support ticket sent to operations dispatch.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to submit support request.' });
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="cc-page">
            <Toast toast={toast} onDismiss={() => setToast(null)} />

            <PageHeader
                title="Field Worker Help & Safety Support"
                subtitle="Standard operating manuals, verified supervisor contacts, and incident reporting"
                icon={<HelpCircleIcon size={20} />}
            />

            {/* Guidance Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                <section className="cc-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <FileTextIcon size={18} />
                        <h2 className="cc-card-title" style={{ margin: 0 }}>Worker Manual</h2>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--cc-text-secondary)', lineHeight: 1.5 }}>
                        Verify assigned task boundaries, upload clear photographic proof of work, and keep progress timelines updated for municipal SLA auditability.
                    </p>
                </section>

                <section className="cc-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <WrenchIcon size={18} />
                        <h2 className="cc-card-title" style={{ margin: 0 }}>Supervisor & Dispatch Contact</h2>
                    </div>
                    {contactInfo?.isConfigured ? (
                        <div style={{ fontSize: 13, color: 'var(--cc-text-secondary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {contactInfo.email && <div><strong>Email:</strong> {contactInfo.email}</div>}
                            {contactInfo.phone && <div><strong>Phone:</strong> {contactInfo.phone}</div>}
                            {contactInfo.phoneHours && <div>{contactInfo.phoneHours}</div>}
                        </div>
                    ) : (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--cc-text-secondary)', lineHeight: 1.5 }}>
                            Direct helpline details have not been configured in System Settings. Use the incident escalation form below to contact dispatch.
                        </p>
                    )}
                </section>

                <section className="cc-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <ShieldIcon size={18} />
                        <h2 className="cc-card-title" style={{ margin: 0 }}>Safety First Protocol</h2>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--cc-text-secondary)', lineHeight: 1.5 }}>
                        Wear required PPE before entering active roadways or utility zones. Report energized lines, structural hazards, or blocked access immediately.
                    </p>
                </section>
            </div>

            <div className="cc-grid-main">
                <section className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <h2 className="cc-card-title">Frequently Asked Operational Questions</h2>
                    {WORKER_FAQS.map((item, idx) => (
                        <div key={idx} style={{ padding: 12, borderRadius: 8, background: 'var(--cc-bg-subtle)', border: '1px solid var(--cc-border)' }}>
                            <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--cc-text-heading)', marginBottom: 4 }}>{item.q}</div>
                            <div style={{ fontSize: 13, color: 'var(--cc-text-secondary)', lineHeight: 1.5 }}>{item.a}</div>
                        </div>
                    ))}

                    <h3 className="cc-card-title" style={{ marginTop: 8 }}>Your Submitted Requests ({tickets.length})</h3>
                    {tickets.length === 0 ? (
                        <EmptyState title="No submitted requests" description="Your safety incidents, blocked-task reports, and technical tickets will appear here." />
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {tickets.map((t) => (
                                <div key={t._id} style={{ padding: 12, borderRadius: 8, border: '1px solid var(--cc-border)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                                        <strong style={{ fontSize: 13 }}>{t.subject}</strong>
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            <PriorityBadge priority={String(t.priority || 'medium').toLowerCase()} />
                                            <StatusBadge status={String(t.status || 'open').toLowerCase()} />
                                        </div>
                                    </div>
                                    <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)', marginTop: 4 }}>{t.description}</div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <form className="cc-card" onSubmit={handleSubmitIncident} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <AlertTriangleIcon size={18} />
                        <h2 className="cc-card-title" style={{ margin: 0 }}>Report Blocker, Safety Incident, or Issue</h2>
                    </div>

                    <div>
                        <label htmlFor="wh-type" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Report Category</label>
                        <select
                            id="wh-type"
                            className="cc-select"
                            style={{ width: '100%' }}
                            value={form.category}
                            onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                        >
                            <option value="REPORTING">Blocked Task Escalation</option>
                            <option value="OTHER">Safety Hazard / Incident</option>
                            <option value="TECHNICAL">Portal / App Technical Issue</option>
                            <option value="LOCATION">GPS / Map Discrepancy</option>
                        </select>
                    </div>

                    <div>
                        <label htmlFor="wh-prio" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Urgency</label>
                        <select
                            id="wh-prio"
                            className="cc-select"
                            style={{ width: '100%' }}
                            value={form.priority}
                            onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                        >
                            <option value="MEDIUM">Normal</option>
                            <option value="HIGH">High</option>
                            <option value="URGENT">Urgent Safety Risk</option>
                        </select>
                    </div>

                    <div>
                        <label htmlFor="wh-subj" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Subject</label>
                        <input
                            id="wh-subj"
                            type="text"
                            className="cc-input"
                            placeholder="Brief summary (e.g., Live wire obstructing pothole site)"
                            value={form.subject}
                            onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                            required
                        />
                    </div>

                    <div>
                        <label htmlFor="wh-desc" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Details & Location</label>
                        <textarea
                            id="wh-desc"
                            className="cc-input"
                            rows={4}
                            placeholder="Include task ID, street/ward location, and required assistance..."
                            value={form.description}
                            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                            required
                        />
                    </div>

                    <button type="submit" className="cc-btn cc-btn-primary" disabled={submitting}>
                        {submitting ? 'Submitting...' : 'Submit Escalation / Support Ticket'}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default WorkerHelp;
