import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Circle, Popup, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  PriorityBadge,
  FilterBar,
  SearchInput,
  MapLegend,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Toast
} from '../ui';
import {
  MapIcon,
  ClipboardIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  UserCheckIcon,
  ClockIcon,
  RefreshIcon,
  DownloadIcon,
  NavigationIcon
} from '../ui/Icons';

const BENGALURU_CENTER = [12.9716, 77.5946];

const createIssueIcon = (color) =>
  L.divIcon({
    className: 'cc-cluster-marker',
    html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,0.35);"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8]
  });

const MapViewportController = ({ markers, fallbackCenter, fitTrigger, recenterTrigger }) => {
  const map = useMap();

  useEffect(() => {
    const valid = (markers || [])
      .filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng) && (m.lat !== 0 || m.lng !== 0))
      .map((m) => [m.lat, m.lng]);
    if (valid.length > 0) {
      map.fitBounds(valid, { padding: [40, 40], maxZoom: 14 });
    } else if (fallbackCenter) {
      map.setView(fallbackCenter, 12);
    }
  }, [markers, fallbackCenter, fitTrigger, map]);

  useEffect(() => {
    if (recenterTrigger > 0 && fallbackCenter) {
      map.setView(fallbackCenter, 12);
    }
  }, [recenterTrigger, fallbackCenter, map]);

  return null;
};

