// server/controllers/adminLiveOperationsController.js
const Issue = require('../models/Issue');
const User = require('../models/User');
const { logAudit } = require('../services/auditService');
const { getRealTimeWeather } = require('../services/weatherService');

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

const getRangeFilter = (period = '30d') => {
    const endDate = new Date();
    const startDate = new Date();
    switch (period) {
        case '24h':
            startDate.setHours(startDate.getHours() - 24);
            break;
        case '7d':
            startDate.setDate(startDate.getDate() - 7);
            break;
        case '30d':
        default:
            startDate.setDate(startDate.getDate() - 30);
            break;
    }
    return { createdAt: { $gte: startDate, $lte: endDate }, startDate, endDate };
};

/**
 * GET /api/admin/live-operations/summary
 * Primary Data Source for Live Operations Dispatch & Monitoring
 */
exports.getLiveOperationsSummary = async (req, res) => {
    try {
        const { period = '30d', category = 'all', status = 'all', team = 'all' } = req.query;
        const { createdAt: dateMatch } = getRangeFilter(period);

        const isDemoFilter = req.isDemo ? { isDemo: true } : { isDemo: { $ne: true } };

        const query = { ...isDemoFilter, createdAt: dateMatch };
        if (category !== 'all') {
            query.department = new RegExp(category, 'i');
        }
        if (status !== 'all') {
            query.status = status;
        }
        if (team !== 'all') {
            query.department = new RegExp(team, 'i');
        }

        const [allIssues, allWorkers] = await Promise.all([
            Issue.find(query).populate('assignedTo', 'name email department dutyStatus').sort({ createdAt: -1 }).lean(),
            User.find({ role: 'worker', ...isDemoFilter }).select('name email department dutyStatus location updatedAt createdAt').lean()
        ]);

        const activeOps = allIssues.filter((i) => ['reported', 'verified', 'assigned', 'in_progress', 'reopened'].includes(i.status));
        const inProgressOps = allIssues.filter((i) => i.status === 'in_progress');
        const activeWorkersCount = allWorkers.filter((w) => !w.dutyStatus || w.dutyStatus === 'on_duty').length;
        const criticalOps = activeOps.filter((i) => ['urgent', 'high'].includes(i.priority) || i.sla?.isBreached);
        const slaBreachedCount = activeOps.filter((i) => i.sla?.isBreached).length;

        const kpis = {
            activeOperations: { count: activeOps.length },
            inProgress: { count: inProgressOps.length },
            activeWorkers: { count: activeWorkersCount },
            criticalOperations: { count: criticalOps.length },
            slaBreached: { count: slaBreachedCount }
        };

        const totalOps = allIssues.length;
        const statusCounts = {
            in_progress: allIssues.filter((i) => i.status === 'in_progress').length,
            assigned: allIssues.filter((i) => i.status === 'assigned').length,
            verified: allIssues.filter((i) => i.status === 'verified').length,
            resolved: allIssues.filter((i) => ['resolved', 'closed'].includes(i.status)).length,
            rejected: allIssues.filter((i) => i.status === 'rejected').length,
            reported: allIssues.filter((i) => i.status === 'reported').length
        };

        const denom = totalOps || 1;
        const operationStatusDonut = {
            total: activeOps.length,
            segments: [
                { name: 'In Progress', count: statusCounts.in_progress, percentage: totalOps ? Math.round((statusCounts.in_progress / denom) * 100) : 0, color: '#2563EB' },
                { name: 'Assigned', count: statusCounts.assigned, percentage: totalOps ? Math.round((statusCounts.assigned / denom) * 100) : 0, color: '#0284C7' },
                { name: 'Verified', count: statusCounts.verified, percentage: totalOps ? Math.round((statusCounts.verified / denom) * 100) : 0, color: '#D97706' },
                { name: 'Resolved', count: statusCounts.resolved, percentage: totalOps ? Math.round((statusCounts.resolved / denom) * 100) : 0, color: '#059669' },
                { name: 'Rejected', count: statusCounts.rejected, percentage: totalOps ? Math.round((statusCounts.rejected / denom) * 100) : 0, color: '#DC2626' },
                { name: 'Reported', count: statusCounts.reported, percentage: totalOps ? Math.round((statusCounts.reported / denom) * 100) : 0, color: '#7C3AED' }
            ]
        };

        const deptMap = {};
        allIssues.forEach((i) => {
            const dept = i.department || 'Unassigned';
            deptMap[dept] = (deptMap[dept] || 0) + 1;
        });

        const teamDeployment = Object.keys(deptMap).map((dept) => ({
            name: dept,
            count: deptMap[dept],
            percentage: totalOps ? Math.round((deptMap[dept] / denom) * 100) : 0
        })).sort((a, b) => b.count - a.count).slice(0, 6);

        // Only emit real validated coordinates from issues; never fabricate GPS coordinates for workers/vehicles
        const mapMarkers = [];
        allIssues.forEach((issue) => {
            if (issue.coordinates?.coordinates?.length >= 2) {
                const lng = Number(issue.coordinates.coordinates[0]);
                const lat = Number(issue.coordinates.coordinates[1]);
                if (isValidLatLng(lat, lng)) {
                    mapMarkers.push({
                        id: issue._id,
                        title: issue.title,
                        category: issue.department || 'Other',
                        status: issue.status,
                        priority: issue.priority,
                        lat,
                        lng,
                        locationName: issue.locationName || issue.location || 'Location Unavailable',
                        assignedTo: issue.assignedTo ? issue.assignedTo.name : 'Unassigned',
                        type: ['urgent', 'high'].includes(issue.priority) || issue.sla?.isBreached ? 'critical' : 'operation'
                    });
                }
            }
        });

        const activityFeed = allIssues.slice(0, 10).map((issue) => {
            let eventText = `Reported: ${issue.title}`;
            let iconType = 'reported';
            if (issue.status === 'assigned') {
                eventText = `Assigned: ${issue.title}`;
                iconType = 'dispatched';
            } else if (issue.status === 'in_progress') {
                eventText = `In progress: ${issue.title}`;
                iconType = 'started';
            } else if (['resolved', 'closed'].includes(issue.status)) {
                eventText = `Resolved: ${issue.title}`;
                iconType = 'completed';
            }
            return {
                id: issue._id,
                title: eventText,
                location: issue.locationName || issue.location || 'Location Unavailable',
                timestamp: issue.updatedAt || issue.createdAt,
                type: iconType
            };
        });

        // Honest measured worker duty breakdown (no synthetic || 14 / || 3 fallbacks)
        const activeFieldTeams = {
            onDuty: allWorkers.filter((w) => !w.dutyStatus || w.dutyStatus === 'on_duty').length,
            busy: allWorkers.filter((w) => w.dutyStatus === 'busy').length,
            offDuty: allWorkers.filter((w) => w.dutyStatus === 'off_duty' || w.dutyStatus === 'unavailable').length,
            slaBreached: slaBreachedCount
        };

        const activeOperationsBreakdown = {
            total: allIssues.length,
            inProgress: statusCounts.in_progress,
            completed: statusCounts.resolved,
            critical: criticalOps.length
        };

        const ongoingOperations = allIssues
            .filter((i) => ['in_progress', 'assigned', 'verified', 'reported', 'reopened'].includes(i.status))
            .slice(0, 15)
            .map((issue) => ({
                id: `#${String(issue._id).slice(-6).toUpperCase()}`,
                issueId: issue._id,
                operation: issue.title,
                category: issue.department || 'Other',
                location: issue.locationName || issue.location || 'Location Unavailable',
                team: issue.assignedTo ? (issue.assignedTo.name || 'Assigned Worker') : 'Unassigned',
                assignedToId: issue.assignedTo?._id || null,
                status: issue.status,
                priority: issue.priority || 'normal',
                slaDueAt: issue.sla?.dueAt || null,
                isBreached: Boolean(issue.sla?.isBreached)
            }));

        const weatherData = await getRealTimeWeather().catch(() => ({
            temp: 'Unavailable',
            condition: 'Unavailable',
            humidity: 'Unavailable',
            wind: 'Unavailable',
            airQuality: 'Unavailable',
            rainChance: 'Unavailable',
            city: SERVICE_REGION_CENTER.name
        }));

        res.json({
            success: true,
            data: {
                serviceRegion: SERVICE_REGION_CENTER,
                pollingMode: true,
                pollIntervalSeconds: 30,
                lastUpdatedAt: new Date().toISOString(),
                kpis,
                operationStatusDonut,
                teamDeployment,
                mapMarkers,
                activityFeed,
                activeFieldTeams,
                activeOperationsBreakdown,
                ongoingOperations,
                workers: allWorkers.map((w) => ({
                    _id: w._id,
                    name: w.name,
                    department: w.department || 'Unassigned',
                    dutyStatus: w.dutyStatus || 'on_duty',
                    location: w.location || 'Location Unavailable'
                })),
                fieldVehicles: [],
                vehiclesAvailable: false,
                weatherData
            }
        });
    } catch (err) {
        console.error('Error fetching Live Operations summary:', err);
        res.status(500).json({ success: false, message: 'Server error fetching Live Operations summary' });
    }
};

