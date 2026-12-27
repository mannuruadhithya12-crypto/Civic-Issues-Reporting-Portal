const Issue = require('../models/Issue');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const hotspotService = require('../services/hotspotService');
const InterventionOutcome = require('../models/InterventionOutcome');

// Configured municipal service region fallback (Bengaluru)
const SERVICE_REGION_CENTER = { lat: 12.9716, lng: 77.5946, name: 'Bengaluru Municipal Service Region' };

const isValidLatLng = (lat, lng) => (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
);

// Convert GeoJSON [lng, lat] -> Leaflet { lat, lng }
const extractLatLng = (coordinatesObj) => {
    const coords = coordinatesObj?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!isValidLatLng(lat, lng)) return null;
    return { lat, lng };
};

const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
    if (!isValidLatLng(lat1, lon1) || !isValidLatLng(lat2, lon2)) return null;
    const R = 6371;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c * 10) / 10;
};

/**
 * GET /api/admin/live-map/summary
 * Aggregates verified Live Map metrics, validated GIS markers, hotspots, interventions, and activity events.
 */
exports.getLiveMapSummary = async (req, res) => {
    try {
        const {
            category = 'all',
            priority = 'all',
            status = 'all',
            department = 'all',
            timeRange = '30d',
            searchArea = ''
        } = req.query;

        const isDemoFilter = req.isDemo ? { isDemo: true } : { isDemo: { $ne: true } };
        const issueFilter = { ...isDemoFilter };

        if (category !== 'all') {
            issueFilter.department = new RegExp(`^${category}$`, 'i');
        }
        if (department !== 'all') {
            issueFilter.department = new RegExp(department, 'i');
        }
        if (priority !== 'all') {
            issueFilter.priority = priority.toLowerCase();
        }
        if (status !== 'all') {
            issueFilter.status = status.toLowerCase();
        }

        if (timeRange === '24h') {
            issueFilter.createdAt = { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) };
        } else if (timeRange === '7d') {
            issueFilter.createdAt = { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) };
        } else if (timeRange === '30d') {
            issueFilter.createdAt = { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) };
        }

        if (searchArea && searchArea.trim()) {
            const regex = new RegExp(searchArea.trim(), 'i');
            issueFilter.$or = [
                { title: regex },
                { description: regex },
                { locationName: regex },
                { location: regex }
            ];
        }

        const [
            totalIssues,
            highPriorityCount,
            resolvedCount,
            workers,
            slaIssues,
            mapIssues,
            auditLogs,
            recentIssues,
            activeInterventions,
            hotspotResult
        ] = await Promise.all([
            Issue.countDocuments(isDemoFilter),
            Issue.countDocuments({
                ...isDemoFilter,
                priority: { $in: ['urgent', 'high'] },
                status: { $nin: ['resolved', 'closed', 'rejected'] }
            }),
            Issue.countDocuments({ ...isDemoFilter, status: { $in: ['resolved', 'closed'] } }),
            User.find({ role: 'worker', ...isDemoFilter }).select('_id name email department dutyStatus location updatedAt createdAt').lean(),
            Issue.find({ ...isDemoFilter, status: { $nin: ['resolved', 'closed', 'rejected'] } }).select('sla').lean(),
            Issue.find(issueFilter)
                .select('_id title department priority status locationName location coordinates createdAt updatedAt assignedTo sla')
                .populate('assignedTo', 'name email department dutyStatus')
                .lean(),
            AuditLog.find(isDemoFilter).sort({ createdAt: -1 }).limit(10).lean(),
            Issue.find(isDemoFilter).sort({ createdAt: -1 }).limit(10).lean(),
            InterventionOutcome.find({ ...isDemoFilter, status: { $in: ['APPROVED', 'EXECUTED'] } })
                .populate('issueId', 'title locationName coordinates department')
                .limit(20)
                .lean(),
            hotspotService.findHotspots({}).catch(() => ({ hotspots: [] }))
        ]);

        const now = Date.now();
        let slaAtRiskCount = 0;
        let slaBreachedCount = 0;
        slaIssues.forEach((i) => {
            if (i.sla?.isBreached) {
                slaBreachedCount += 1;
            } else if (i.sla?.dueAt && new Date(i.sla.dueAt).getTime() < now + 6 * 3600000) {
                slaAtRiskCount += 1;
            }
        });

        const activeWorkersCount = workers.filter((w) => !w.dutyStatus || w.dutyStatus === 'on_duty').length;

        // Honest KPIs without fabricated sparklines or percentage growth
        const kpis = {
            totalIssues: { value: totalIssues },
            highPriority: { value: highPriorityCount },
            resolved: { value: resolvedCount },
            activeWorkers: { value: activeWorkersCount },
            slaAtRisk: { value: slaAtRiskCount + slaBreachedCount, breached: slaBreachedCount, atRisk: slaAtRiskCount }
        };

        const formattedMarkers = mapIssues.map((issue) => {
            const point = extractLatLng(issue.coordinates);
            if (!point) return null;

            const isSlaBreached = Boolean(issue.sla?.isBreached);
            const isSlaRisk = isSlaBreached || Boolean(issue.sla?.dueAt && new Date(issue.sla.dueAt).getTime() < now + 6 * 3600000);

            return {
                id: issue._id,
                title: issue.title,
                category: issue.department || 'Other',
                priority: issue.priority || 'normal',
                status: issue.status || 'reported',
                location: issue.locationName || issue.location || 'Location Unavailable',
                lat: point.lat,
                lng: point.lng,
                createdAt: issue.createdAt,
                updatedAt: issue.updatedAt || issue.createdAt,
                assignedToName: issue.assignedTo?.name || 'Unassigned',
                isAssigned: Boolean(issue.assignedTo),
                isSlaRisk,
                isSlaBreached
            };
        }).filter(Boolean);

        // Hotspots from real DBSCAN clustering
        const hotspots = (hotspotResult?.hotspots || []).map((h, idx) => {
            const lat = Number(h.center?.latitude ?? h.latitude);
            const lng = Number(h.center?.longitude ?? h.longitude);
            if (!isValidLatLng(lat, lng)) return null;
            return {
                id: h.id || `hotspot-${idx}`,
                name: h.dominantDepartment ? `${h.dominantDepartment} Cluster` : `Hotspot ${idx + 1}`,
                lat,
                lng,
                radiusMeters: h.radiusMeters || 350,
                issueCount: h.issueCount || 0,
                severityLevel: h.severityLevel || 'MEDIUM'
            };
        }).filter(Boolean);

        // Active interventions mapped only if their underlying issue has valid coordinates
        const interventionMarkers = activeInterventions.map((item) => {
            const point = extractLatLng(item.issueId?.coordinates);
            if (!point) return null;
            return {
                id: item._id,
                issueId: item.issueId?._id,
                title: item.interventionType || 'Intervention',
                department: item.department || item.category || 'Operations',
                status: item.status,
                lat: point.lat,
                lng: point.lng,
                location: item.targetArea || item.issueId?.locationName || 'Location Unavailable',
                createdAt: item.executedAt || item.approvedAt || item.createdAt
            };
        }).filter(Boolean);

        // Active workers list (only real DB location if recorded; never fake GPS coordinates)
        const formattedWorkers = workers.map((w) => ({
            id: w._id,
            name: w.name,
            role: w.department ? `${w.department} Specialist` : 'Field Worker',
            status: w.dutyStatus === 'on_break' ? 'On Break' : (w.dutyStatus === 'off_duty' || w.dutyStatus === 'unavailable' ? 'Off Duty' : (w.dutyStatus === 'busy' ? 'Busy' : 'On Duty')),
            rawStatus: w.dutyStatus || 'on_duty',
            location: w.location || 'Location Unavailable',
            locationAvailable: Boolean(w.location),
            lastUpdate: w.updatedAt || w.createdAt
        }));

        const refLat = formattedMarkers.length > 0 ? formattedMarkers[0].lat : SERVICE_REGION_CENTER.lat;
        const refLng = formattedMarkers.length > 0 ? formattedMarkers[0].lng : SERVICE_REGION_CENTER.lng;

        const nearbyIssues = recentIssues.slice(0, 5).map((i) => {
            const point = extractLatLng(i.coordinates);
            const dist = point ? calculateDistanceKm(refLat, refLng, point.lat, point.lng) : null;
            return {
                id: i._id,
                title: i.title,
                category: i.department || 'Other',
                priority: i.priority || 'normal',
                status: i.status || 'reported',
                location: i.locationName || i.location || 'Location Unavailable',
                distanceKm: dist,
                createdAt: i.createdAt
            };
        });

        const activityFeed = [];
        auditLogs.forEach((log) => {
            activityFeed.push({
                id: `audit-${log._id}`,
                title: log.targetLabel ? `${log.action.replace(/_/g, ' ')}: ${log.targetLabel}` : log.action.replace(/_/g, ' '),
                subtitle: log.actorName ? `By ${log.actorName}` : 'System event',
                timestamp: log.createdAt
            });
        });

        if (activityFeed.length < 5) {
            recentIssues.forEach((i) => {
                activityFeed.push({
                    id: `issue-${i._id}`,
                    title: ['resolved', 'closed'].includes(i.status) ? 'Issue Resolved' : 'Issue Reported',
                    subtitle: `${i.title}${i.locationName ? ` — ${i.locationName}` : ''}`,
                    timestamp: i.createdAt
                });
            });
        }

        activityFeed.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

        res.json({
            success: true,
            data: {
                serviceRegion: SERVICE_REGION_CENTER,
                kpis,
                markers: formattedMarkers,
                hotspots,
                interventions: interventionMarkers,
                activityFeed: activityFeed.slice(0, 6),
                nearbyIssues,
                activeWorkers: formattedWorkers,
                fieldVehicles: [],
                vehiclesAvailable: false,
                workerGpsAvailable: false,
                lastUpdatedAt: new Date().toISOString()
            }
        });
    } catch (err) {
        console.error('Error serving Live Map summary:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch Live Map metrics' });
    }
};