const LiveMapCenter = () => {
  const navigate = useNavigate();
  const mapWrapperRef = useRef(null);

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [timeRangeFilter, setTimeRangeFilter] = useState('30d');
  const [searchAreaInput, setSearchAreaInput] = useState('');

  // Map Controls & Layers
  const [mapTileType, setMapTileType] = useState('street');
  const [clusterEnabled, setClusterEnabled] = useState(true);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [layers, setLayers] = useState({
    issues: true,
    hotspots: true,
    assigned: true,
    interventions: true,
    slaRisk: true
  });

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchLiveMapData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        category: categoryFilter,
        priority: priorityFilter,
        status: statusFilter,
        department: departmentFilter,
        timeRange: timeRangeFilter,
        searchArea: searchAreaInput.trim()
      });
      const res = await api.get(`/admin/live-map/summary?${params.toString()}`);
      if (res.data?.data) {
        setSummary(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching Live Map data:', err);
      setError(err.response?.data?.message || 'Unable to load GIS Live Map data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [categoryFilter, priorityFilter, statusFilter, departmentFilter, timeRangeFilter, searchAreaInput]);

  useEffect(() => {
    fetchLiveMapData(false);
  }, [fetchLiveMapData]);

  const handleResetFilters = () => {
    setCategoryFilter('all');
    setPriorityFilter('all');
    setStatusFilter('all');
    setDepartmentFilter('all');
    setTimeRangeFilter('30d');
    setSearchAreaInput('');
  };

  const handleExport = async () => {
    try {
      const res = await api.get('/admin/command-center/export?format=csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `CivicConnect_LiveMap_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showToast('success', 'GIS issue export downloaded.');
    } catch {
      showToast('error', 'Failed to export map issues.');
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && mapWrapperRef.current?.requestFullscreen) {
      mapWrapperRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => setIsFullscreen((p) => !p));
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => setIsFullscreen(false));
    } else {
      setIsFullscreen((p) => !p);
    }
  };

  const serviceCenter = useMemo(() => {
    const sr = summary?.serviceRegion;
    return sr?.lat && sr?.lng ? [sr.lat, sr.lng] : BENGALURU_CENTER;
  }, [summary]);

  const visibleMarkers = useMemo(() => {
    const all = summary?.markers || [];
    return all.filter((m) => {
      if (m.isSlaRisk && layers.slaRisk) return true;
      if (m.isAssigned && layers.assigned) return true;
      return layers.issues;
    });
  }, [summary, layers]);

  const hotspots = layers.hotspots ? (summary?.hotspots || []) : [];
  const interventions = layers.interventions ? (summary?.interventions || []) : [];
  const kpis = summary?.kpis || {};
  const activeWorkers = summary?.activeWorkers || [];
  const nearbyIssues = summary?.nearbyIssues || [];
  const activityFeed = summary?.activityFeed || [];

  const hasActiveFilters = Boolean(
    categoryFilter !== 'all' || priorityFilter !== 'all' || statusFilter !== 'all' || departmentFilter !== 'all' || timeRangeFilter !== '30d' || searchAreaInput
  );

  if (loading && !summary) {
    return (
      <div>
        <PageHeader title="Live Map" subtitle="Geospatial monitoring of municipal civic incidents and active interventions." icon={<MapIcon size={20} />} />
        <LoadingSkeleton rows={4} height={96} />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div>
        <PageHeader title="Live Map" subtitle="Geospatial monitoring of municipal civic incidents and active interventions." icon={<MapIcon size={20} />} />
        <ErrorState message={error} onRetry={() => fetchLiveMapData(false)} />
      </div>
    );
  }

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Live Map"
        subtitle={`Service region: ${summary?.serviceRegion?.name || 'Bengaluru'} • ${visibleMarkers.length} geocoded records`}
        icon={<MapIcon size={20} />}
        meta={summary?.lastUpdatedAt ? `Last updated: ${new Date(summary.lastUpdatedAt).toLocaleTimeString()}` : null}
        actions={
          <>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={() => fetchLiveMapData(true)} disabled={refreshing}>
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

      <div className="cc-kpi-grid">
        <MetricCard label="Total Issues" value={kpis.totalIssues?.value ?? 0} icon={<ClipboardIcon size={18} />} tone="primary" onClick={() => navigate('/admin/civic')} />
        <MetricCard label="High Priority Active" value={kpis.highPriority?.value ?? 0} icon={<AlertTriangleIcon size={18} />} tone="danger" onClick={() => navigate('/admin/civic?priority=high')} />
        <MetricCard label="Resolved" value={kpis.resolved?.value ?? 0} icon={<CheckCircleIcon size={18} />} tone="success" onClick={() => navigate('/admin/civic?status=resolved')} />
        <MetricCard label="Active Workers" value={kpis.activeWorkers?.value ?? 0} icon={<UserCheckIcon size={18} />} tone="primary" onClick={() => navigate('/admin/workers')} />
        <MetricCard label="SLA At Risk / Breached" value={kpis.slaAtRisk?.value ?? 0} icon={<ClockIcon size={18} />} tone="warning" onClick={() => navigate('/admin/civic?slaRisk=true')} />
      </div>

      <FilterBar onClear={handleResetFilters} hasActiveFilters={hasActiveFilters}>
        <SearchInput value={searchAreaInput} onChange={setSearchAreaInput} placeholder="Search area, road, or title..." ariaLabel="Search map area" />

        <select className="cc-select" style={{ width: 'auto' }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Category filter">
          <option value="all">All Categories</option>
          <option value="Potholes">Potholes</option>
          <option value="Roads">Roads</option>
          <option value="Water leakage">Water leakage</option>
          <option value="Garbage overflow">Garbage overflow</option>
          <option value="Streetlight failures">Streetlight failures</option>
          <option value="Drainage issues">Drainage issues</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Priority filter">
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
          <option value="low">Low</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status filter">
          <option value="all">All Statuses</option>
          <option value="reported">Reported</option>
          <option value="verified">Verified</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} aria-label="Department filter">
          <option value="all">All Departments</option>
          <option value="Roads">Roads</option>
          <option value="Sanitation">Sanitation</option>
          <option value="Water">Water</option>
          <option value="Electrical">Electrical</option>
          <option value="Drainage">Drainage</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={timeRangeFilter} onChange={(e) => setTimeRangeFilter(e.target.value)} aria-label="Date range">
          <option value="24h">Last 24 Hours</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="all">All Time</option>
        </select>
      </FilterBar>

      {/* Main Map + Side Insights Grid */}
      <div
        className="cc-responsive-grid-2"
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2.2fr) minmax(0, 1fr)', gap: 20, marginBottom: 24 }}
      >
        <div
          ref={mapWrapperRef}
          className="cc-card"
          style={{
            padding: 16,
            position: isFullscreen ? 'fixed' : 'relative',
            inset: isFullscreen ? 0 : undefined,
            zIndex: isFullscreen ? 1400 : undefined
          }}
        >
          {/* Map Toolbar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input type="checkbox" checked={layers.issues} onChange={() => setLayers((l) => ({ ...l, issues: !l.issues }))} />
                <span>Issues</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input type="checkbox" checked={layers.hotspots} onChange={() => setLayers((l) => ({ ...l, hotspots: !l.hotspots }))} />
                <span>Hotspots ({hotspots.length})</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input type="checkbox" checked={layers.interventions} onChange={() => setLayers((l) => ({ ...l, interventions: !l.interventions }))} />
                <span>Interventions ({interventions.length})</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input type="checkbox" checked={layers.slaRisk} onChange={() => setLayers((l) => ({ ...l, slaRisk: !l.slaRisk }))} />
                <span>SLA Risk</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input type="checkbox" checked={clusterEnabled} onChange={() => setClusterEnabled((c) => !c)} />
                <span>Cluster Markers</span>
              </label>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => setFitTrigger((t) => t + 1)}>
                Fit Bounds
              </button>
              <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => setRecenterTrigger((t) => t + 1)}>
                <NavigationIcon size={14} />
                <span>Recenter</span>
              </button>
              <button
                type="button"
                className="cc-btn cc-btn-secondary cc-btn-sm"
                onClick={() => setMapTileType((t) => (t === 'street' ? 'satellite' : 'street'))}
              >
                {mapTileType === 'street' ? 'Satellite' : 'Street'}
              </button>
              <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={toggleFullscreen}>
                {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              </button>
            </div>
          </div>

          <div style={{ height: isFullscreen ? 'calc(100vh - 150px)' : 480, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--ui-border)' }}>
            <MapContainer center={serviceCenter} zoom={12} style={{ height: '100%', width: '100%' }}>
              <TileLayer
                attribution={mapTileType === 'satellite' ? '&copy; Esri & OpenStreetMap contributors' : '&copy; OpenStreetMap contributors'}
                url={
                  mapTileType === 'satellite'
                    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
                    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
                }
              />
              <MapViewportController
                markers={visibleMarkers}
                fallbackCenter={serviceCenter}
                fitTrigger={fitTrigger}
                recenterTrigger={recenterTrigger}
              />

              {/* Hotspot Circles */}
              {hotspots.map((h) => (
                <Circle
                  key={h.id}
                  center={[h.lat, h.lng]}
                  radius={h.radiusMeters || 350}
                  pathOptions={{ color: '#7C3AED', fillColor: '#7C3AED', fillOpacity: 0.14, weight: 2 }}
                >
                  <Popup>
                    <div style={{ fontSize: 12 }}>
                      <div style={{ fontWeight: 700 }}>{h.name}</div>
                      <div>Issues in cluster: {h.issueCount}</div>
                      <div>Severity: {h.severityLevel}</div>
                    </div>
                  </Popup>
                </Circle>
              ))}

              {/* Active Intervention Markers */}
              {interventions.map((iv) => (
                <CircleMarker
                  key={iv.id}
                  center={[iv.lat, iv.lng]}
                  radius={10}
                  pathOptions={{ color: '#7C3AED', fillColor: '#7C3AED', fillOpacity: 0.9, weight: 2 }}
                >
                  <Popup>
                    <div style={{ fontSize: 12 }}>
                      <div style={{ fontWeight: 700 }}>Intervention: {iv.title}</div>
                      <div>Department: {iv.department}</div>
                      <div>Status: {iv.status}</div>
                      {iv.issueId && (
                        <button
                          type="button"
                          className="cc-btn cc-btn-primary cc-btn-sm"
                          style={{ marginTop: 6, width: '100%' }}
                          onClick={() => navigate(`/admin/civic?highlight=${iv.issueId}`)}
                        >
                          View Details
                        </button>
                      )}
                    </div>
                  </Popup>
                </CircleMarker>
              ))}

              {/* Issue Markers (Clustered or Direct) */}
              {clusterEnabled ? (
                <MarkerClusterGroup chunkedLoading>
                  {visibleMarkers.map((m) => {
                    const color = m.status === 'resolved' || m.status === 'closed'
                      ? '#059669'
                      : (m.priority === 'urgent' || m.priority === 'high' ? '#DC2626' : '#D97706');
                    return (
                      <CircleMarker
                        key={m.id}
                        center={[m.lat, m.lng]}
                        radius={7}
                        pathOptions={{ color, fillColor: color, fillOpacity: 0.85, weight: 2 }}
                        icon={createIssueIcon(color)}
                      >
                        <Popup>
                          <div style={{ fontSize: 12, minWidth: 190 }}>
                            <div style={{ fontWeight: 700, marginBottom: 4 }}>{m.title}</div>
                            <div>Category: {m.category}</div>
                            <div>Priority: {m.priority} • Status: {m.status}</div>
                            <div>Assigned: {m.assignedToName}</div>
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
                </MarkerClusterGroup>
              ) : (
                visibleMarkers.map((m) => {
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
                        <div style={{ fontSize: 12, minWidth: 190 }}>
                          <div style={{ fontWeight: 700, marginBottom: 4 }}>{m.title}</div>
                          <div>Category: {m.category}</div>
                          <div>Priority: {m.priority} • Status: {m.status}</div>
                          <div>Assigned: {m.assignedToName}</div>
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
                })
              )}
            </MapContainer>
          </div>

          <MapLegend
            items={[
              { label: 'High / Urgent Issue', color: '#DC2626' },
              { label: 'Normal / Low Issue', color: '#D97706' },
              { label: 'Resolved Issue', color: '#059669' },
              { label: 'DBSCAN Hotspot / Intervention', color: '#7C3AED' }
            ]}
          />
        </div>

        {/* Right Column: Recent Spatial Issues & Activity */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="cc-card">
            <div className="cc-card-header">
              <h3 className="cc-card-title">Nearby & Recent Issues</h3>
              <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/admin/civic')}>
                All Issues
              </button>
            </div>
            {nearbyIssues.length === 0 ? (
              <EmptyState title="No nearby issues" description="No recent geocoded issues found." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {nearbyIssues.map((ni) => (
                  <div
                    key={ni.id}
                    onClick={() => navigate(`/admin/civic?highlight=${ni.id}`)}
                    style={{ padding: 10, borderRadius: 8, border: '1px solid var(--ui-border)', cursor: 'pointer' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                      <PriorityBadge priority={ni.priority} />
                      <span className="cc-caption-text">{ni.distanceKm !== null ? `${ni.distanceKm} km` : 'Distance N/A'}</span>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{ni.title}</div>
                    <div className="cc-caption-text">{ni.location}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="cc-card">
            <div className="cc-card-header">
              <h3 className="cc-card-title">Activity Feed</h3>
            </div>
            {activityFeed.length === 0 ? (
              <EmptyState title="No recent events" description="Operational activity will appear here." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {activityFeed.slice(0, 5).map((ev) => (
                  <div key={ev.id} style={{ paddingBottom: 8, borderBottom: '1px solid var(--ui-surface-subtle)' }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{ev.title}</div>
                    <div className="cc-caption-text">
                      {ev.subtitle} • {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : 'Unknown time'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Worker Status & Fleet Telemetry Notice (Zero Fictional Coordinates) */}
      <div
        className="cc-responsive-grid-2"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 20 }}
      >
        <div className="cc-card">
          <div className="cc-card-header">
            <div>
              <h3 className="cc-card-title">Field Workers Status</h3>
              <div className="cc-caption-text">Live GPS telemetry unavailable; showing recorded duty states & locations</div>
            </div>
            <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={() => navigate('/admin/workers')}>
              Manage
            </button>
          </div>
          {activeWorkers.length === 0 ? (
            <EmptyState title="No workers recorded" description="Register workers in Worker Management." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {activeWorkers.slice(0, 6).map((w) => (
                <div key={w.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 8, border: '1px solid var(--ui-border)' }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{w.name}</div>
                    <div className="cc-caption-text">
                      {w.role} • {w.location} • Last update: {w.lastUpdate ? new Date(w.lastUpdate).toLocaleDateString() : 'Unavailable'}
                    </div>
                  </div>
                  <StatusBadge status={w.rawStatus || w.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="cc-card">
          <div className="cc-card-header">
            <div>
              <h3 className="cc-card-title">Municipal Vehicle Telemetry</h3>
              <div className="cc-caption-text">Real-time fleet GPS integration status</div>
            </div>
          </div>
          <EmptyState
            title="Vehicle Tracking Unavailable"
            description="No municipal fleet GPS backend or vehicle registry is configured in this deployment. Fictional vehicle markers are disabled to maintain operational ground truth."
          />
        </div>
      </div>
    </div>
  );
};

export default LiveMapCenter;
