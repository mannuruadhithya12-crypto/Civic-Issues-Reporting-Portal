import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import api from '../../services/api';
import {
    PageHeader,
    FilterBar,
    StatusBadge,
    PriorityBadge,
    MapLegend,
    EmptyState,
    ErrorState,
    LoadingSkeleton
} from '../../components/ui';
import { MapIcon, RefreshIcon, NavigationIcon, MapPinIcon } from '../../components/ui/Icons';

const BENGALURU_CENTER = [12.9716, 77.5946];

const getValidLatLng = (task) => {
    const coords = task?.location?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return [lat, lng];
};

const WorkerMap = () => {
    const navigate = useNavigate();
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [statusFilter, setStatusFilter] = useState('active');
    const [priorityFilter, setPriorityFilter] = useState('all');
    const [selectedTask, setSelectedTask] = useState(null);

    const mapRef = useRef(null);
    const mapInstanceRef = useRef(null);

    const fetchTasks = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await api.get('/worker/assigned');
            const list = Array.isArray(res?.data) ? res.data : [];
            setTasks(list);
        } catch (err) {
            setError(err?.response?.data?.message || 'Unable to load task coordinates.');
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

    const filteredTasks = useMemo(() => {
        return tasks.filter((t) => {
            if (statusFilter === 'active' && (t.status === 'resolved' || t.status === 'closed')) return false;
            if (statusFilter !== 'all' && statusFilter !== 'active' && t.status !== statusFilter) return false;
            if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
            return true;
        });
    }, [tasks, statusFilter, priorityFilter]);

    const fitBoundsToTasks = useCallback(() => {
        const map = mapInstanceRef.current;
        if (!map) return;
        const points = filteredTasks.map(getValidLatLng).filter(Boolean);
        if (points.length === 1) {
            map.setView(points[0], 14);
        } else if (points.length > 1) {
            map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15 });
        } else {
            map.setView(BENGALURU_CENTER, 12);
        }
    }, [filteredTasks]);

    useEffect(() => {
        if (!mapRef.current || loading || error) return;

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

        filteredTasks.forEach((task) => {
            const latLng = getValidLatLng(task);
            if (!latLng) return;

            const isCompleted = task.status === 'resolved' || task.status === 'closed';
            const isUrgent = task.priority === 'urgent' || task.priority === 'high';
            const color = isCompleted ? '#059669' : isUrgent ? '#DC2626' : task.status === 'in_progress' ? '#D97706' : '#2563EB';

            const marker = L.circleMarker(latLng, {
                radius: isUrgent ? 9 : 7,
                color: '#FFFFFF',
                weight: 2,
                fillColor: color,
                fillOpacity: 0.92
            }).addTo(map);

            marker.on('click', () => setSelectedTask(task));
            marker.bindTooltip(task.title || 'Assigned Task', { direction: 'top' });
        });

        fitBoundsToTasks();
        const timer = setTimeout(() => map.invalidateSize(), 150);
        return () => clearTimeout(timer);
    }, [filteredTasks, loading, error, fitBoundsToTasks]);

    useEffect(() => () => {
        if (mapInstanceRef.current) {
            mapInstanceRef.current.remove();
            mapInstanceRef.current = null;
        }
    }, []);

    return (
        <div className="cc-page">
            <PageHeader
                title="Field Task Map"
                subtitle="Geographic distribution of your assigned civic tasks"
                icon={<MapIcon size={20} />}
                actions={
                    <>
                        <button type="button" className="cc-btn cc-btn-secondary" onClick={fitBoundsToTasks}>
                            Fit All Tasks
                        </button>
                        <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchTasks}>
                            <RefreshIcon size={15} /> Refresh
                        </button>
                    </>
                }
            />

            <FilterBar
                hasActiveFilters={statusFilter !== 'active' || priorityFilter !== 'all'}
                onClear={() => { setStatusFilter('active'); setPriorityFilter('all'); }}
            >
                <select className="cc-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status filter">
                    <option value="active">Active Tasks</option>
                    <option value="all">All Tasks</option>
                    <option value="assigned">Assigned</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Completed</option>
                </select>
                <select className="cc-select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} aria-label="Priority filter">
                    <option value="all">All Priorities</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                </select>
            </FilterBar>

            {loading ? (
                <LoadingSkeleton rows={3} height={120} />
            ) : error ? (
                <ErrorState title="Map unavailable" message={error} onRetry={fetchTasks} />
            ) : (
                <div className="cc-grid-main">
                    <section className="cc-card">
                        <div
                            ref={mapRef}
                            style={{ height: 500, width: '100%', borderRadius: 10, border: '1px solid var(--cc-border)', overflow: 'hidden' }}
                            aria-label="Worker assigned tasks map"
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

                    <aside className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <h2 className="cc-card-title">
                            {selectedTask ? 'Selected Task' : `Task Pins (${filteredTasks.filter(getValidLatLng).length})`}
                        </h2>

                        {selectedTask ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    <StatusBadge status={selectedTask.status} />
                                    <PriorityBadge priority={selectedTask.priority} />
                                </div>
                                <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--cc-text-heading)' }}>
                                    {selectedTask.title}
                                </div>
                                <div style={{ fontSize: 13, color: 'var(--cc-text-secondary)' }}>
                                    <MapPinIcon size={13} /> {selectedTask.location?.address || 'Pinned location'}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--cc-text-muted)' }}>
                                    Category: {selectedTask.category || 'General'} · Department: {selectedTask.department || 'Operations'}
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                                    <button
                                        type="button"
                                        className="cc-btn cc-btn-primary cc-btn-sm"
                                        onClick={() => navigate(`/worker/tasks/${selectedTask._id}`)}
                                    >
                                        Open Task Execution
                                    </button>
                                    {getValidLatLng(selectedTask) && (
                                        <a
                                            href={`https://www.google.com/maps/dir/?api=1&destination=${getValidLatLng(selectedTask)[0]},${getValidLatLng(selectedTask)[1]}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="cc-btn cc-btn-secondary cc-btn-sm"
                                        >
                                            <NavigationIcon size={14} /> Navigate
                                        </a>
                                    )}
                                </div>
                            </div>
                        ) : filteredTasks.length === 0 ? (
                            <EmptyState title="No mapped tasks" description="Adjust filters to see task markers on the map." />
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
                                {filteredTasks.slice(0, 12).map((t) => (
                                    <button
                                        key={t._id}
                                        type="button"
                                        onClick={() => {
                                            setSelectedTask(t);
                                            const ll = getValidLatLng(t);
                                            if (ll && mapInstanceRef.current) mapInstanceRef.current.setView(ll, 15);
                                        }}
                                        style={{
                                            textAlign: 'left',
                                            padding: 10,
                                            border: '1px solid var(--cc-border)',
                                            borderRadius: 8,
                                            background: 'var(--cc-bg-subtle)',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--cc-text-heading)' }}>{t.title}</div>
                                        <div style={{ fontSize: 11, color: 'var(--cc-text-secondary)', marginTop: 2 }}>
                                            {t.category || 'General'} · {t.location?.address || 'Pinned'}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </aside>
                </div>
            )}
        </div>
    );
};

export default WorkerMap;
