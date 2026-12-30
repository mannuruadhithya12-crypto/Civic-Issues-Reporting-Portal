import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import api from '../../services/api';
import { useDataMode } from '../../context/DataModeContext';
import {
  PageHeader,
  SearchInput,
  FilterBar,
  StatusBadge,
  PriorityBadge,
  Pagination,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  MapLegend
} from '../../components/ui';
import {
  ClipboardIcon,
  MapIcon,
  MapPinIcon,
  NavigationIcon,
  RefreshIcon,
  ClockIcon,
  CheckCircleIcon
} from '../../components/ui/Icons';

const BENGALURU_CENTER = [12.9716, 77.5946];
const PAGE_SIZE = 8;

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

const formatTaskDateLabel = (task) => {
  if (task.status === 'resolved' || task.status === 'closed') {
    const dt = task.resolvedAt || task.updatedAt;
    return {
      label: dt ? `Completed ${new Date(dt).toLocaleDateString()}` : 'Completed',
      overdue: false
    };
  }
  const deadline = task.sla?.deadline;
  if (!deadline) return { label: 'No SLA deadline', overdue: false };
  const diffMs = new Date(deadline).getTime() - Date.now();
  if (task.sla?.isBreached || diffMs < 0) {
    return { label: `Overdue (${new Date(deadline).toLocaleDateString()})`, overdue: true };
  }
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffHours <= 24) return { label: 'Due Today', overdue: false };
  return { label: `Due ${new Date(deadline).toLocaleDateString()}`, overdue: false };
};

const PRIORITY_RANK = { urgent: 4, high: 3, medium: 2, low: 1 };