/**
 * POST /api/admin/live-operations/create-operation
 */
exports.createOperation = async (req, res) => {
    try {
        const { title, description, location, department, priority, assignedTo, coordinates } = req.body;
        if (!title || !description || !location) {
            return res.status(400).json({ success: false, message: 'Title, description, and location are required' });
        }

        let pointCoords;
        if (coordinates) {
            let lng = null;
            let lat = null;
            if (Array.isArray(coordinates) && coordinates.length === 2) {
                lng = Number(coordinates[0]);
                lat = Number(coordinates[1]);
            } else if (coordinates.latitude != null && coordinates.longitude != null) {
                lat = Number(coordinates.latitude);
                lng = Number(coordinates.longitude);
            } else if (coordinates.lat != null && coordinates.lng != null) {
                lat = Number(coordinates.lat);
                lng = Number(coordinates.lng);
            }
            if (isValidLatLng(lat, lng)) {
                pointCoords = {
                    type: 'Point',
                    coordinates: [lng, lat]
                };
            }
        }

        const newIssue = new Issue({
            title,
            description,
            location,
            locationName: location,
            department: department || 'Roads',
            priority: priority || 'normal',
            assignedTo: assignedTo || null,
            status: assignedTo ? 'assigned' : 'reported',
            createdBy: req.user._id,
            createdAt: new Date(),
            coordinates: pointCoords,
            // M15 academic staging: admin-created operations are non-operational demonstration records.
            isDemo: true,
            provenance: 'SEEDED_DEMO'
        });

        await newIssue.save();
        await logAudit({
            req,
            action: 'CREATE_OPERATION',
            targetType: 'Issue',
            targetId: newIssue._id,
            targetLabel: title,
            details: { department, priority, location }
        });

        res.json({ success: true, message: 'Operation created successfully', data: newIssue });
    } catch (err) {
        console.error('Error creating operation:', err);
        res.status(500).json({ success: false, message: 'Server error creating operation' });
    }
};

