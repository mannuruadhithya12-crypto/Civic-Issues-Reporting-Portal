import React, { useState, useEffect, useContext, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import api from '../services/api';
import { AuthContext } from '../context/AuthContext';
import { useDataMode } from '../context/DataModeContext';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  PriorityBadge,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Timeline,
  MapLegend
} from '../components/ui';
import {
  ClipboardIcon,
  ClockIcon,
  CheckCircleIcon,
  AlertTriangleIcon,
  MapPinIcon,
  RefreshIcon,
  NavigationIcon,
  BrainIcon,
  PlusIcon,
  WrenchIcon,
  MapIcon,
  ChevronRightIcon
} from '../components/ui/Icons';

const BENGALURU_CENTER = [12.9716, 77.5946];

const resolveImageUrl = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) return raw;
  return raw.startsWith('/') ? raw : `/${raw}`;
};

const getValidLatLng = (task) => {
  const coords = task?.location?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
};

const formatDueLabel = (task) => {
  if (task.status === 'resolved' || task.status === 'closed') {
    const dt = task.resolvedAt || task.updatedAt;
    return dt ? `Completed ${new Date(dt).toLocaleDateString()}` : 'Completed';
  }
  const deadline = task.sla?.deadline;
  if (!deadline) return 'No SLA deadline';
  const diffMs = new Date(deadline).getTime() - Date.now();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (task.sla?.isBreached || diffMs < 0) return 'Overdue';
  if (diffHours <= 24) return 'Due Today';
  return `Due ${new Date(deadline).toLocaleDateString()}`;
};

