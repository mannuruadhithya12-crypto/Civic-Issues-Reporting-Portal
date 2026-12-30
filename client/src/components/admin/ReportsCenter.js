import React, { useState, useEffect, useMemo } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    ArcElement,
    Tooltip,
    Legend
} from 'chart.js';
import api from '../../services/api';
import {
    PageHeader,
    MetricCard,
    ChartCard,
    DataTable,
    SearchInput,
    ConfirmDialog,
    EmptyState,
    ErrorState,
    LoadingSkeleton,
    Toast
} from '../ui';
import { BarChartIcon, DownloadIcon, FileTextIcon, RefreshIcon, CheckCircleIcon, ClockIcon } from '../ui/Icons';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

const sanitizeCsvCell = (val) => {
    const str = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
};

const ReportsCenter = () => {
    const [activeTab, setActiveTab] = useState('analytics');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [overview, setOverview] = useState(null);
    const [departments, setDepartments] = useState([]);
    const [categories, setCategories] = useState([]);
    const [sla, setSla] = useState(null);
    const [reports, setReports] = useState([]);

    const [reportType, setReportType] = useState('Executive Summary');
    const [period, setPeriod] = useState('30d');
    const [departmentFilter, setDepartmentFilter] = useState('all');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [format, setFormat] = useState('CSV');
    const [generating, setGenerating] = useState(false);

    const [archiveSearch, setArchiveSearch] = useState('');
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [toast, setToast] = useState(null);

    const fetchAll = async () => {
        setLoading(true);
        setError(null);
        try {
            const [ovRes, deptRes, catRes, slaRes, repRes] = await Promise.all([
                api.get('/analytics/overview').catch(() => ({ data: null })),
                api.get('/analytics/departments').catch(() => ({ data: [] })),
                api.get('/analytics/categories').catch(() => ({ data: [] })),
                api.get('/analytics/sla').catch(() => ({ data: null })),
                api.get('/analytics/reports').catch(() => ({ data: [] }))
            ]);
            setOverview(ovRes?.data || null);
            setDepartments(Array.isArray(deptRes?.data) ? deptRes.data : (deptRes?.data?.departments || []));
            setCategories(Array.isArray(catRes?.data) ? catRes.data : (catRes?.data?.categories || []));
            setSla(slaRes?.data || null);
            setReports(Array.isArray(repRes?.data) ? repRes.data : []);
        } catch (err) {
            setError(err?.response?.data?.message || 'Unable to load analytics and reports.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAll();
    }, []);

    const handleGenerateReport = async (e) => {
        e.preventDefault();
        setGenerating(true);
        try {
            const res = await api.post('/analytics/reports/generate', {
                type: reportType,
                period,
                format,
                department: departmentFilter !== 'all' ? departmentFilter : undefined,
                category: categoryFilter !== 'all' ? categoryFilter : undefined,
                status: statusFilter !== 'all' ? statusFilter : undefined
            });
            if (res?.data) {
                setReports((prev) => [res.data, ...prev]);
            }
            setToast({ type: 'success', message: `${reportType} (${format}) generated and archived.` });
            setActiveTab('archive');
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Report generation failed.' });
        } finally {
            setGenerating(false);
        }
    };

    const handleDownload = async (report) => {
        try {
            if (report?.fileUrl) {
                const res = await api.get(report.fileUrl, {
                    params: {
                        department: departmentFilter !== 'all' ? departmentFilter : undefined,
                        category: categoryFilter !== 'all' ? categoryFilter : undefined,
                        status: statusFilter !== 'all' ? statusFilter : undefined
                    },
                    responseType: 'blob'
                });
                const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${String(report.name || 'civic_report').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.csv`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                window.URL.revokeObjectURL(url);
                return;
            }

            // Fallback structured export from generated report metadata with CSV formula sanitization
            const headers = ['Report Name', 'Type', 'Period', 'Format', 'Generated At'];
            const row = [report.name || report.type, report.type, report.period, report.format, report.createdAt];
            const csv = `${headers.map(sanitizeCsvCell).join(',')}\n${row.map(sanitizeCsvCell).join(',')}`;
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${String(report.name || 'report').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            setToast({ type: 'error', message: 'Failed to download report file.' });
        }
    };

    const handleDownloadFilteredIssuesCsv = async () => {
        try {
            const res = await api.get('/issues/export', {
                params: {
                    department: departmentFilter !== 'all' ? departmentFilter : undefined,
                    category: categoryFilter !== 'all' ? categoryFilter : undefined,
                    status: statusFilter !== 'all' ? statusFilter : undefined
                },
                responseType: 'blob'
            });
            const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `civic_issues_export_${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            setToast({ type: 'success', message: 'Sanitized issues CSV downloaded (personal PII excluded).' });
        } catch (err) {
            setToast({ type: 'error', message: 'Failed to export CSV.' });
        }
    };

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            await api.delete(`/analytics/reports/${deleteTarget._id}`);
            setReports((prev) => prev.filter((r) => r._id !== deleteTarget._id));
            setDeleteTarget(null);
            setToast({ type: 'success', message: 'Archived report deleted.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to delete report.' });
        } finally {
            setDeleting(false);
        }
    };

    const filteredArchive = useMemo(() => {
        const q = archiveSearch.trim().toLowerCase();
        if (!q) return reports;
        return reports.filter((r) =>
            [r.name, r.type, r.period, r.format].filter(Boolean).join(' ').toLowerCase().includes(q)
        );
    }, [reports, archiveSearch]);

    const deptChartData = useMemo(() => ({
        labels: departments.map((d) => d.department || d._id || 'Other'),
        datasets: [{
            label: 'Issues',
            data: departments.map((d) => d.total ?? d.count ?? 0),
            backgroundColor: '#2563EB',
            borderRadius: 6
        }]
    }), [departments]);

    const catChartData = useMemo(() => ({
        labels: categories.map((c) => c.category || c._id || 'Other'),
        datasets: [{
            data: categories.map((c) => c.count ?? c.total ?? 0),
            backgroundColor: ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DC2626', '#64748B']
        }]
    }), [categories]);

    if (loading) return <div className="cc-page"><LoadingSkeleton rows={4} height={95} /></div>;
    if (error) return <div className="cc-page"><ErrorState title="Reports unavailable" message={error} onRetry={fetchAll} /></div>;

    return (
        <div className="cc-page">
            <Toast toast={toast} onDismiss={() => setToast(null)} />
            <ConfirmDialog
                isOpen={Boolean(deleteTarget)}
                title="Delete Archived Report"
                message={`Delete "${deleteTarget?.name || deleteTarget?.type}" from the archive?`}
                confirmLabel="Delete Report"
                danger
                loading={deleting}
                onConfirm={confirmDelete}
                onCancel={() => setDeleteTarget(null)}
            />

            <PageHeader
                title="Reports & Municipal Analytics"
                subtitle="Verified issue analytics, CSV/JSON report builder, and searchable report archive"
                icon={<BarChartIcon size={20} />}
                actions={
                    <>
                        <button type="button" className="cc-btn cc-btn-secondary" onClick={handleDownloadFilteredIssuesCsv}>
                            <DownloadIcon size={15} /> Export Issues CSV
                        </button>
                        <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchAll}>
                            <RefreshIcon size={15} /> Refresh
                        </button>
                    </>
                }
            />

            <div className="cc-tabs" role="tablist">
                {[
                    { id: 'analytics', label: 'Analytics' },
                    { id: 'generate', label: 'Generate Report' },
                    { id: 'archive', label: `Report Archive (${reports.length})` }
                ].map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === t.id}
                        className={`cc-tab ${activeTab === t.id ? 'active' : ''}`}
                        onClick={() => setActiveTab(t.id)}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {activeTab === 'analytics' && (
                <>
                    <section className="cc-metrics-grid">
                        <MetricCard
                            label="Total Recorded Issues"
                            value={overview?.total ?? overview?.totalIssues ?? 0}
                            subtitle="Database verified"
                            icon={<FileTextIcon size={18} />}
                            tone="primary"
                        />
                        <MetricCard
                            label="Resolved Issues"
                            value={overview?.resolved ?? overview?.resolvedIssues ?? 0}
                            subtitle={overview?.resolutionRate !== undefined ? `${overview.resolutionRate}% resolution rate` : 'Verified closed/resolved'}
                            icon={<CheckCircleIcon size={18} />}
                            tone="success"
                        />
                        <MetricCard
                            label="SLA Compliance"
                            value={sla?.complianceRate !== undefined ? `${sla.complianceRate}%` : 'Unavailable'}
                            subtitle={sla?.breached !== undefined ? `${sla.breached} SLA breached` : 'SLA evaluation'}
                            icon={<ClockIcon size={18} />}
                            tone="warning"
                        />
                    </section>

                    <div className="cc-grid-main">
                        <ChartCard title="Department Workload Distribution" subtitle="Total civic tickets grouped by municipal department">
                            {departments.length === 0 ? (
                                <EmptyState title="No department analytics" description="Data will appear once issues are logged." />
                            ) : (
                                <div style={{ height: 280 }}>
                                    <Bar data={deptChartData} options={{ maintainAspectRatio: false, plugins: { legend: { display: false } } }} />
                                </div>
                            )}
                        </ChartCard>

                        <ChartCard title="Category Breakdown" subtitle="Reported issues by civic category">
                            {categories.length === 0 ? (
                                <EmptyState title="No category analytics" description="Data will appear once issues are categorized." />
                            ) : (
                                <div style={{ height: 280 }}>
                                    <Doughnut data={catChartData} options={{ maintainAspectRatio: false }} />
                                </div>
                            )}
                        </ChartCard>
                    </div>
                </>
            )}

            {activeTab === 'generate' && (
                <form className="cc-card" onSubmit={handleGenerateReport} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <h2 className="cc-card-title">Build Operational Report</h2>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Report Type</label>
                            <select className="cc-select" style={{ width: '100%' }} value={reportType} onChange={(e) => setReportType(e.target.value)}>
                                <option value="Executive Summary">Executive Summary</option>
                                <option value="Department Performance">Department Performance</option>
                                <option value="SLA Compliance Audit">SLA Compliance Audit</option>
                                <option value="Issue Inventory Export">Issue Inventory Export</option>
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Date Range</label>
                            <select className="cc-select" style={{ width: '100%' }} value={period} onChange={(e) => setPeriod(e.target.value)}>
                                <option value="7d">Last 7 Days</option>
                                <option value="30d">Last 30 Days</option>
                                <option value="90d">Last 90 Days</option>
                                <option value="all">All Time</option>
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Department</label>
                            <select className="cc-select" style={{ width: '100%' }} value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)}>
                                <option value="all">All Departments</option>
                                {departments.map((d, i) => {
                                    const label = d.department || d._id;
                                    return label ? <option key={i} value={label}>{label}</option> : null;
                                })}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Category</label>
                            <select className="cc-select" style={{ width: '100%' }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                                <option value="all">All Categories</option>
                                {categories.map((c, i) => {
                                    const label = c.category || c._id;
                                    return label ? <option key={i} value={label}>{label}</option> : null;
                                })}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Status Filter</label>
                            <select className="cc-select" style={{ width: '100%' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                                <option value="all">All Statuses</option>
                                <option value="reported">Reported</option>
                                <option value="verified">Verified</option>
                                <option value="assigned">Assigned</option>
                                <option value="in_progress">In Progress</option>
                                <option value="resolved">Resolved</option>
                                <option value="closed">Closed</option>
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Export Format</label>
                            <select className="cc-select" style={{ width: '100%' }} value={format} onChange={(e) => setFormat(e.target.value)}>
                                <option value="CSV">CSV Spreadsheet (Formula-Safe)</option>
                                <option value="JSON">JSON Archive Record</option>
                            </select>
                        </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                        <button type="button" className="cc-btn cc-btn-secondary" onClick={handleDownloadFilteredIssuesCsv}>
                            <DownloadIcon size={15} /> Instant Filtered CSV
                        </button>
                        <button type="submit" className="cc-btn cc-btn-primary" disabled={generating}>
                            {generating ? 'Generating...' : 'Generate & Archive Report'}
                        </button>
                    </div>
                </form>
            )}

            {activeTab === 'archive' && (
                <section className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="cc-card-header">
                        <div>
                            <h2 className="cc-card-title">Report Archive</h2>
                            <p className="cc-card-subtitle">Generated operational reports ready for authorized download or removal</p>
                        </div>
                        <SearchInput value={archiveSearch} onChange={setArchiveSearch} placeholder="Search report archive..." ariaLabel="Search archived reports" />
                    </div>

                    <DataTable
                        rows={filteredArchive}
                        columns={[
                            { key: 'name', header: 'Report Name', render: (r) => <strong>{r.name || r.type}</strong> },
                            { key: 'type', header: 'Type', render: (r) => r.type || 'Summary' },
                            { key: 'period', header: 'Period', render: (r) => r.period || '30d' },
                            { key: 'format', header: 'Format', render: (r) => r.format || 'CSV' },
                            { key: 'createdAt', header: 'Generated', render: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleString() : '—') },
                            {
                                key: 'actions',
                                header: 'Actions',
                                render: (r) => (
                                    <div style={{ display: 'flex', gap: 6 }}>
                                        <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => handleDownload(r)}>
                                            <DownloadIcon size={14} /> Download
                                        </button>
                                        <button type="button" className="cc-btn cc-btn-danger cc-btn-sm" onClick={() => setDeleteTarget(r)}>
                                            Delete
                                        </button>
                                    </div>
                                )
                            }
                        ]}
                        emptyState={<EmptyState title="No archived reports" description="Use Generate Report to create a downloadable snapshot." />}
                    />
                </section>
            )}
        </div>
    );
};

export default ReportsCenter;