const MyTasks = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isDemoMode } = useDataMode();

  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [activeTab, setActiveTab] = useState(() => searchParams.get('status') || 'all');
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [priorityFilter, setPriorityFilter] = useState(() => searchParams.get('priority') || 'all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority');
  const [viewMode, setViewMode] = useState('list');
  const [currentPage, setCurrentPage] = useState(1);

  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);

  const fetchTasks = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/worker/assigned');
      setTasks(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      console.error('MyTasks fetch error:', err);
      setError(err?.response?.data?.message || 'Unable to retrieve your assigned tasks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
    const onModeChanged = () => fetchTasks();
    window.addEventListener('dataModeChanged', onModeChanged);
    return () => window.removeEventListener('dataModeChanged', onModeChanged);
  }, []);

  useEffect(() => {
    const paramSearch = searchParams.get('search');
    const paramStatus = searchParams.get('status');
    const paramPriority = searchParams.get('priority');
    if (paramSearch !== null) setSearch(paramSearch);
    if (paramStatus) setActiveTab(paramStatus);
    if (paramPriority) setPriorityFilter(paramPriority);
  }, [searchParams]);

  const categories = useMemo(() => {
    const set = new Set();
    tasks.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set).sort();
  }, [tasks]);

  const tabCounts = useMemo(() => ({
    all: tasks.length,
    assigned: tasks.filter((t) => t.status === 'assigned' || t.status === 'reported' || t.status === 'verified').length,
    in_progress: tasks.filter((t) => t.status === 'in_progress').length,
    resolved: tasks.filter((t) => t.status === 'resolved' || t.status === 'closed').length
  }), [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tasks.filter((t) => {
      if (activeTab === 'assigned' && t.status !== 'assigned' && t.status !== 'reported' && t.status !== 'verified') return false;
      if (activeTab === 'in_progress' && t.status !== 'in_progress') return false;
      if (activeTab === 'resolved' && t.status !== 'resolved' && t.status !== 'closed') return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'all' && (t.category || 'General') !== categoryFilter) return false;
      if (q) {
        const hay = [
          t.title,
          t._id,
          t.category,
          t.department,
          t.location?.address
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'priority') {
        return (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
      }
      if (sortBy === 'deadline') {
        const da = a.sla?.deadline ? new Date(a.sla.deadline).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.sla?.deadline ? new Date(b.sla.deadline).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }, [tasks, activeTab, search, priorityFilter, categoryFilter, sortBy]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, search, priorityFilter, categoryFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedTasks = filteredTasks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  // Map view setup
  useEffect(() => {
    if (viewMode !== 'map' || !mapRef.current) return;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(mapRef.current, { center: BENGALURU_CENTER, zoom: 12 });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(mapInstanceRef.current);
    }

    const map = mapInstanceRef.current;
    map.eachLayer((layer) => {
      if (!(layer instanceof L.TileLayer)) map.removeLayer(layer);
    });

    const points = [];
    filteredTasks.forEach((task) => {
      const latLng = getValidLatLng(task);
      if (!latLng) return;
      points.push(latLng);

      const isUrgent = task.priority === 'urgent' || task.priority === 'high';
      const color = (task.status === 'resolved' || task.status === 'closed')
        ? '#059669'
        : isUrgent ? '#DC2626' : task.status === 'in_progress' ? '#D97706' : '#2563EB';

      const marker = L.circleMarker(latLng, {
        radius: 8,
        color: '#FFFFFF',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.92
      }).addTo(map);

      const popup = document.createElement('div');
      const titleEl = document.createElement('strong');
      titleEl.textContent = task.title || 'Task';
      const subEl = document.createElement('div');
      subEl.style.cssText = 'font-size:12px;color:#64748B;margin:4px 0 8px;';
      subEl.textContent = task.location?.address || `${latLng[0].toFixed(4)}, ${latLng[1].toFixed(4)}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'View Task';
      btn.style.cssText = 'padding:4px 10px;border:none;border-radius:6px;background:#2563EB;color:#fff;font-size:12px;cursor:pointer;';
      btn.onclick = () => navigate(`/worker/tasks/${task._id}`);
      popup.appendChild(titleEl);
      popup.appendChild(subEl);
      popup.appendChild(btn);
      marker.bindPopup(popup);
    });

    if (points.length === 1) {
      map.setView(points[0], 14);
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 });
    } else {
      map.setView(BENGALURU_CENTER, 12);
    }

    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => clearTimeout(t);
  }, [viewMode, filteredTasks, navigate]);

  useEffect(() => {
    if (viewMode !== 'map' && mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
  }, [viewMode]);

  useEffect(() => () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }
  }, []);

  const hasActiveFilters = search !== '' || priorityFilter !== 'all' || categoryFilter !== 'all' || activeTab !== 'all';

  return (
    <div className="cc-page">
      <PageHeader
        title="My Assigned Tasks"
        subtitle={`${filteredTasks.length} matching tasks${isDemoMode ? ' · Demo Mode' : ''}`}
        icon={<ClipboardIcon size={20} />}
        actions={
          <>
            <div style={{ display: 'inline-flex', border: '1px solid var(--cc-border)', borderRadius: 8, overflow: 'hidden' }}>
              <button
                type="button"
                className={`cc-btn cc-btn-sm ${viewMode === 'list' ? 'cc-btn-primary' : 'cc-btn-ghost'}`}
                style={{ borderRadius: 0 }}
                onClick={() => setViewMode('list')}
              >
                List
              </button>
              <button
                type="button"
                className={`cc-btn cc-btn-sm ${viewMode === 'map' ? 'cc-btn-primary' : 'cc-btn-ghost'}`}
                style={{ borderRadius: 0 }}
                onClick={() => setViewMode('map')}
              >
                <MapIcon size={14} /> Map
              </button>
            </div>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchTasks}>
              <RefreshIcon size={15} /> Refresh
            </button>
          </>
        }
      />

      {/* Lifecycle Tabs */}
      <div className="cc-tabs" role="tablist" aria-label="Task lifecycle stages">
        {[
          { id: 'all', label: `All (${tabCounts.all})` },
          { id: 'assigned', label: `Assigned (${tabCounts.assigned})` },
          { id: 'in_progress', label: `In Progress (${tabCounts.in_progress})` },
          { id: 'resolved', label: `Completed (${tabCounts.resolved})` }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`cc-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <FilterBar
        hasActiveFilters={hasActiveFilters}
        onClear={() => {
          setActiveTab('all');
          setSearch('');
          setPriorityFilter('all');
          setCategoryFilter('all');
        }}
      >
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search title, ID, category, location..."
          ariaLabel="Search tasks"
        />
        <select
          className="cc-select"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter by priority"
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select
          className="cc-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>
        <select
          className="cc-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label="Sort tasks"
        >
          <option value="priority">Sort: Priority</option>
          <option value="deadline">Sort: SLA Deadline</option>
          <option value="newest">Sort: Newest</option>
        </select>
      </FilterBar>

      {loading ? (
        <LoadingSkeleton rows={4} height={92} />
      ) : error ? (
        <ErrorState title="Could not load tasks" message={error} onRetry={fetchTasks} />
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          title="No matching tasks"
          description={hasActiveFilters ? 'Try clearing one or more filters to view your assigned work.' : 'You have no tasks assigned to your queue right now.'}
        />
      ) : viewMode === 'map' ? (
        <section className="cc-card">
          <div
            ref={mapRef}
            style={{ height: 480, width: '100%', borderRadius: 10, border: '1px solid var(--cc-border)', overflow: 'hidden' }}
            aria-label="Filtered tasks map"
          />
          <div style={{ marginTop: 12 }}>
            <MapLegend
              items={[
                { label: 'Urgent / High', color: '#DC2626' },
                { label: 'In Progress', color: '#D97706' },
                { label: 'Assigned', color: '#2563EB' },
                { label: 'Completed', color: '#059669' }
              ]}
            />
          </div>
        </section>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {paginatedTasks.map((task) => {
              const thumb = resolveImageUrl(task.images?.[0] || task.resolutionProof?.[0]);
              const latLng = getValidLatLng(task);
              const dateMeta = formatTaskDateLabel(task);
              const isCompleted = task.status === 'resolved' || task.status === 'closed';

              return (
                <article
                  key={task._id}
                  className="cc-card"
                  style={{
                    padding: 16,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: '1 1 320px', minWidth: 0 }}>
                    <div
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: 10,
                        background: 'var(--cc-bg-subtle)',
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
                        <MapPinIcon size={22} />
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cc-text-muted)' }}>
                          #{String(task._id).slice(-6).toUpperCase()}
                        </span>
                        <StatusBadge status={task.status} />
                        <PriorityBadge priority={task.priority} />
                        <span style={{ fontSize: 11, fontWeight: 500, padding: '2px 8px', borderRadius: 999, background: '#EFF6FF', color: '#1D4ED8' }}>
                          {task.category || 'General'}
                        </span>
                        <span style={{ fontSize: 12, color: 'var(--cc-text-secondary)' }}>
                          {task.department || 'Municipal Operations'}
                        </span>
                      </div>
                      <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 600, color: 'var(--cc-text-heading)' }}>
                        {task.title}
                      </h3>
                      <div style={{ fontSize: 13, color: 'var(--cc-text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <MapPinIcon size={13} /> {task.location?.address || 'Coordinates recorded'}
                        </span>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          color: isCompleted ? 'var(--cc-success)' : dateMeta.overdue ? 'var(--cc-danger)' : 'inherit',
                          fontWeight: (isCompleted || dateMeta.overdue) ? 600 : 400
                        }}>
                          {isCompleted ? <CheckCircleIcon size={13} /> : <ClockIcon size={13} />}
                          {dateMeta.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    {latLng && !isCompleted && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${latLng[0]},${latLng[1]}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cc-btn cc-btn-secondary cc-btn-sm"
                      >
                        <NavigationIcon size={14} /> Navigate
                      </a>
                    )}
                    <button
                      type="button"
                      className="cc-btn cc-btn-primary cc-btn-sm"
                      onClick={() => navigate(`/worker/tasks/${task._id}`)}
                    >
                      {isCompleted ? 'View Record' : task.status === 'in_progress' ? 'Continue Task' : 'Open Task'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filteredTasks.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}
    </div>
  );
};

export default MyTasks;