/**
 * POST /api/admin/live-operations/dispatch
 */
exports.dispatchTeam = async (req, res) => {
    try {
        const { issueId, workerId, notes } = req.body;
        if (!issueId || !workerId) {
            return res.status(400).json({ success: false, message: 'Issue ID and Worker ID are required' });
        }

        const issue = await Issue.findById(issueId);
        if (!issue) return res.status(404).json({ success: false, message: 'Operation not found' });

        const worker = await User.findById(workerId);
        if (!worker) return res.status(404).json({ success: false, message: 'Worker not found' });

        issue.assignedTo = worker._id;
        issue.assignedAt = new Date();
        issue.assignedBy = req.user._id;
        issue.status = 'in_progress';
        issue.timeline.push({
            at: new Date(),
            who: req.user.name || 'Admin',
            text: `Dispatched worker ${worker.name}. Notes: ${notes || 'None'}`,
            status: 'in_progress'
        });

        await issue.save();
        await logAudit({
            req,
            action: 'DISPATCH_TEAM',
            targetType: 'Issue',
            targetId: issue._id,
            targetLabel: `Dispatched ${worker.name} to ${issue.title}`
        });

        res.json({ success: true, message: `Team ${worker.name} dispatched to operation`, data: issue });
    } catch (err) {
        console.error('Error dispatching team:', err);
        res.status(500).json({ success: false, message: 'Server error dispatching team' });
    }
};

/**
 * POST /api/admin/live-operations/assign-vehicle
 */
exports.assignVehicle = async (req, res) => {
    return res.status(501).json({
        success: false,
        message: 'Vehicle fleet backend registry is not configured. Vehicle assignment is unavailable.'
    });
};