const WorkerDashboard = () => {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const { isDemoMode } = useDataMode();

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/worker/dashboard');
      setDashboard(res?.data || null);
    } catch (err) {
      console.error('WorkerDashboard load error:', err);
      setError(err?.response?.data?.message || 'Unable to load your field dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
    const onModeChanged = () => fetchDashboard();
    window.addEventListener('dataModeChanged', onModeChanged);
    return () => window.removeEventListener('dataModeChanged', onModeChanged);
  }, []);

  // Initialize and update Leaflet task map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(mapContainerRef.current, {
        center: BENGALURU_CENTER,
        zoom: 12,
        zoomControl: true
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(mapInstanceRef.current);
    }

    const map = mapInstanceRef.current;
    // Remove previous non-tile layers
    map.eachLayer((layer) => {
      if (!(layer instanceof L.TileLayer)) {
        map.removeLayer(layer);
      }
    });

    const tasks = dashboard?.nearbyTasks || dashboard?.todayTasks || [];
    const points = [];
    tasks.forEach((task) => {
      const latLng = getValidLatLng(task);
      if (!latLng) return;
      points.push(latLng);

      const isUrgent = task.priority === 'urgent' || task.priority === 'high' || task.sla?.isBreached;
      const color = isUrgent ? '#DC2626' : task.status === 'in_progress' ? '#D97706' : '#2563EB';
      const marker = L.circleMarker(latLng, {
        radius: isUrgent ? 9 : 7,
        color: '#FFFFFF',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.92
      }).addTo(map);

      const popup = document.createElement('div');
      popup.style.minWidth = '180px';
      const titleEl = document.createElement('div');
      titleEl.style.fontWeight = '600';
      titleEl.style.marginBottom = '4px';
      titleEl.textContent = task.title || 'Assigned Task';
      const addrEl = document.createElement('div');
      addrEl.style.fontSize = '12px';
      addrEl.style.color = '#64748B';
      addrEl.style.marginBottom = '8px';
      addrEl.textContent = task.location?.address || `${latLng[0].toFixed(4)}, ${latLng[1].toFixed(4)}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Open Task';
      btn.style.cssText = 'padding:4px 10px;border:none;border-radius:6px;background:#2563EB;color:#fff;font-size:12px;cursor:pointer;';
      btn.onclick = () => navigate(`/worker/tasks/${task._id}`);
      popup.appendChild(titleEl);
      popup.appendChild(addrEl);
      popup.appendChild(btn);
      marker.bindPopup(popup);
    });

    if (points.length === 1) {
      map.setView(points[0], 14);
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 15 });
    } else {
      map.setView(BENGALURU_CENTER, 12);
    }

    const timer = setTimeout(() => map.invalidateSize(), 150);
    return () => clearTimeout(timer);
  }, [dashboard, navigate]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const workerInfo = dashboard?.worker || user || {};
  const stats = dashboard?.stats || {
    assignedTasks: 0,
    totalTasks: 0,
    inProgress: 0,
    completed: 0,
    urgentTasks: 0,
    overdueCount: 0,
    completionRate: 0
  };

  const allTodayTasks = dashboard?.todayTasks || [];
  const activeQueue = allTodayTasks
    .filter((t) => t.status !== 'resolved' && t.status !== 'closed')
    .slice(0, 6);
  const topActiveTask = activeQueue[0] || allTodayTasks[0] || null;
  const recentActivity = (dashboard?.recentActivity || []).slice(0, 6).map((act) => ({
    title: act.title || act.action || 'Task Activity',
    detail: act.detail || act.text || '',
    timestamp: act.timestamp ? new Date(act.timestamp).toLocaleString() : '',
    tone: act.status === 'resolved' ? 'success' : act.status === 'in_progress' ? 'warning' : 'info'
  }));

  const todayStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });

  if (loading) {
    return (
      <div className="cc-page">
        <LoadingSkeleton rows={4} height={96} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="cc-page">
        <ErrorState title="Dashboard unavailable" message={error} onRetry={fetchDashboard} />
      </div>
    );
  }

  return (
    <div className="cc-page">
      <PageHeader
        title={`Welcome, ${workerInfo.name || 'Field Worker'}`}
        subtitle={`${todayStr} · ${workerInfo.department || 'Field Operations'}${isDemoMode ? ' · Demo Dataset' : ''}`}
        icon={<WrenchIcon size={20} />}
        meta={<StatusBadge status={workerInfo.dutyStatus || 'on_duty'} />}
        actions={
          <>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchDashboard}>
              <RefreshIcon size={15} /> Refresh
            </button>
            <button
              type="button"
              className="cc-btn cc-btn-primary"
              onClick={() => navigate(topActiveTask ? `/worker/tasks/${topActiveTask._id}` : '/worker/tasks')}
            >
              {topActiveTask ? 'Open Priority Task' : 'View My Tasks'}
            </button>
          </>
        }
      />

      {/* Verified KPI Grid */}
      <section className="cc-metrics-grid" aria-label="Worker KPI Summary">
        <MetricCard
          label="Active Assigned Tasks"
          value={stats.assignedTasks}
          subtitle={stats.totalTasks > 0 ? `${stats.totalTasks} total assigned` : 'No active assignments'}
          icon={<ClipboardIcon size={18} />}
          tone="primary"
          onClick={() => navigate('/worker/tasks?status=assigned')}
        />
        <MetricCard
          label="In Progress"
          value={stats.inProgress}
          subtitle="Currently being executed"
          icon={<ClockIcon size={18} />}
          tone="warning"
          onClick={() => navigate('/worker/tasks?status=in_progress')}
        />
        <MetricCard
          label="Completed Tasks"
          value={stats.completed}
          subtitle={stats.totalTasks > 0 ? `${stats.completionRate}% overall completion` : '0% completion'}
          icon={<CheckCircleIcon size={18} />}
          tone="success"
          onClick={() => navigate('/worker/tasks?status=resolved')}
        />
        <MetricCard
          label="Urgent Active Tasks"
          value={stats.urgentTasks}
          subtitle={stats.overdueCount > 0 ? `${stats.overdueCount} overdue SLA` : 'Within SLA thresholds'}
          icon={<AlertTriangleIcon size={18} />}
          tone={stats.urgentTasks > 0 ? 'danger' : 'success'}
          onClick={() => navigate('/worker/tasks?priority=urgent')}
        />
      </section>

      {/* Quick Actions Bar */}
      <section className="cc-card" style={{ padding: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cc-text-secondary)' }}>Quick Actions</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => navigate('/worker/tasks')}>
              <ClipboardIcon size={15} /> My Tasks
            </button>
            <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => navigate('/worker/map')}>
              <MapIcon size={15} /> Task Map
            </button>
            <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => navigate('/worker/assistant')}>
              <BrainIcon size={15} /> AI Assistant
            </button>
            <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => navigate('/submit')}>
              <PlusIcon size={15} /> Report Issue
            </button>
            {topActiveTask && (
              <button
                type="button"
                className="cc-btn cc-btn-primary cc-btn-sm"
                onClick={() => navigate(`/worker/tasks/${topActiveTask._id}`)}
              >
                <WrenchIcon size={15} /> Update Task
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Priority Task Queue + Task Map */}
      <div className="cc-grid-main">
        <section className="cc-card" style={{ minWidth: 0 }}>
          <div className="cc-card-header">
            <div>
              <h2 className="cc-card-title">Priority Task Queue</h2>
              <p className="cc-card-subtitle">Active field assignments ordered by urgency and SLA status</p>
            </div>
            <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/worker/tasks')}>
              View All <ChevronRightIcon size={14} />
            </button>
          </div>

          {activeQueue.length === 0 ? (
            <EmptyState
              title="No active tasks in your queue"
              description="All currently assigned tasks have been completed, or no new tasks have been dispatched yet."
              action={
                <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => navigate('/worker/tasks?status=resolved')}>
                  View Completed Tasks
                </button>
              }
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {activeQueue.map((task) => {
                const thumb = resolveImageUrl(task.images?.[0]);
                const latLng = getValidLatLng(task);
                const dueLabel = formatDueLabel(task);

                return (
                  <div
                    key={task._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/worker/tasks/${task._id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/worker/tasks/${task._id}`);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: 12,
                      border: '1px solid var(--cc-border)',
                      borderRadius: 10,
                      background: 'var(--cc-bg-subtle)',
                      cursor: 'pointer'
                    }}
                  >
                    <div
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: 8,
                        background: 'var(--cc-surface)',
                        border: '1px solid var(--cc-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        overflow: 'hidden'
                      }}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={task.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                      ) : (
                        <MapPinIcon size={20} className="cc-text-muted" />
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--cc-text-muted)' }}>
                          #{String(task._id).slice(-6).toUpperCase()}
                        </span>
                        <StatusBadge status={task.status} />
                        <PriorityBadge priority={task.priority} />
                        <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: '#EFF6FF', color: '#1D4ED8', fontWeight: 500 }}>
                          {task.category || task.department || 'General'}
                        </span>
                      </div>
                      <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--cc-text-heading)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {task.title}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--cc-text-secondary)', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        <span>{task.location?.address || 'Location pinned'}</span>
                        <span>·</span>
                        <span style={{ color: dueLabel === 'Overdue' ? 'var(--cc-danger)' : 'inherit', fontWeight: dueLabel === 'Overdue' ? 600 : 400 }}>
                          {dueLabel}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                      {latLng && (
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${latLng[0]},${latLng[1]}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="cc-btn cc-btn-secondary cc-btn-sm"
                          title="Navigate to site"
                        >
                          <NavigationIcon size={14} />
                        </a>
                      )}
                      <button
                        type="button"
                        className="cc-btn cc-btn-primary cc-btn-sm"
                        onClick={() => navigate(`/worker/tasks/${task._id}`)}
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
          <section className="cc-card">
            <div className="cc-card-header">
              <div>
                <h2 className="cc-card-title">Assigned Sites Map</h2>
                <p className="cc-card-subtitle">Verified GeoJSON task coordinates</p>
              </div>
              <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/worker/map')}>
                Full Map
              </button>
            </div>
            <div
              ref={mapContainerRef}
              style={{ height: 260, width: '100%', borderRadius: 10, border: '1px solid var(--cc-border)', overflow: 'hidden' }}
              aria-label="Assigned task locations map"
            />
            <div style={{ marginTop: 12 }}>
              <MapLegend
                items={[
                  { label: 'Urgent / Breached', color: '#DC2626' },
                  { label: 'In Progress', color: '#D97706' },
                  { label: 'Assigned', color: '#2563EB' }
                ]}
              />
            </div>
          </section>

          <section className="cc-card">
            <div className="cc-card-header">
              <div>
                <h2 className="cc-card-title">Recent Field Activity</h2>
                <p className="cc-card-subtitle">Latest recorded updates on your queue</p>
              </div>
            </div>
            {recentActivity.length === 0 ? (
              <EmptyState title="No recent updates" description="Updates will appear as you start or complete tasks." />
            ) : (
              <Timeline items={recentActivity} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default WorkerDashboard;
