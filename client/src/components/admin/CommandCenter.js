import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useNavigate } from 'react-router-dom';
import {
  Chart as ChartJS,
  ArcElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend
} from 'chart.js';
import { Doughnut, Line, Bar } from 'react-chartjs-2';
import api from '../../services/api';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  PriorityBadge,
  ChartCard,
  MapLegend,
  Timeline,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  DateRangePicker,
  Toast
} from '../ui';
import {
  HomeIcon,
  ClipboardIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  UserCheckIcon,
  ClockIcon,
  RefreshIcon,
  DownloadIcon,
  PlusIcon,
  MapIcon,
  TargetIcon,
  BarChartIcon,
  CpuIcon
} from '../ui/Icons';
import {
  AdminReportIssueModal,
  AdminAssignWorkerModal,
  AdminCreateInterventionModal,
  AdminSystemStatusModal
} from './CommandCenterModals';

ChartJS.register(ArcElement, CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend);

const BENGALURU_CENTER = [12.9716, 77.5946];

const MapBoundsComponent = ({ markers, fallbackCenter }) => {
  const map = useMap();
  useEffect(() => {
    const valid = (markers || [])
      .filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng) && (m.lat !== 0 || m.lng !== 0))
      .map((m) => [m.lat, m.lng]);
    if (valid.length > 0) {
      map.fitBounds(valid, { padding: [36, 36], maxZoom: 14 });
    } else if (fallbackCenter) {
      map.setView(fallbackCenter, 12);
    }
  }, [markers, fallbackCenter, map]);
  return null;
};

