import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  PriorityBadge,
  DataTable,
  FilterBar,
  FormModal,
  MapLegend,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Toast
} from '../ui';
import {
  ActivityIcon,
  ClipboardIcon,
  ClockIcon,
  UserCheckIcon,
  AlertTriangleIcon,
  RefreshIcon,
  DownloadIcon,
  PlusIcon
} from '../ui/Icons';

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

const LiveOperationsCenter = () => {
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [isStale, setIsStale] = useState(false);
  const [toast, setToast] = useState(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [timeRangeFilter, setTimeRangeFilter] = useState('30d');

  // Modals
  const [modalType, setModalType] = useState(null); // 'create' | 'dispatch' | 'status'
  const [formData, setFormData] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchSummary = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        category: categoryFilter,
        status: statusFilter,
        period: timeRangeFilter
      });
      const res = await api.get(`/admin/live-operations/summary?${params.toString()}`);
      if (res.data?.data) {
        setData(res.data.data);
        setLastUpdated(new Date());
        setIsStale(false);
      }
    } catch (err) {
      console.error('Error loading Live Operations data:', err);
      setError(err.response?.data?.message || 'Unable to poll live operations summary.');
      setIsStale(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [categoryFilter, statusFilter, timeRangeFilter]);

  useEffect(() => {
    setLoading(true);
    fetchSummary(false);

    // Honest 30s polling with strict cleanup on unmount
    const pollTimer = setInterval(() => {
      fetchSummary(false);
    }, 30000);

    const staleTimer = setInterval(() => {
      setLastUpdated((prev) => {
        if (prev && Date.now() - prev.getTime() > 65000) {
          setIsStale(true);
        }
        return prev;
      });
    }, 15000);

    return () => {
      clearInterval(pollTimer);
      clearInterval(staleTimer);
    };
  }, [fetchSummary]);

  const handleCreateOperation = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/admin/live-operations/create-operation', formData);
      setModalType(null);
      setFormData({});
      showToast('success', 'Operation created.');
      fetchSummary(true);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to create operation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDispatchTeam = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/admin/live-operations/dispatch', formData);
      setModalType(null);
      setFormData({});
      showToast('success', 'Worker dispatched to operation.');
      fetchSummary(true);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to dispatch worker.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (e) => {
    e.preventDefault();
    if (!formData.issueId || !formData.status) return;
    setSubmitting(true);
    try {
      await api.patch(`/issues/${formData.issueId}/status`, { status: formData.status });
      setModalType(null);
      setFormData({});
      showToast('success', `Operation status updated to ${formData.status}.`);
      fetchSummary(true);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Status transition rejected.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await api.get('/admin/command-center/export?format=csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Live_Operations_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showToast('success', 'Operational report downloaded.');
    } catch {
      showToast('error', 'Failed to export operational report.');
    }
  };

  const serviceCenter = useMemo(() => {
    const sr = data?.serviceRegion;
    return sr?.lat && sr?.lng ? [sr.lat, sr.lng] : BENGALURU_CENTER;
  }, [data]);

  if (loading && !data) {
    return (
      <div>
        <PageHeader title="Live Operations" subtitle="Operational dispatch, active queues, and SLA monitoring." icon={<ActivityIcon size={20} />} />
        <LoadingSkeleton rows={4} height={96} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div>
        <PageHeader title="Live Operations" subtitle="Operational dispatch, active queues, and SLA monitoring." icon={<ActivityIcon size={20} />} />
        <ErrorState message={error} onRetry={() => fetchSummary(true)} />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const mapMarkers = data?.mapMarkers || [];
  const ongoingOperations = data?.ongoingOperations || [];
  const activityFeed = data?.activityFeed || [];
  const fieldTeams = data?.activeFieldTeams || { onDuty: 0, busy: 0, offDuty: 0, slaBreached: 0 };
  const workersList = data?.workers || [];
  const teamDeployment = data?.teamDeployment || [];

  const columns = [
    { key: 'id', header: 'Op ID', render: (r) => <span className="cc-mono-id">{r.id}</span> },
    {
      key: 'operation',
      header: 'Operation',
      render: (r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.operation}</div>
          <div className="cc-caption-text">{r.location}</div>
        </div>
      )
    },
    { key: 'category', header: 'Department' },
    { key: 'team', header: 'Assigned Worker' },
    { key: 'priority', header: 'Priority', render: (r) => <PriorityBadge priority={r.priority} /> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'sla',
      header: 'SLA',
      render: (r) => (r.isBreached ? <span className="cc-badge danger">Breached</span> : (r.slaDueAt ? new Date(r.slaDueAt).toLocaleDateString() : 'Not set'))
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
          <button
            type="button"
            className="cc-btn cc-btn-secondary cc-btn-sm"
            onClick={() => navigate(`/admin/civic?highlight=${r.issueId}`)}
          >
            View
          </button>
          <button
            type="button"
            className="cc-btn cc-btn-primary cc-btn-sm"
            onClick={() => { setFormData({ issueId: r.issueId, workerId: r.assignedToId || '' }); setModalType('dispatch'); }}
          >
            Dispatch
          </button>
          <button
            type="button"
            className="cc-btn cc-btn-secondary cc-btn-sm"
            onClick={() => { setFormData({ issueId: r.issueId, status: r.status === 'assigned' ? 'in_progress' : 'resolved' }); setModalType('status'); }}
          >
            Status
          </button>
        </div>
      )
    }
  ];

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Live Operations & Dispatch"
        subtitle="Coordinate field teams, assign queued incidents, and monitor SLA compliance."
        icon={<ActivityIcon size={20} />}
        meta={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span>Auto-polling every 30s (periodic refresh, not continuous GPS telemetry)</span>
            {lastUpdated && <span>• Last poll: {lastUpdated.toLocaleTimeString()}</span>}
            {isStale && <span className="cc-badge warning">Stale Data — Retry</span>}
          </span>
        }
        actions={
          <>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={() => fetchSummary(true)} disabled={refreshing}>
              <RefreshIcon size={16} />
              <span>{refreshing ? 'Polling...' : 'Refresh'}</span>
            </button>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={handleExport}>
              <DownloadIcon size={16} />
              <span>Export Report</span>
            </button>
            <button type="button" className="cc-btn cc-btn-primary" onClick={() => { setFormData({ priority: 'normal', department: 'Roads' }); setModalType('create'); }}>
              <PlusIcon size={16} />
              <span>Create Operation</span>
            </button>
          </>
        }
      />

      {error && (
        <div style={{ marginBottom: 16 }}>
          <ErrorState title="Polling Warning" message={error} onRetry={() => fetchSummary(true)} />
        </div>
      )}

      <div className="cc-kpi-grid">
        <MetricCard label="Active Operations" value={kpis.activeOperations?.count ?? 0} icon={<ActivityIcon size={18} />} tone="primary" />
        <MetricCard label="In Progress" value={kpis.inProgress?.count ?? 0} icon={<ClockIcon size={18} />} tone="warning" />
        <MetricCard label="Critical Operations" value={kpis.criticalOperations?.count ?? 0} icon={<AlertTriangleIcon size={18} />} tone="danger" />
        <MetricCard label="Workers On Duty" value={kpis.activeWorkers?.count ?? 0} icon={<UserCheckIcon size={18} />} tone="success" />
        <MetricCard label="SLA Breaches" value={kpis.slaBreached?.count ?? 0} icon={<ClipboardIcon size={18} />} tone="danger" />
      </div>

      <FilterBar
        hasActiveFilters={categoryFilter !== 'all' || statusFilter !== 'all' || timeRangeFilter !== '30d'}
        onClear={() => { setCategoryFilter('all'); setStatusFilter('all'); setTimeRangeFilter('30d'); }}
      >
        <select className="cc-select" style={{ width: 'auto' }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by department">
          <option value="all">All Departments</option>
          <option value="Potholes">Potholes</option>
          <option value="Roads">Roads</option>
          <option value="Water">Water</option>
          <option value="Sanitation">Sanitation</option>
          <option value="Electrical">Electrical</option>
          <option value="Drainage">Drainage</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="all">All Statuses</option>
          <option value="reported">Reported</option>
          <option value="verified">Verified</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={timeRangeFilter} onChange={(e) => setTimeRangeFilter(e.target.value)} aria-label="Timeframe">
          <option value="24h">Last 24 Hours</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>
      </FilterBar>

      {/* Map + Worker Deployment & Feed */}
      <div
        className="cc-responsive-grid-2"
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.7fr) minmax(0, 1fr)', gap: 20, marginBottom: 24 }}
      >
        <div className="cc-card" style={{ padding: 16 }}>
          <div className="cc-card-header">
            <div>
              <h3 className="cc-card-title">Operational Incident Map</h3>
              <div className="cc-caption-text">{mapMarkers.length} geocoded operations in view</div>
            </div>
          </div>
          <div style={{ height: 360, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--ui-border)' }}>
            <MapContainer center={serviceCenter} zoom={12} style={{ height: '100%', width: '100%' }}>
              <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <MapBoundsComponent markers={mapMarkers} fallbackCenter={serviceCenter} />
              {mapMarkers.map((m) => {
                const color = m.type === 'critical' ? '#DC2626' : (m.status === 'resolved' ? '#059669' : '#2563EB');
                return (
                  <CircleMarker key={m.id} center={[m.lat, m.lng]} radius={7} pathOptions={{ color, fillColor: color, fillOpacity: 0.85, weight: 2 }}>
                    <Popup>
                      <div style={{ fontSize: 12 }}>
                        <div style={{ fontWeight: 700 }}>{m.title}</div>
                        <div>{m.category} • {m.status}</div>
                        <div>Assigned: {m.assignedTo}</div>
                        <div>{m.locationName}</div>
                      </div>
                    </Popup>
                  </CircleMarker>
                );
              })}
            </MapContainer>
          </div>
          <MapLegend
            items={[
              { label: 'Critical / Urgent Operation', color: '#DC2626' },
              { label: 'Standard Active Operation', color: '#2563EB' },
              { label: 'Completed', color: '#059669' }
            ]}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Workforce & Resource Availability</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--ui-success-bg)' }}>
                <div className="cc-caption-text">On Duty</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ui-success)' }}>{fieldTeams.onDuty}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--ui-warning-bg)' }}>
                <div className="cc-caption-text">Busy</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ui-warning)' }}>{fieldTeams.busy}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--ui-surface-subtle)' }}>
                <div className="cc-caption-text">Off Duty</div>
                <div style={{ fontSize: 20, fontWeight: 700 }}>{fieldTeams.offDuty}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--ui-danger-bg)' }}>
                <div className="cc-caption-text">SLA Breached</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--ui-danger)' }}>{fieldTeams.slaBreached}</div>
              </div>
            </div>
            <div className="cc-caption-text">
              Vehicle fleet assignment unavailable (no vehicle fleet backend configured).
            </div>
          </div>

          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 10 }}>Department Deployment</h3>
            {teamDeployment.length === 0 ? (
              <p className="cc-support-text">No active department workload in period.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {teamDeployment.map((d) => (
                  <div key={d.name}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600 }}>{d.name}</span>
                      <span>{d.count} ({d.percentage}%)</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 3, background: 'var(--ui-surface-subtle)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${d.percentage}%`, background: 'var(--ui-primary)' }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dispatch Queue Table */}
      <div className="cc-card" style={{ padding: 0, overflow: 'hidden', marginBottom: 24 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 className="cc-card-title">Dispatch & Active Operations Queue ({ongoingOperations.length})</h3>
          <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => setModalType('dispatch')}>
            Dispatch Worker
          </button>
        </div>
        <DataTable
          columns={columns}
          rows={ongoingOperations}
          keyField="issueId"
          emptyState={<EmptyState title="No active operations in queue" description="All issues in the selected filter are resolved or closed." />}
        />
      </div>

      {/* Activity Stream */}
      <div className="cc-card">
        <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Recent Operational Activity Stream</h3>
        {activityFeed.length === 0 ? (
          <EmptyState title="No recent events" description="No recent updates in the selected time range." />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
            {activityFeed.slice(0, 6).map((item) => (
              <div key={item.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--ui-border)' }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{item.title}</div>
                <div className="cc-caption-text">
                  {item.location} • {item.timestamp ? new Date(item.timestamp).toLocaleString() : 'Unavailable'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Operation Modal */}
      <FormModal isOpen={modalType === 'create'} title="Create Field Operation" onClose={() => setModalType(null)} onSubmit={handleCreateOperation} submitLabel="Create Operation" loading={submitting}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input className="cc-input" placeholder="Operation / Issue Title *" required value={formData.title || ''} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
          <textarea className="cc-textarea" rows={3} placeholder="Operational Description *" required value={formData.description || ''} onChange={(e) => setFormData({ ...formData, description: e.target.value })} />
          <input className="cc-input" placeholder="Location Address *" required value={formData.location || ''} onChange={(e) => setFormData({ ...formData, location: e.target.value })} />
          <select className="cc-select" value={formData.department || 'Roads'} onChange={(e) => setFormData({ ...formData, department: e.target.value })}>
            <option value="Roads">Roads</option>
            <option value="Sanitation">Sanitation</option>
            <option value="Water leakage">Water leakage</option>
            <option value="Drainage issues">Drainage issues</option>
            <option value="Streetlight failures">Streetlight failures</option>
          </select>
          <select className="cc-select" value={formData.priority || 'normal'} onChange={(e) => setFormData({ ...formData, priority: e.target.value })}>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
      </FormModal>

      {/* Dispatch Worker Modal */}
      <FormModal isOpen={modalType === 'dispatch'} title="Dispatch Worker to Operation" onClose={() => setModalType(null)} onSubmit={handleDispatchTeam} submitLabel="Dispatch Team" loading={submitting}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <select className="cc-select" required value={formData.issueId || ''} onChange={(e) => setFormData({ ...formData, issueId: e.target.value })}>
            <option value="">Select Operation *</option>
            {ongoingOperations.map((op) => (
              <option key={op.issueId} value={op.issueId}>{op.operation} ({op.status})</option>
            ))}
          </select>
          <select className="cc-select" required value={formData.workerId || ''} onChange={(e) => setFormData({ ...formData, workerId: e.target.value })}>
            <option value="">Select Worker *</option>
            {workersList.map((w) => (
              <option key={w._id} value={w._id}>{w.name} — {w.department} ({w.dutyStatus})</option>
            ))}
          </select>
          <textarea className="cc-textarea" rows={2} placeholder="Dispatch notes (optional)" value={formData.notes || ''} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} />
        </div>
      </FormModal>

      {/* Update Status Modal */}
      <FormModal isOpen={modalType === 'status'} title="Update Operation Status" onClose={() => setModalType(null)} onSubmit={handleStatusUpdate} submitLabel="Update Status" loading={submitting}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <select className="cc-select" required value={formData.status || ''} onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
      </FormModal>
    </div>
  );
};

export default LiveOperationsCenter;
