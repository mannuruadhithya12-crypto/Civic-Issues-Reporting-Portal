import React, { useState, useEffect, useCallback, useRef } from 'react';
import api from '../../services/api';
import {
    PageHeader,
    DataTable,
    SearchInput,
    Pagination,
    EmptyState,
    ErrorState,
    LoadingSkeleton,
    Toast
} from '../ui';
import {
    SettingsIcon,
    ClockIcon,
    UsersIcon,
    SlidersIcon,
    BrainIcon,
    CpuIcon,
    BellIcon,
    FileTextIcon,
    RefreshIcon,
    ShieldIcon
} from '../ui/Icons';

const DEFAULT_SETTINGS = {
    slaHours: { urgent: 4, high: 12, medium: 24, low: 48 },
    optimizationDefaults: { totalWorkers: 10, totalVehicles: 5, totalBudget: 5000, workingHours: 8 },
    safetyThresholds: { minRequiredRLTransitions: 50, maxBudgetPerIntervention: 10000, minEvaluationDelayHours: 24 },
    supportContact: { email: '', phone: '', phoneHours: '', address: '', addressHours: '', responseTimeText: '' },
    maintenanceMode: false,
    governancePolicy: { minRLTransitionsFloor: 50, rlGateLocked: true }
};

const SettingsAuditCenter = ({ initialTab = 'general' }) => {
    const normalizeTab = (t) => {
        if (t === 'settings') return 'general';
        return t || 'general';
    };

    const [activeTab, setActiveTab] = useState(() => normalizeTab(initialTab));
    const [settings, setSettings] = useState(DEFAULT_SETTINGS);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [toast, setToast] = useState(null);

    const [departments, setDepartments] = useState([]);
    const [aiDiagnostics, setAiDiagnostics] = useState(null);
    const [smokeResult, setSmokeResult] = useState(null);
    const [runningSmoke, setRunningSmoke] = useState(false);

    const [auditLogs, setAuditLogs] = useState([]);
    const [auditLoading, setAuditLoading] = useState(false);
    const [auditSearch, setAuditSearch] = useState('');
    const [auditActionFilter, setAuditActionFilter] = useState('all');
    const [auditPage, setAuditPage] = useState(1);
    const [auditPagination, setAuditPagination] = useState({ total: 0, pages: 1, limit: 25 });

    useEffect(() => {
        setActiveTab(normalizeTab(initialTab));
    }, [initialTab]);

    const fetchSettings = async () => {
        setLoading(true);
        setError(null);
        try {
            const [setRes, deptRes, aiRes] = await Promise.all([
                api.get('/admin/settings'),
                api.get('/analytics/departments').catch(() => ({ data: [] })),
                api.get('/admin/gemini/diagnostics').catch(() => ({ data: null }))
            ]);
            if (setRes?.data) {
                setSettings({
                    ...DEFAULT_SETTINGS,
                    ...setRes.data,
                    slaHours: { ...DEFAULT_SETTINGS.slaHours, ...(setRes.data.slaHours || {}) },
                    optimizationDefaults: { ...DEFAULT_SETTINGS.optimizationDefaults, ...(setRes.data.optimizationDefaults || {}) },
                    safetyThresholds: { ...DEFAULT_SETTINGS.safetyThresholds, ...(setRes.data.safetyThresholds || {}) },
                    supportContact: { ...DEFAULT_SETTINGS.supportContact, ...(setRes.data.supportContact || {}) },
                    governancePolicy: setRes.data.governancePolicy || DEFAULT_SETTINGS.governancePolicy
                });
            }
            const deptList = Array.isArray(deptRes?.data) ? deptRes.data : (deptRes?.data?.departments || []);
            setDepartments(deptList);
            setAiDiagnostics(aiRes?.data || null);
        } catch (err) {
            setError(err?.response?.data?.message || 'Unable to load system configuration.');
        } finally {
            setLoading(false);
        }
    };

    const auditSearchRef = useRef(auditSearch);
    auditSearchRef.current = auditSearch;

    const fetchAuditLogs = useCallback(async (pageNum = auditPage) => {
        setAuditLoading(true);
        try {
            const res = await api.get('/admin/audit-logs', {
                params: {
                    page: pageNum,
                    limit: 25,
                    action: auditActionFilter === 'all' ? undefined : auditActionFilter,
                    search: auditSearchRef.current.trim() || undefined
                }
            });
            const data = res?.data || {};
            setAuditLogs(Array.isArray(data.logs) ? data.logs : []);
            setAuditPagination({
                total: data.total ?? (data.logs?.length || 0),
                pages: data.pages || 1,
                limit: data.limit || 25
            });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to load audit logs.' });
        } finally {
            setAuditLoading(false);
        }
    }, [auditPage, auditActionFilter]);

    useEffect(() => {
        fetchSettings();
    }, []);

    useEffect(() => {
        if (activeTab === 'audit') {
            fetchAuditLogs(auditPage);
        }
    }, [activeTab, auditPage, fetchAuditLogs]);

    const rlFloor = settings.governancePolicy?.minRLTransitionsFloor || 50;

    const handleSave = async (e) => {
        if (e) e.preventDefault();
        if (Number(settings.safetyThresholds?.minRequiredRLTransitions) < rlFloor) {
            setToast({
                type: 'error',
                message: `Governance safety gate: Minimum RL transitions cannot be lower than ${rlFloor}.`
            });
            return;
        }
        setSaving(true);
        try {
            const res = await api.put('/admin/settings', {
                slaHours: settings.slaHours,
                optimizationDefaults: settings.optimizationDefaults,
                safetyThresholds: settings.safetyThresholds,
                supportContact: settings.supportContact,
                maintenanceMode: settings.maintenanceMode
            });
            if (res?.data?.settings) {
                setSettings((prev) => ({ ...prev, ...res.data.settings }));
            }
            setToast({ type: 'success', message: res?.data?.message || 'Settings saved and audit entry recorded.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Failed to save configuration.' });
        } finally {
            setSaving(false);
        }
    };

    const handleRunSmokeTest = async () => {
        setRunningSmoke(true);
        setSmokeResult(null);
        try {
            const res = await api.post('/admin/gemini/smoke-test', { prompt: 'Verify municipal intelligence connection status.' });
            setSmokeResult(res?.data || { status: 'completed' });
            setToast({ type: 'success', message: 'Gemini diagnostic check completed.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Gemini diagnostic test failed.' });
        } finally {
            setRunningSmoke(false);
        }
    };

    const tabs = [
        { id: 'general', label: 'General', icon: <SettingsIcon size={14} /> },
        { id: 'sla', label: 'SLA Configuration', icon: <ClockIcon size={14} /> },
        { id: 'departments', label: 'Departments', icon: <UsersIcon size={14} /> },
        { id: 'resources', label: 'Resource Constraints', icon: <SlidersIcon size={14} /> },
        { id: 'ai', label: 'AI Configuration', icon: <BrainIcon size={14} /> },
        { id: 'rl', label: 'RL Safety', icon: <CpuIcon size={14} /> },
        { id: 'notifications', label: 'Notifications', icon: <BellIcon size={14} /> },
        { id: 'audit', label: 'Audit Logs', icon: <FileTextIcon size={14} /> }
    ];

    const auditColumns = [
        {
            key: 'createdAt',
            header: 'Timestamp',
            render: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleString() : '—')
        },
        {
            key: 'actor',
            header: 'Administrator',
            render: (r) => r.actorEmail || r.actorName || 'System'
        },
        { key: 'action', header: 'Action' },
        {
            key: 'target',
            header: 'Target',
            render: (r) => r.targetLabel || r.targetType || '—'
        },
        {
            key: 'details',
            header: 'Summary',
            render: (r) => (
                <span style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>
                    {typeof r.details === 'string' ? r.details : JSON.stringify(r.details || {}).slice(0, 90)}
                </span>
            )
        }
    ];

    if (loading) {
        return <div className="cc-page"><LoadingSkeleton rows={4} height={90} /></div>;
    }

    if (error) {
        return <div className="cc-page"><ErrorState title="Configuration unavailable" message={error} onRetry={fetchSettings} /></div>;
    }

    return (
        <div className="cc-page">
            <Toast toast={toast} onDismiss={() => setToast(null)} />

            <PageHeader
                title="Settings & Audit Governance"
                subtitle="Verified municipal thresholds, AI diagnostics, RL governance rules, and administrative audit trail"
                icon={<SettingsIcon size={20} />}
                actions={
                    activeTab !== 'audit' && activeTab !== 'departments' && activeTab !== 'ai' && (
                        <button type="button" className="cc-btn cc-btn-primary" onClick={handleSave} disabled={saving}>
                            {saving ? 'Saving...' : 'Save Configuration'}
                        </button>
                    )
                }
            />

            <div className="cc-tabs" role="tablist" aria-label="Settings sections">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === t.id}
                        className={`cc-tab ${activeTab === t.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(t.id)}
                    >
                        {t.icon} {t.label}
                    </button>
                ))}
            </div>

            {activeTab === 'general' && (
                <form className="cc-card" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <h2 className="cc-card-title">General & Verified Support Contact</h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input
                            id="maint-mode"
                            type="checkbox"
                            checked={Boolean(settings.maintenanceMode)}
                            onChange={(e) => setSettings((s) => ({ ...s, maintenanceMode: e.target.checked }))}
                        />
                        <label htmlFor="maint-mode" style={{ fontSize: 14, fontWeight: 500 }}>
                            Enable Maintenance Banner (restricts non-essential intake operations)
                        </label>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Official Support Email</label>
                            <input
                                type="email"
                                className="cc-input"
                                placeholder="support@municipality.gov"
                                value={settings.supportContact?.email || ''}
                                onChange={(e) => setSettings((s) => ({ ...s, supportContact: { ...s.supportContact, email: e.target.value } }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Dispatch Helpline Phone</label>
                            <input
                                type="text"
                                className="cc-input"
                                placeholder="Enter verified helpline number"
                                value={settings.supportContact?.phone || ''}
                                onChange={(e) => setSettings((s) => ({ ...s, supportContact: { ...s.supportContact, phone: e.target.value } }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Support Desk Hours</label>
                            <input
                                type="text"
                                className="cc-input"
                                placeholder="Mon–Sat, 09:00–18:00"
                                value={settings.supportContact?.phoneHours || ''}
                                onChange={(e) => setSettings((s) => ({ ...s, supportContact: { ...s.supportContact, phoneHours: e.target.value } }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Municipal Office Address</label>
                            <input
                                type="text"
                                className="cc-input"
                                placeholder="City Operations Center address"
                                value={settings.supportContact?.address || ''}
                                onChange={(e) => setSettings((s) => ({ ...s, supportContact: { ...s.supportContact, address: e.target.value } }))}
                            />
                        </div>
                    </div>
                </form>
            )}

            {activeTab === 'sla' && (
                <form className="cc-card" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <h2 className="cc-card-title">SLA Resolution Targets (Hours)</h2>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                        {['urgent', 'high', 'medium', 'low'].map((level) => (
                            <div key={level}>
                                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, textTransform: 'capitalize' }}>
                                    {level} Priority (Hours)
                                </label>
                                <input
                                    type="number"
                                    min={1}
                                    max={720}
                                    className="cc-input"
                                    value={settings.slaHours?.[level] ?? ''}
                                    onChange={(e) => setSettings((s) => ({
                                        ...s,
                                        slaHours: { ...s.slaHours, [level]: Number(e.target.value) }
                                    }))}
                                />
                            </div>
                        ))}
                    </div>
                </form>
            )}

            {activeTab === 'departments' && (
                <section className="cc-card">
                    <div className="cc-card-header">
                        <div>
                            <h2 className="cc-card-title">Configured Municipal Departments</h2>
                            <p className="cc-card-subtitle">Live issue distribution across active municipal departments</p>
                        </div>
                        <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={fetchSettings}>
                            <RefreshIcon size={14} /> Refresh
                        </button>
                    </div>
                    {departments.length === 0 ? (
                        <EmptyState title="No department metrics recorded" description="Department summaries populate automatically as civic issues are categorized." />
                    ) : (
                        <DataTable
                            keyField="department"
                            rows={departments.map((d, idx) => ({ ...d, department: d.department || d._id || `Dept-${idx}` }))}
                            columns={[
                                { key: 'department', header: 'Department' },
                                { key: 'total', header: 'Total Issues', render: (r) => r.total ?? r.count ?? 0 },
                                { key: 'open', header: 'Active / Open', render: (r) => r.open ?? r.active ?? '—' },
                                { key: 'resolved', header: 'Resolved', render: (r) => r.resolved ?? '—' }
                            ]}
                        />
                    )}
                </section>
            )}

            {activeTab === 'resources' && (
                <form className="cc-card" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <h2 className="cc-card-title">Default Intervention Resource Constraints</h2>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Crew Capacity (Workers)</label>
                            <input
                                type="number"
                                min={1}
                                className="cc-input"
                                value={settings.optimizationDefaults?.totalWorkers ?? 10}
                                onChange={(e) => setSettings((s) => ({
                                    ...s,
                                    optimizationDefaults: { ...s.optimizationDefaults, totalWorkers: Number(e.target.value) }
                                }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Fleet Units (Vehicles)</label>
                            <input
                                type="number"
                                min={0}
                                className="cc-input"
                                value={settings.optimizationDefaults?.totalVehicles ?? 5}
                                onChange={(e) => setSettings((s) => ({
                                    ...s,
                                    optimizationDefaults: { ...s.optimizationDefaults, totalVehicles: Number(e.target.value) }
                                }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Daily Budget Limit</label>
                            <input
                                type="number"
                                min={0}
                                className="cc-input"
                                value={settings.optimizationDefaults?.totalBudget ?? 5000}
                                onChange={(e) => setSettings((s) => ({
                                    ...s,
                                    optimizationDefaults: { ...s.optimizationDefaults, totalBudget: Number(e.target.value) }
                                }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Shift Working Hours</label>
                            <input
                                type="number"
                                min={1}
                                max={24}
                                className="cc-input"
                                value={settings.optimizationDefaults?.workingHours ?? 8}
                                onChange={(e) => setSettings((s) => ({
                                    ...s,
                                    optimizationDefaults: { ...s.optimizationDefaults, workingHours: Number(e.target.value) }
                                }))}
                            />
                        </div>
                    </div>
                </form>
            )}

            {activeTab === 'ai' && (
                <section className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div className="cc-card-header">
                        <div>
                            <h2 className="cc-card-title">Server-Side AI Configuration & Diagnostics</h2>
                            <p className="cc-card-subtitle">API credentials remain server-side only and are never transmitted to clients</p>
                        </div>
                        <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" onClick={handleRunSmokeTest} disabled={runningSmoke}>
                            {runningSmoke ? 'Testing...' : 'Run Smoke Test'}
                        </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                        <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--cc-border)', background: 'var(--cc-bg-subtle)' }}>
                            <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>Gemini Operational Status</div>
                            <div style={{ fontWeight: 700, fontSize: 15, marginTop: 4 }}>
                                {(aiDiagnostics?.available ?? aiDiagnostics?.enabled)
                                    ? `Configured (${aiDiagnostics.status || 'READY'})`
                                    : 'Disabled / Unconfigured'}
                            </div>
                        </div>
                        <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--cc-border)', background: 'var(--cc-bg-subtle)' }}>
                            <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>Active Model</div>
                            <div style={{ fontWeight: 700, fontSize: 15, marginTop: 4 }}>
                                {aiDiagnostics?.model || 'Unavailable'}
                            </div>
                        </div>
                        <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--cc-border)', background: 'var(--cc-bg-subtle)' }}>
                            <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>Safety Mode</div>
                            <div style={{ fontWeight: 700, fontSize: 15, marginTop: 4 }}>
                                Schema-Validated · Read-Only Advisory
                            </div>
                        </div>
                    </div>

                    {smokeResult && (
                        <div style={{ padding: 14, borderRadius: 10, border: '1px solid #C4B5FD', background: '#F5F3FF', fontSize: 13 }}>
                            <strong>Diagnostic Output:</strong> {smokeResult.message || smokeResult.status || JSON.stringify(smokeResult)}
                        </div>
                    )}
                </section>
            )}

            {activeTab === 'rl' && (
                <form className="cc-card" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <ShieldIcon size={20} />
                        <div>
                            <h2 className="cc-card-title" style={{ margin: 0 }}>RL Production Governance & Safety Gate</h2>
                            <p className="cc-card-subtitle" style={{ margin: 0 }}>
                                Minimum production transition floor is locked at {rlFloor} verified transitions and cannot be lowered through UI settings.
                            </p>
                        </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                                Min Production RL Transitions (Floor: {rlFloor})
                            </label>
                            <input
                                type="number"
                                min={rlFloor}
                                className="cc-input"
                                value={settings.safetyThresholds?.minRequiredRLTransitions ?? rlFloor}
                                onChange={(e) => setSettings((s) => ({
                                    ...s,
                                    safetyThresholds: { ...s.safetyThresholds, minRequiredRLTransitions: Number(e.target.value) }
                                }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Max Budget Per Intervention</label>
                            <input
                                type="number"
                                min={100}
                                className="cc-input"
                                value={settings.safetyThresholds?.maxBudgetPerIntervention ?? 10000}
                                onChange={(e) => setSettings((s) => ({
                                    ...s,
                                    safetyThresholds: { ...s.safetyThresholds, maxBudgetPerIntervention: Number(e.target.value) }
                                }))}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Min Post-Intervention Observation (Hours)</label>
                            <input
                                type="number"
                                min={1}
                                className="cc-input"
                                value={settings.safetyThresholds?.minEvaluationDelayHours ?? 24}
                                onChange={(e) => setSettings((s) => ({
                                    ...s,
                                    safetyThresholds: { ...s.safetyThresholds, minEvaluationDelayHours: Number(e.target.value) }
                                }))}
                            />
                        </div>
                    </div>
                </form>
            )}

            {activeTab === 'notifications' && (
                <section className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <h2 className="cc-card-title">Operational Alerting & SLA Escalation</h2>
                    <p style={{ margin: 0, fontSize: 14, color: 'var(--cc-text-secondary)', lineHeight: 1.6 }}>
                        Notifications are dispatched automatically when citizens report issues, workers record progress or field blockers, or SLA thresholds defined in SLA Configuration are approached or breached.
                    </p>
                </section>
            )}

            {activeTab === 'audit' && (
                <section className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="cc-card-header">
                        <div>
                            <h2 className="cc-card-title">Administrative Audit Log</h2>
                            <p className="cc-card-subtitle">Recorded configuration, user status, and operational changes stored in MongoDB</p>
                        </div>
                        <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => fetchAuditLogs(auditPage)}>
                            <RefreshIcon size={14} /> Refresh
                        </button>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                        <SearchInput value={auditSearch} onChange={setAuditSearch} placeholder="Search actor or target..." ariaLabel="Search audit logs" />
                        <select className="cc-select" value={auditActionFilter} onChange={(e) => { setAuditActionFilter(e.target.value); setAuditPage(1); }} aria-label="Filter action">
                            <option value="all">All Actions</option>
                            <option value="SETTINGS_UPDATE">Settings Updates</option>
                            <option value="CITIZEN_STATUS_UPDATE">Citizen Status</option>
                            <option value="ISSUE_ASSIGN">Worker Assignments</option>
                            <option value="INTERVENTION_EXECUTE">Intervention Execution</option>
                        </select>
                        <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => { setAuditPage(1); fetchAuditLogs(1); }}>
                            Search
                        </button>
                    </div>

                    {auditLoading ? (
                        <LoadingSkeleton rows={4} height={54} />
                    ) : (
                        <>
                            <DataTable
                                columns={auditColumns}
                                rows={auditLogs}
                                emptyState={<EmptyState title="No audit entries found" description="Administrative actions will be listed here once recorded." />}
                            />
                            <Pagination
                                currentPage={auditPage}
                                totalPages={auditPagination.pages}
                                totalItems={auditPagination.total}
                                pageSize={auditPagination.limit}
                                onPageChange={setAuditPage}
                            />
                        </>
                    )}
                </section>
            )}
        </div>
    );
};

export default SettingsAuditCenter;
