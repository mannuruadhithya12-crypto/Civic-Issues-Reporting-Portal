import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, Circle, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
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
import { Doughnut, Line } from 'react-chartjs-2';
import api from '../../services/api';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  PriorityBadge,
  DataTable,
  ChartCard,
  DetailDrawer,
  MapLegend,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  AIResponseCard,
  DateRangePicker,
  Toast
} from '../ui';
import {
  BrainIcon,
  ClipboardIcon,
  AlertTriangleIcon,
  MapIcon,
  ClockIcon,
  RefreshIcon,
  DownloadIcon,
  LayersIcon,
  CpuIcon,
  SlidersIcon
} from '../ui/Icons';

ChartJS.register(ArcElement, CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend);

const BENGALURU_CENTER = [12.9716, 77.5946];

const MapBoundsFit = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    const valid = (points || []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && (p[0] !== 0 || p[1] !== 0));
    if (valid.length > 0) {
      map.fitBounds(valid, { padding: [36, 36], maxZoom: 14 });
    } else {
      map.setView(BENGALURU_CENTER, 12);
    }
  }, [points, map]);
  return null;
};

const TABS = [
  { id: 'overview', label: 'Overview', icon: <BrainIcon size={15} /> },
  { id: 'geographic', label: 'Geographic Intelligence', icon: <MapIcon size={15} /> },
  { id: 'duplicates', label: 'Duplicate Intelligence', icon: <LayersIcon size={15} /> },
  { id: 'decision', label: 'Decision Support', icon: <SlidersIcon size={15} /> },
  { id: 'predictive', label: 'Predictive Intelligence', icon: <CpuIcon size={15} /> },
  { id: 'explanations', label: 'AI Explanations', icon: <AlertTriangleIcon size={15} /> }
];