const CommandCenter = ({ issues = [], workers = [], onRefresh }) => {
  const navigate = useNavigate();

  const [summary, setSummary] = useState(null);
  const [trendsData, setTrendsData] = useState([]);
  const [departmentsData, setDepartmentsData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [period, setPeriod] = useState('30d');
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const [toast, setToast] = useState(null);

  // Map filters
  const [mapCategory, setMapCategory] = useState('all');
  const [mapPriority, setMapPriority] = useState('all');
  const [mapStatus, setMapStatus] = useState('all');

  // Quick action modals
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [interventionModalOpen, setInterventionModalOpen] = useState(false);
  const [systemStatusModalOpen, setSystemStatusModalOpen] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchSummaryData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const days = period === '7d' ? 7 : period === '90d' ? 90 : period === 'all' ? 365 : 30;
      const start = new Date();
      start.setDate(start.getDate() - days);

      const [cmdRes, trendsRes, deptRes] = await Promise.all([
        api.get(`/admin/command-center?period=${period}`),
        api.get(`/analytics/trends?startDate=${start.toISOString()}`).catch(() => ({ data: [] })),
        api.get(`/analytics/departments?startDate=${start.toISOString()}`).catch(() => ({ data: [] }))
      ]);

      if (cmdRes.data?.data) {
        setSummary(cmdRes.data.data);
      }
      setTrendsData(Array.isArray(trendsRes.data) ? trendsRes.data : []);
      setDepartmentsData(Array.isArray(deptRes.data) ? deptRes.data : []);
      setLastRefreshed(new Date());
      if (isManual && onRefresh) onRefresh();
    } catch (err) {
      console.error('Error fetching command center data:', err);
      setError(err.response?.data?.message || err.message || 'Unable to fetch command center data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period, onRefresh]);

  useEffect(() => {
    fetchSummaryData(false);
  }, [fetchSummaryData]);

  const handleExport = async () => {
    try {
      const res = await api.get('/admin/command-center/export?format=csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `CivicConnect_Command_Center_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showToast('success', 'Command Center CSV exported.');
    } catch (err) {
      console.error('Export failed:', err);
      showToast('error', 'Failed to export Command Center data.');
    }
  };

  const serviceCenter = useMemo(() => {
    const sr = summary?.serviceRegion;
    return sr?.lat && sr?.lng ? [sr.lat, sr.lng] : BENGALURU_CENTER;
  }, [summary]);

  const mapMarkers = useMemo(() => {
    const list = summary?.mapMarkers || [];
    return list.filter((m) => {
      if (mapCategory !== 'all' && String(m.category).toLowerCase() !== mapCategory.toLowerCase()) return false;
      if (mapPriority !== 'all' && String(m.priority).toLowerCase() !== mapPriority.toLowerCase()) return false;
      if (mapStatus !== 'all' && String(m.status).toLowerCase() !== mapStatus.toLowerCase()) return false;
      return true;
    });
  }, [summary, mapCategory, mapPriority, mapStatus]);

  const uniqueMapCategories = useMemo(() => {
    const set = new Set((summary?.mapMarkers || []).map((m) => m.category).filter(Boolean));
    return Array.from(set);
  }, [summary]);

  if (loading && !summary) {
    return (
      <div>
        <PageHeader title="Command Center" subtitle="Municipal operations overview and situational triage." icon={<HomeIcon size={20} />} />
        <LoadingSkeleton rows={4} height={96} />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div>
        <PageHeader title="Command Center" subtitle="Municipal operations overview and situational triage." icon={<HomeIcon size={20} />} />
        <ErrorState message={error} onRetry={() => fetchSummaryData(false)} />
      </div>
    );
  }

  const kpis = summary?.kpis || {};
  const sla = summary?.slaCompliance || { overallPercentage: 0, withinSla: 0, atRisk: 0, breached: 0 };
  const categories = summary?.issueOverview?.categories || [];
  const attentionList = summary?.requiresAttention || [];
  const recentIssues = summary?.recentIssues || issues.slice(0, 5);
  const activeWorkers = summary?.activeWorkers || workers.slice(0, 5);
  const liveActivity = summary?.liveActivity || [];

  const categoryChartData = {
    labels: categories.slice(0, 6).map((c) => c.name),
    datasets: [
      {
        data: categories.slice(0, 6).map((c) => c.count),
        backgroundColor: ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DC2626', '#64748B'],
        borderWidth: 0
      }
    ]
  };

  const slaChartData = {
    labels: ['Within SLA', 'At Risk', 'Breached'],
    datasets: [
      {
        data: [sla.withinSla || 0, sla.atRisk || 0, sla.breached || 0],
        backgroundColor: ['#059669', '#D97706', '#DC2626'],
        borderWidth: 0
      }
    ]
  };

  const deptChartData = {
    labels: departmentsData.slice(0, 6).map((d) => d.department),
    datasets: [
      {
        label: 'Active Issues',
        data: departmentsData.slice(0, 6).map((d) => d.activeIssues || 0),
        backgroundColor: '#2563EB',
        borderRadius: 6
      },
      {
        label: 'Resolved',
        data: departmentsData.slice(0, 6).map((d) => d.resolvedIssues || 0),
        backgroundColor: '#059669',
        borderRadius: 6
      }
    ]
  };

  const trendsChartData = {
    labels: trendsData.map((t) => t.date),
    datasets: [
      {
        label: 'Reported',
        data: trendsData.map((t) => t.count || 0),
        borderColor: '#2563EB',
        backgroundColor: 'rgba(37, 99, 235, 0.1)',
        tension: 0.3
      },
      {
        label: 'Resolved',
        data: trendsData.map((t) => t.resolved || 0),
        borderColor: '#059669',
        backgroundColor: 'rgba(5, 150, 105, 0.1)',
        tension: 0.3
      }
    ]
  };

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Command Center"
        subtitle="Unified operational posture, SLA monitoring, and incident triage."
        icon={<HomeIcon size={20} />}
        meta={lastRefreshed ? `Last updated: ${lastRefreshed.toLocaleTimeString()}` : null}
        actions={
          <>
            <DateRangePicker
              value={period}
              onChange={setPeriod}
              options={[
                { value: '7d', label: 'Last 7 Days' },
                { value: '30d', label: 'Last 30 Days' },
                { value: '90d', label: 'Last 90 Days' },
                { value: 'all', label: 'All Time' }
              ]}
            />
            <button
              type="button"
              className="cc-btn cc-btn-secondary"
              onClick={() => fetchSummaryData(true)}
              disabled={refreshing}
            >
              <RefreshIcon size={16} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
            <button type="button" className="cc-btn cc-btn-primary" onClick={handleExport}>
              <DownloadIcon size={16} />
              <span>Export CSV</span>
            </button>
          </>
        }
      />

      {/* KPI Row */}
      <div className="cc-kpi-grid">
        <MetricCard
          label="Total Issues"
          value={kpis.totalIssues?.value ?? 0}
          subtitle={kpis.totalIssues?.trend != null ? `${kpis.totalIssues.trend >= 0 ? '+' : ''}${kpis.totalIssues.trend}% vs prior period` : 'Selected date range'}
          icon={<ClipboardIcon size={18} />}
          tone="primary"
          onClick={() => navigate('/admin/civic')}
        />
        <MetricCard
          label="High-Priority Active"
          value={kpis.highPriority?.value ?? 0}
          subtitle="Urgent & high severity open tickets"
          icon={<AlertTriangleIcon size={18} />}
          tone="danger"
          onClick={() => navigate('/admin/civic?priority=high')}
        />
        <MetricCard
          label="Resolved Issues"
          value={kpis.resolved?.value ?? 0}
          subtitle="Resolved or closed in range"
          icon={<CheckCircleIcon size={18} />}
          tone="success"
          onClick={() => navigate('/admin/civic?status=resolved')}
        />
        <MetricCard
          label="Active Workers"
          value={kpis.activeWorkers?.value ?? 0}
          subtitle={`${kpis.activeWorkers?.totalWorkers ?? workers.length} total registered workers`}
          icon={<UserCheckIcon size={18} />}
          tone="primary"
          onClick={() => navigate('/admin/workers')}
        />
        <MetricCard
          label="SLA Breaches"
          value={kpis.slaBreaches?.value ?? 0}
          subtitle={`${kpis.slaBreaches?.atRisk ?? 0} additional tickets at risk`}
          icon={<ClockIcon size={18} />}
          tone="warning"
          onClick={() => navigate('/admin/civic?slaRisk=true')}
        />
      </div>

      {/* Main Operational Split: Map (~65%) + Requires Attention (~35%) */}
      <div
        className="cc-responsive-grid-2"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.85fr) minmax(0, 1fr)',
          gap: 20,
          marginBottom: 24
        }}
      >
        <ChartCard
          title="Civic Operations Map"
          subtitle={`${mapMarkers.length} geocoded issues displayed`}
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <select
                className="cc-select"
                style={{ width: 'auto', minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                value={mapCategory}
                onChange={(e) => setMapCategory(e.target.value)}
                aria-label="Filter map by category"
              >
                <option value="all">All Categories</option>
                {uniqueMapCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                className="cc-select"
                style={{ width: 'auto', minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                value={mapPriority}
                onChange={(e) => setMapPriority(e.target.value)}
                aria-label="Filter map by priority"
              >
                <option value="all">All Priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>
              <select
                className="cc-select"
                style={{ width: 'auto', minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                value={mapStatus}
                onChange={(e) => setMapStatus(e.target.value)}
                aria-label="Filter map by status"
              >
                <option value="all">All Statuses</option>
                <option value="reported">Reported</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          }
        >
          <div style={{ height: 380, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--ui-border)' }}>
            <MapContainer center={serviceCenter} zoom={12} style={{ height: '100%', width: '100%' }}>
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapBoundsComponent markers={mapMarkers} fallbackCenter={serviceCenter} />
              {mapMarkers.map((m) => {
                const color = m.status === 'resolved' || m.status === 'closed'
                  ? '#059669'
                  : (m.priority === 'urgent' || m.priority === 'high' ? '#DC2626' : '#D97706');
                return (
                  <CircleMarker
                    key={m.id}
                    center={[m.lat, m.lng]}
                    radius={7}
                    pathOptions={{ color, fillColor: color, fillOpacity: 0.85, weight: 2 }}
                  >
                    <Popup>
                      <div style={{ fontSize: 12, minWidth: 180 }}>
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>{m.title}</div>
                        <div>Category: {m.category}</div>
                        <div>Status: {m.status} • Priority: {m.priority}</div>
                        <div>Location: {m.location}</div>
                        <button
                          type="button"
                          className="cc-btn cc-btn-primary cc-btn-sm"
                          style={{ marginTop: 8, width: '100%' }}
                          onClick={() => navigate(`/admin/civic?highlight=${m.id}`)}
                        >
                          View Details
                        </button>
                      </div>
                    </Popup>
                  </CircleMarker>
                );
              })}
            </MapContainer>
          </div>
          <MapLegend
            items={[
              { label: 'Urgent / High Priority', color: '#DC2626' },
              { label: 'Normal / Low Active', color: '#D97706' },
              { label: 'Resolved / Closed', color: '#059669' }
            ]}
          />
        </ChartCard>

        <div className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="cc-card-header" style={{ marginBottom: 4 }}>
            <div>
              <h3 className="cc-card-title">Requires Attention</h3>
              <div className="cc-support-text">SLA breaches, overdue items & unassigned urgent tasks</div>
            </div>
            <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/admin/civic')}>
              View All
            </button>
          </div>

          {attentionList.length === 0 ? (
            <EmptyState
              title="No urgent escalations"
              description="No SLA breaches or unassigned urgent complaints require immediate triage."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 390, overflowY: 'auto' }}>
              {attentionList.map((item) => (
                <div
                  key={item.id}
                  onClick={() => navigate(`/admin/civic?highlight=${item.id}`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/admin/civic?highlight=${item.id}`); }}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: `1px solid ${item.isBreached ? 'var(--ui-danger-border)' : 'var(--ui-border)'}`,
                    backgroundColor: item.isBreached ? 'var(--ui-danger-bg)' : 'var(--ui-bg)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className="cc-badge danger">{item.reason}</span>
                    <PriorityBadge priority={item.priority} />
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)' }}>{item.title}</div>
                  <div className="cc-caption-text">{item.department} • {item.location}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Actions Bar */}
      <div className="cc-card" style={{ marginBottom: 24 }}>
        <div className="cc-card-header" style={{ marginBottom: 12 }}>
          <h3 className="cc-card-title">Quick Operational Actions</h3>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="cc-btn cc-btn-primary" onClick={() => setReportModalOpen(true)}>
            <PlusIcon size={16} />
            <span>Report Issue</span>
          </button>
          <button type="button" className="cc-btn cc-btn-secondary" onClick={() => setAssignModalOpen(true)}>
            <UserCheckIcon size={16} />
            <span>Assign Worker</span>
          </button>
          <button type="button" className="cc-btn cc-btn-secondary" onClick={() => setInterventionModalOpen(true)}>
            <TargetIcon size={16} />
            <span>Create Intervention</span>
          </button>
          <button type="button" className="cc-btn cc-btn-secondary" onClick={() => navigate('/admin/live-map')}>
            <MapIcon size={16} />
            <span>View Live Map</span>
          </button>
          <button type="button" className="cc-btn cc-btn-secondary" onClick={() => navigate('/admin/reports')}>
            <BarChartIcon size={16} />
            <span>Generate Report</span>
          </button>
          <button type="button" className="cc-btn cc-btn-secondary" onClick={() => setSystemStatusModalOpen(true)}>
            <CpuIcon size={16} />
            <span>System Status</span>
          </button>
        </div>
      </div>

      {/* Analytics Section */}
      <div
        className="cc-responsive-grid-2"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 20, marginBottom: 24 }}
      >
        <ChartCard title="Issue Category Distribution" subtitle="Reported breakdown by department">
          {categories.length === 0 ? (
            <EmptyState title="No category data" description="No categorized issues in selected period." />
          ) : (
            <div style={{ height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Doughnut data={categoryChartData} options={{ maintainAspectRatio: false, plugins: { legend: { position: 'right' } } }} />
            </div>
          )}
        </ChartCard>

        <ChartCard title="SLA Compliance" subtitle={`${sla.overallPercentage ?? 0}% active tickets within SLA target`}>
          <div style={{ height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Doughnut data={slaChartData} options={{ maintainAspectRatio: false, plugins: { legend: { position: 'right' } } }} />
          </div>
        </ChartCard>

        <ChartCard title="Department Workload" subtitle="Active vs resolved volume per department">
          {departmentsData.length === 0 ? (
            <EmptyState title="No department data" description="No department workload records available for this window." />
          ) : (
            <div style={{ height: 240 }}>
              <Bar data={deptChartData} options={{ maintainAspectRatio: false, responsive: true, scales: { y: { beginAtZero: true } } }} />
            </div>
          )}
        </ChartCard>

        <ChartCard title="Operational Trends" subtitle="Reported vs resolved daily volume">
          {trendsData.length === 0 ? (
            <EmptyState title="No trend history" description="Insufficient historical trend points in selected range." />
          ) : (
            <div style={{ height: 240 }}>
              <Line data={trendsChartData} options={{ maintainAspectRatio: false, responsive: true, scales: { y: { beginAtZero: true } } }} />
            </div>
          )}
        </ChartCard>
      </div>

      {/* Bottom Section: Recent Issues, Active Workers, Recent Activity */}
      <div
        className="cc-responsive-grid-3"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 20 }}
      >
        {/* Recent Civic Issues */}
        <div className="cc-card">
          <div className="cc-card-header">
            <h3 className="cc-card-title">Recent Civic Issues</h3>
            <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/admin/civic')}>
              View All
            </button>
          </div>
          {recentIssues.length === 0 ? (
            <EmptyState title="No recent issues" description="No issues reported in this timeframe." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentIssues.slice(0, 5).map((issue) => (
                <div
                  key={issue.rawId || issue._id}
                  onClick={() => navigate(`/admin/civic?highlight=${issue.rawId || issue._id}`)}
                  style={{ padding: 10, borderRadius: 8, border: '1px solid var(--ui-border)', cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                    <span className="cc-mono-id">{issue.id || `#${String(issue._id).slice(-6).toUpperCase()}`}</span>
                    <StatusBadge status={issue.status} />
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)' }}>{issue.title}</div>
                  <div className="cc-caption-text">{issue.category || issue.department} • {issue.assignedTo || 'Unassigned'}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Workers */}
        <div className="cc-card">
          <div className="cc-card-header">
            <h3 className="cc-card-title">Field Workforce</h3>
            <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/admin/workers')}>
              View All
            </button>
          </div>
          {activeWorkers.length === 0 ? (
            <EmptyState title="No workers registered" description="Add workers in Worker Management." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {activeWorkers.slice(0, 5).map((w) => (
                <div
                  key={w.id || w._id}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 8, border: '1px solid var(--ui-border)' }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)' }}>{w.name}</div>
                    <div className="cc-caption-text">{w.role || w.department || 'Field Worker'}</div>
                  </div>
                  <StatusBadge status={w.rawStatus || w.dutyStatus || w.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="cc-card">
          <div className="cc-card-header">
            <h3 className="cc-card-title">Recent Activity</h3>
            <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/admin/audit')}>
              Audit Log
            </button>
          </div>
          <Timeline items={liveActivity.slice(0, 5)} />
        </div>
      </div>

      {/* Modals */}
      <AdminReportIssueModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        onSuccess={() => { fetchSummaryData(true); showToast('success', 'Civic issue created.'); }}
        workers={workers}
      />
      <AdminAssignWorkerModal
        isOpen={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        onSuccess={() => { fetchSummaryData(true); showToast('success', 'Worker assigned.'); }}
        issues={issues}
        workers={workers}
      />
      <AdminCreateInterventionModal
        isOpen={interventionModalOpen}
        onClose={() => setInterventionModalOpen(false)}
        onSuccess={() => { fetchSummaryData(true); showToast('success', 'Intervention created.'); }}
        issues={issues}
      />
      <AdminSystemStatusModal
        isOpen={systemStatusModalOpen}
        onClose={() => setSystemStatusModalOpen(false)}
      />
    </div>
  );
};

export default CommandCenter;