const IntelligenceCenter = () => {
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('overview');
  const [range, setRange] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  // Core Intelligence States
  const [dashboardData, setDashboardData] = useState(null);
  const [departmentsData, setDepartmentsData] = useState([]);
  const [hotspotsData, setHotspotsData] = useState([]);
  const [selectedHotspot, setSelectedHotspot] = useState(null);
  const [hotspotExplanation, setHotspotExplanation] = useState(null);
  const [explainingHotspot, setExplainingHotspot] = useState(false);

  const [duplicatesData, setDuplicatesData] = useState({ recurringPatterns: [], titleDuplicates: [] });
  const [semanticChecks, setSemanticChecks] = useState({});
  const [checkingSemanticId, setCheckingSemanticId] = useState(null);

  const [decisionData, setDecisionData] = useState({ recommendations: [], workloads: [], slaStatus: [] });
  const [priorities, setPriorities] = useState([]);
  const [simForm, setSimForm] = useState({ extraWorkers: 3, department: 'Roads' });
  const [simResult, setSimResult] = useState(null);
  const [simulating, setSimulating] = useState(false);

  const [predStatus, setPredStatus] = useState(null);
  const [predAreas, setPredAreas] = useState([]);
  const [retraining, setRetraining] = useState(false);
  const [predExplanation, setPredExplanation] = useState(null);
  const [explainingPredId, setExplainingPredId] = useState(null);

  const [geminiDiagnostics, setGeminiDiagnostics] = useState(null);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAllIntelligence = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
      const start = new Date();
      start.setDate(start.getDate() - days);

      const [
        dashRes,
        deptRes,
        hotspotRes,
        dupRes,
        decRes,
        prioRes,
        modelRes,
        predGeoRes,
        diagRes
      ] = await Promise.all([
        api.get('/admin/intelligence/dashboard', { params: { range } }),
        api.get(`/analytics/departments?startDate=${start.toISOString()}`).catch(() => ({ data: [] })),
        api.get('/admin/intelligence/hotspots').catch(() => ({ data: { hotspots: [] } })),
        api.get('/admin/intelligence/duplicates').catch(() => ({ data: {} })),
        api.get('/admin/intelligence/decision-support').catch(() => ({ data: {} })),
        api.get('/decision-support/priorities').catch(() => ({ data: { rankings: [] } })),
        api.get('/predictions/model-status').catch(() => ({ data: null })),
        api.get('/predictions/geographic').catch(() => ({ data: { predictions: [] } })),
        api.get('/admin/gemini/diagnostics').catch(() => ({ data: null }))
      ]);

      setDashboardData(dashRes.data?.data || dashRes.data || null);
      setDepartmentsData(Array.isArray(deptRes.data) ? deptRes.data : []);
      setHotspotsData(hotspotRes.data?.hotspots || []);
      setDuplicatesData({
        recurringPatterns: dupRes.data?.recurringPatterns || [],
        titleDuplicates: dupRes.data?.titleDuplicates || []
      });
      setDecisionData({
        recommendations: decRes.data?.recommendations || [],
        workloads: decRes.data?.workloads || [],
        slaStatus: decRes.data?.slaStatus || []
      });
      setPriorities(prioRes.data?.rankings || prioRes.data?.priorities || []);
      setPredStatus(modelRes.data || null);
      const rawGeo = predGeoRes.data;
      setPredAreas(Array.isArray(rawGeo) ? rawGeo : (rawGeo?.predictions || []));
      setGeminiDiagnostics(diagRes.data || null);
    } catch (err) {
      console.error('Intelligence Center fetch error:', err);
      setError(err.response?.data?.message || 'Unable to load Intelligence Center data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [range]);

  useEffect(() => {
    fetchAllIntelligence(false);
  }, [fetchAllIntelligence]);

  const handleExport = async () => {
    try {
      const res = await api.get('/admin/intelligence/export', { params: { range }, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `CivicConnect_Intelligence_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showToast('success', 'Intelligence report exported.');
    } catch {
      showToast('error', 'Failed to export intelligence CSV.');
    }
  };

  const handleExplainHotspot = async (hotspot, forceRefresh = false) => {
    if (!hotspot?.id) return;
    setSelectedHotspot(hotspot);
    setExplainingHotspot(true);
    setHotspotExplanation(null);
    try {
      const res = await api.post(`/admin/intelligence/hotspots/${encodeURIComponent(hotspot.id)}/explain`, { forceRefresh });
      setHotspotExplanation(res.data);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to generate hotspot explanation.');
    } finally {
      setExplainingHotspot(false);
    }
  };

  const handleSemanticCheck = async (issueItem) => {
    if (!issueItem?.id) return;
    setCheckingSemanticId(issueItem.id);
    try {
      const res = await api.post('/issues/check-duplicates', {
        title: issueItem.title,
        description: issueItem.title,
        department: issueItem.department || 'Roads'
      });
      setSemanticChecks((prev) => ({ ...prev, [issueItem.id]: res.data }));
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Semantic check failed.');
    } finally {
      setCheckingSemanticId(null);
    }
  };

  const handleSimulateDecision = async (e) => {
    e.preventDefault();
    setSimulating(true);
    try {
      const res = await api.post('/decision-support/simulate', {
        additionalWorkers: Number(simForm.extraWorkers) || 0,
        department: simForm.department
      });
      setSimResult(res.data);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Simulation failed.');
    } finally {
      setSimulating(false);
    }
  };

  const handleRetrainModel = async () => {
    setRetraining(true);
    try {
      const res = await api.post('/predictions/train');
      showToast('success', res.data?.message || 'Model training completed.');
      fetchAllIntelligence(true);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Retraining blocked by data sufficiency rules.');
    } finally {
      setRetraining(false);
    }
  };

  const handleExplainPrediction = async (pred, forceRefresh = false) => {
    const id = pred.id || `pred-${Number(pred.gridLat ?? pred.lat ?? 12.972).toFixed(3)}_${Number(pred.gridLon ?? pred.lng ?? 77.595).toFixed(3)}-${encodeURIComponent(pred.category || 'Potholes')}`;
    setExplainingPredId(id);
    try {
      const res = await api.post(`/admin/intelligence/predictions/${encodeURIComponent(id)}/explain`, {
        gridLat: pred.gridLat ?? pred.lat,
        gridLon: pred.gridLon ?? pred.lng,
        category: pred.category || 'Potholes',
        forceRefresh
      });
      setPredExplanation(res.data);
      setActiveTab('explanations');
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Unable to generate prediction explanation.');
    } finally {
      setExplainingPredId(null);
    }
  };

  const summary = dashboardData?.summary || {
    issuesAnalyzed: 0,
    highPriorityIssues: 0,
    detectedHotspots: 0,
    slaRiskIssues: 0
  };

  const trendPoints = useMemo(() => {
    if (Array.isArray(dashboardData?.trends)) return dashboardData.trends;
    if (Array.isArray(dashboardData?.trends?.points)) return dashboardData.trends.points;
    return [];
  }, [dashboardData]);

  const categories = dashboardData?.categories || [];
  const geoMarkers = useMemo(() => dashboardData?.geographic?.markers || [], [dashboardData]);

  const mapFitPoints = useMemo(() => {
    const pts = geoMarkers
      .filter((m) => Number.isFinite(m.latitude) && Number.isFinite(m.longitude))
      .map((m) => [m.latitude, m.longitude]);
    hotspotsData.forEach((h) => {
      const lat = h.center?.latitude ?? h.latitude;
      const lng = h.center?.longitude ?? h.longitude;
      if (Number.isFinite(lat) && Number.isFinite(lng)) pts.push([lat, lng]);
    });
    return pts;
  }, [geoMarkers, hotspotsData]);

  if (loading && !dashboardData) {
    return (
      <div>
        <PageHeader title="Intelligence Center" subtitle="Analytical intelligence across DBSCAN hotspots, duplicate matching, SLA risk, and ML models." icon={<BrainIcon size={20} />} aiAccent />
        <LoadingSkeleton rows={4} height={96} />
      </div>
    );
  }

  if (error && !dashboardData) {
    return (
      <div>
        <PageHeader title="Intelligence Center" subtitle="Analytical intelligence across DBSCAN hotspots, duplicate matching, SLA risk, and ML models." icon={<BrainIcon size={20} />} aiAccent />
        <ErrorState message={error} onRetry={() => fetchAllIntelligence(false)} />
      </div>
    );
  }

  const trendChartData = {
    labels: trendPoints.map((p) => p.date),
    datasets: [
      { label: 'Reported', data: trendPoints.map((p) => p.reported || 0), borderColor: '#2563EB', tension: 0.3 },
      { label: 'Resolved', data: trendPoints.map((p) => p.resolved || 0), borderColor: '#059669', tension: 0.3 }
    ]
  };

  const categoryPalette = ['#2563EB', '#0D9488', '#7C3AED', '#D97706', '#059669', '#DC2626', '#0284C7', '#EC4899', '#6366F1'];
  const categoryChartData = {
    labels: categories.map((c) => c.category),
    datasets: [
      {
        data: categories.map((c) => c.count),
        backgroundColor: categories.map((c, idx) => (c.color && c.color !== '#64748b' && c.color !== '#64748B' ? c.color : categoryPalette[idx % categoryPalette.length])),
        borderWidth: 2,
        borderColor: '#FFFFFF'
      }
    ]
  };

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Intelligence Center"
        subtitle="Verified municipal analytics, spatial clustering, duplicate triage, decision support, and ML governance."
        icon={<BrainIcon size={20} />}
        aiAccent
        meta={dashboardData?.freshness ? `Refreshed: ${new Date(dashboardData.freshness).toLocaleTimeString()}` : null}
        actions={
          <>
            <DateRangePicker value={range} onChange={setRange} />
            <button type="button" className="cc-btn cc-btn-secondary" onClick={() => fetchAllIntelligence(true)} disabled={refreshing}>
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

      {/* Structured 6-Tab Navigation */}
      <div className="cc-tabs" role="tablist" aria-label="Intelligence domains">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`cc-tab ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-kpi-grid" style={{ marginBottom: 0 }}>
            <MetricCard label="Issues Analyzed" value={summary.issuesAnalyzed ?? 0} icon={<ClipboardIcon size={18} />} tone="primary" />
            <MetricCard label="High Priority Issues" value={summary.highPriorityIssues ?? 0} icon={<AlertTriangleIcon size={18} />} tone="danger" />
            <MetricCard label="Detected Hotspots" value={hotspotsData.length || summary.detectedHotspots || 0} icon={<MapIcon size={18} />} tone="ai" onClick={() => setActiveTab('geographic')} />
            <MetricCard label="SLA At Risk / Breached" value={summary.slaRiskIssues ?? 0} icon={<ClockIcon size={18} />} tone="warning" onClick={() => setActiveTab('decision')} />
          </div>

          <div className="cc-responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 20 }}>
            <ChartCard title="Reported vs Resolved Trends" subtitle="Genuine daily time-series from MongoDB">
              {trendPoints.length === 0 ? (
                <EmptyState title="No trend points" description="No reported or resolved issues found in this window." />
              ) : (
                <div style={{ height: 240 }}>
                  <Line data={trendChartData} options={{ maintainAspectRatio: false, responsive: true, scales: { y: { beginAtZero: true } } }} />
                </div>
              )}
            </ChartCard>

            <ChartCard title="Category Distribution" subtitle="Departmental share across analyzed tickets">
              {categories.length === 0 ? (
                <EmptyState title="No category breakdown" description="No categorized issues available." />
              ) : (
                <div style={{ height: 240, display: 'flex', justifyContent: 'center' }}>
                  <Doughnut data={categoryChartData} options={{ maintainAspectRatio: false, plugins: { legend: { position: 'right' } } }} />
                </div>
              )}
            </ChartCard>
          </div>

          <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
              <h3 className="cc-card-title">Department Summary</h3>
            </div>
            <DataTable
              keyField="department"
              columns={[
                { key: 'department', header: 'Department' },
                { key: 'totalIssues', header: 'Total Issues' },
                { key: 'activeIssues', header: 'Active' },
                { key: 'resolvedIssues', header: 'Resolved' },
                { key: 'overdueIssues', header: 'Overdue' },
                {
                  key: 'slaComplianceRate',
                  header: 'SLA Compliance',
                  render: (r) => (r.slaComplianceRate !== null && r.slaComplianceRate !== undefined ? `${r.slaComplianceRate}%` : 'Unavailable')
                }
              ]}
              rows={departmentsData}
            />
          </div>
        </div>
      )}

      {/* TAB 2: GEOGRAPHIC INTELLIGENCE */}
      {activeTab === 'geographic' && (
        <div className="cc-responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: 20 }}>
          <div className="cc-card" style={{ padding: 16 }}>
            <h3 className="cc-card-title" style={{ marginBottom: 10 }}>DBSCAN Spatial Hotspots & Issue Map</h3>
            <div style={{ height: 420, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--ui-border)' }}>
              <MapContainer center={BENGALURU_CENTER} zoom={12} style={{ height: '100%', width: '100%' }}>
                <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <MapBoundsFit points={mapFitPoints} />
                {hotspotsData.map((h, idx) => {
                  const lat = h.center?.latitude ?? h.latitude;
                  const lng = h.center?.longitude ?? h.longitude;
                  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
                  return (
                    <Circle
                      key={h.id || idx}
                      center={[lat, lng]}
                      radius={h.radiusMeters || 350}
                      pathOptions={{ color: '#7C3AED', fillColor: '#7C3AED', fillOpacity: 0.18, weight: 2 }}
                    >
                      <Popup>
                        <div style={{ fontSize: 12 }}>
                          <div style={{ fontWeight: 700 }}>{h.dominantDepartment || 'Hotspot'} Cluster</div>
                          <div>Issues: {h.issueCount} • Active: {h.activeCount ?? h.issueCount}</div>
                          <div>Severity: {h.severityLevel}</div>
                        </div>
                      </Popup>
                    </Circle>
                  );
                })}
                {geoMarkers.map((m) => (
                  <CircleMarker
                    key={m.issueId}
                    center={[m.latitude, m.longitude]}
                    radius={5}
                    pathOptions={{ color: '#2563EB', fillColor: '#2563EB', fillOpacity: 0.75, weight: 1 }}
                  >
                    <Popup>
                      <div style={{ fontSize: 12 }}>
                        <div style={{ fontWeight: 700 }}>{m.title}</div>
                        <div>{m.category} • {m.status}</div>
                      </div>
                    </Popup>
                  </CircleMarker>
                ))}
              </MapContainer>
            </div>
            <MapLegend items={[{ label: 'DBSCAN Cluster Boundary', color: '#7C3AED' }, { label: 'Geocoded Issue', color: '#2563EB' }]} />
          </div>

          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Detected Clusters ({hotspotsData.length})</h3>
            {hotspotsData.length === 0 ? (
              <EmptyState title="No spatial hotspots detected" description="No clusters meet the DBSCAN density threshold." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 440, overflowY: 'auto' }}>
                {hotspotsData.map((h) => (
                  <div key={h.id} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--ui-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong>{h.dominantDepartment || 'Cluster'} ({h.issueCount} issues)</strong>
                      <PriorityBadge priority={String(h.severityLevel || 'medium').toLowerCase()} />
                    </div>
                    <div className="cc-caption-text" style={{ marginBottom: 8 }}>
                      Radius: {h.radiusMeters || 350}m • Category: {h.dominantCategory || h.dominantDepartment || 'Mixed'} • Active: {h.activeCount ?? h.issueCount}
                    </div>
                    <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => handleExplainHotspot(h)}>
                      Inspect & Explain Cluster
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DUPLICATE INTELLIGENCE */}
      {activeTab === 'duplicates' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-card" style={{ borderLeft: '4px solid var(--ui-warning)' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Advisory Duplicate Review Policy</div>
            <div className="cc-support-text">
              Duplicate detection is strictly advisory. Administrators must inspect matching records before merging or rejecting complaints.
            </div>
          </div>

          <div className="cc-responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 20 }}>
            <div className="cc-card">
              <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Potential Duplicate Title Groups ({duplicatesData.titleDuplicates.length})</h3>
              {duplicatesData.titleDuplicates.length === 0 ? (
                <EmptyState title="No exact duplicate clusters" description="No repeating identical titles detected." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {duplicatesData.titleDuplicates.map((grp, idx) => {
                    const firstIssue = grp.issues?.[0];
                    const semantic = firstIssue ? semanticChecks[firstIssue.id] : null;
                    return (
                      <div key={idx} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--ui-border)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                          <strong style={{ fontSize: 13 }}>{firstIssue?.title || grp._id}</strong>
                          <span className="cc-badge warning">{grp.count} records</span>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                          {(grp.issues || []).map((iss) => (
                            <button
                              key={iss.id}
                              type="button"
                              className="cc-btn cc-btn-secondary cc-btn-sm"
                              onClick={() => navigate(`/admin/civic?highlight=${iss.id}`)}
                            >
                              #{String(iss.id).slice(-5).toUpperCase()} ({iss.status})
                            </button>
                          ))}
                        </div>
                        {firstIssue && (
                          <button
                            type="button"
                            className="cc-btn cc-btn-ai cc-btn-sm"
                            disabled={checkingSemanticId === firstIssue.id}
                            onClick={() => handleSemanticCheck(firstIssue)}
                          >
                            {checkingSemanticId === firstIssue.id ? 'Checking Semantic Match...' : 'Run Semantic Relationship Check'}
                          </button>
                        )}
                        {semantic && (
                          <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: 'var(--ui-ai-bg)', fontSize: 12 }}>
                            <strong>Semantic Analysis:</strong> {semantic.semanticExplanation?.relationship || semantic.message || `${(semantic.duplicates || []).length} candidate match(es) evaluated.`}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="cc-card">
              <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Recurring Patterns ({duplicatesData.recurringPatterns.length})</h3>
              {duplicatesData.recurringPatterns.length === 0 ? (
                <EmptyState title="No recurring patterns detected" description="No chronic spatial/category patterns found." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {duplicatesData.recurringPatterns.map((rp, idx) => (
                    <div key={idx} style={{ padding: 12, borderRadius: 8, border: '1px solid var(--ui-border)' }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{rp.department || rp.category || 'Recurring Zone'}</div>
                      <div className="cc-caption-text">
                        Occurrences: {rp.count || rp.issueCount || 0} • Location: {rp.locationName || rp.area || 'Spatial grid cell'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: DECISION SUPPORT */}
      {activeTab === 'decision' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 20 }}>
            <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
                <h3 className="cc-card-title">Priority Rankings & Score Breakdown</h3>
              </div>
              <DataTable
                keyField="issueId"
                columns={[
                  { key: 'title', header: 'Issue', render: (r) => <span style={{ fontWeight: 600 }}>{r.title}</span> },
                  { key: 'department', header: 'Department' },
                  { key: 'priorityScore', header: 'Score', render: (r) => <strong>{r.priorityScore ?? 'N/A'}</strong> },
                  { key: 'priorityLevel', header: 'Level', render: (r) => <PriorityBadge priority={r.priorityLevel || 'normal'} /> },
                  { key: 'slaStatus', header: 'SLA', render: (r) => <StatusBadge status={r.slaStatus || 'unknown'} /> }
                ]}
                rows={priorities.slice(0, 10)}
                onRowClick={(r) => r.issueId && navigate(`/admin/civic?highlight=${r.issueId}`)}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="cc-card">
                <h3 className="cc-card-title" style={{ marginBottom: 10 }}>What-If Staffing Simulator</h3>
                <form onSubmit={handleSimulateDecision} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label className="cc-caption-text">Department</label>
                    <select className="cc-select" value={simForm.department} onChange={(e) => setSimForm({ ...simForm, department: e.target.value })}>
                      <option value="Roads">Roads</option>
                      <option value="Sanitation">Sanitation</option>
                      <option value="Water">Water</option>
                      <option value="Electrical">Electrical</option>
                    </select>
                  </div>
                  <div>
                    <label className="cc-caption-text">Additional Workers Simulated</label>
                    <input type="number" min={0} max={50} className="cc-input" value={simForm.extraWorkers} onChange={(e) => setSimForm({ ...simForm, extraWorkers: e.target.value })} />
                  </div>
                  <button type="submit" className="cc-btn cc-btn-primary" disabled={simulating}>
                    {simulating ? 'Simulating...' : 'Run Deterministic Simulation'}
                  </button>
                </form>
                {simResult && (
                  <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: 'var(--ui-bg)', border: '1px solid var(--ui-border)', fontSize: 13 }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>Simulation Estimate</div>
                    <div>{simResult.summary || `Estimated backlog reduction with +${simForm.extraWorkers} worker(s) calculated.`}</div>
                  </div>
                )}
              </div>

              <div className="cc-card">
                <h3 className="cc-card-title" style={{ marginBottom: 10 }}>Rule-Based Recommendations</h3>
                {decisionData.recommendations.length === 0 ? (
                  <p className="cc-support-text">No deterministic alerts triggered.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {decisionData.recommendations.slice(0, 5).map((rec, idx) => (
                      <li key={idx}>{typeof rec === 'string' ? rec : (rec.message || rec.action || JSON.stringify(rec))}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PREDICTIVE INTELLIGENCE */}
      {activeTab === 'predictive' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-card">
            <div className="cc-card-header">
              <div>
                <h3 className="cc-card-title">Random Forest Predictive Model Status</h3>
                <div className="cc-support-text">Binary classifier predicting elevated activity (&ge; 2 issues in 250m grid over 7 days)</div>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <StatusBadge status={predStatus?.status || 'NOT_TRAINED'} />
                <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" onClick={handleRetrainModel} disabled={retraining}>
                  {retraining ? 'Training...' : 'Retrain Model'}
                </button>
              </div>
            </div>

            <div className="cc-kpi-grid" style={{ marginBottom: 0 }}>
              <MetricCard label="Model Version" value={predStatus?.modelVersion || 'Unavailable'} />
              <MetricCard label="Last Trained" value={predStatus?.trainedAt ? new Date(predStatus.trainedAt).toLocaleDateString() : 'Not trained'} />
              <MetricCard label="Training Samples" value={predStatus?.sampleCount ?? predStatus?.trainingSamples ?? predStatus?.metrics?.totalSamples ?? 0} />
              <MetricCard
                label="Accuracy"
                value={typeof predStatus?.metrics?.accuracy === 'number' ? `${Math.round(predStatus.metrics.accuracy * 100)}%` : 'Unavailable'}
              />
            </div>
          </div>

          {(!predStatus || predStatus.status === 'NOT_TRAINED' || predStatus.status === 'INSUFFICIENT_DATA' || predAreas.length === 0) ? (
            <EmptyState
              title="Predictions Unavailable"
              description={predStatus?.message || 'Insufficient verified historical samples to display reliable geographic risk predictions.'}
            />
          ) : (
            <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
                <h3 className="cc-card-title">Geographic Risk Predictions ({predAreas.length})</h3>
              </div>
              <DataTable
                columns={[
                  { key: 'category', header: 'Category' },
                  { key: 'coords', header: 'Grid Coordinates', render: (r) => `${r.gridLat ?? r.lat ?? r.location?.[0] ?? 'N/A'}, ${r.gridLon ?? r.lng ?? r.location?.[1] ?? 'N/A'}` },
                  { key: 'riskScore', header: 'Risk Score', render: (r) => (r.riskScore != null ? `${r.riskScore}%` : 'Unavailable') },
                  { key: 'riskLevel', header: 'Risk Level', render: (r) => <PriorityBadge priority={String(r.riskLevel || 'normal').toLowerCase()} /> },
                  {
                    key: 'explain',
                    header: 'AI Explain',
                    align: 'right',
                    render: (r) => (
                      <button
                        type="button"
                        className="cc-btn cc-btn-ai cc-btn-sm"
                        disabled={Boolean(explainingPredId)}
                        onClick={() => handleExplainPrediction(r)}
                      >
                        Explain Risk
                      </button>
                    )
                  }
                ]}
                rows={predAreas.slice(0, 12)}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 6: AI EXPLANATIONS */}
      {activeTab === 'explanations' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-card">
            <div className="cc-card-header">
              <div>
                <h3 className="cc-card-title">Gemini Operational Status</h3>
                <div className="cc-support-text">Verified backend diagnostics for municipal explainability modules</div>
              </div>
              <StatusBadge status={geminiDiagnostics?.available ? 'active' : 'unavailable'} />
            </div>
            <div className="cc-caption-text">
              Configured Model: <strong>{geminiDiagnostics?.model || 'Unavailable'}</strong> • Mode: {geminiDiagnostics?.available ? 'Connected' : 'Deterministic Fallback Active'}
            </div>
          </div>

          {predExplanation && (
            <AIResponseCard
              title="Prediction Risk Explanation"
              model={predExplanation.metadata?.model}
              generatedAt={predExplanation.metadata?.generatedAt}
              summary={predExplanation.explanation?.summary || predExplanation.summary}
              findings={predExplanation.explanation?.keyFactors || predExplanation.explanation?.suggestedInterventions || []}
              limitations={predExplanation.explanation?.limitations || ['Statistical model tendency only; not a guaranteed future occurrence.']}
            />
          )}

          {hotspotExplanation && (
            <AIResponseCard
              title="Hotspot Cluster Hypothesis"
              model={hotspotExplanation.modelVersion}
              generatedAt={hotspotExplanation.generatedAt}
              summary={hotspotExplanation.explanation?.summary}
              findings={hotspotExplanation.explanation?.possibleCauses || hotspotExplanation.explanation?.suggestedInterventions || []}
              limitations={['Causal explanations are labeled hypotheses requiring field inspection.']}
            />
          )}

          {!predExplanation && !hotspotExplanation && (
            <EmptyState
              title="No active AI explanation selected"
              description="Inspect any DBSCAN hotspot (Geographic Intelligence tab) or ML prediction (Predictive Intelligence tab) to generate a grounded Gemini explanation."
              action={
                <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => setActiveTab('geographic')}>
                  Browse Hotspots
                </button>
              }
            />
          )}
        </div>
      )}

      {/* Hotspot Detail Drawer */}
      <DetailDrawer
        isOpen={Boolean(selectedHotspot)}
        title={`${selectedHotspot?.dominantDepartment || 'Spatial'} Hotspot Cluster`}
        subtitle={selectedHotspot ? `${selectedHotspot.issueCount} issues within ${selectedHotspot.radiusMeters || 350}m` : ''}
        onClose={() => setSelectedHotspot(null)}
      >
        {selectedHotspot && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: 'var(--ui-bg)', padding: 14, borderRadius: 10, border: '1px solid var(--ui-border)' }}>
              <div>
                <div className="cc-caption-text">Issues in Cluster</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{selectedHotspot.issueCount}</div>
              </div>
              <div>
                <div className="cc-caption-text">Severity Level</div>
                <PriorityBadge priority={String(selectedHotspot.severityLevel || 'medium').toLowerCase()} />
              </div>
            </div>

            {explainingHotspot ? (
              <LoadingSkeleton rows={2} height={70} />
            ) : hotspotExplanation ? (
              <AIResponseCard
                title="Gemini Cluster Interpretation"
                model={hotspotExplanation.modelVersion}
                generatedAt={hotspotExplanation.generatedAt}
                summary={hotspotExplanation.explanation?.summary}
                findings={[
                  ...(hotspotExplanation.explanation?.possibleCauses || []).map((c) => `Hypothesis: ${c}`),
                  ...(hotspotExplanation.explanation?.suggestedInterventions || [])
                ]}
                limitations={['Hypotheses are advisory and require physical field verification.']}
              />
            ) : (
              <button type="button" className="cc-btn cc-btn-ai" onClick={() => handleExplainHotspot(selectedHotspot, true)}>
                Regenerate AI Explanation
              </button>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
};

export default IntelligenceCenter;
