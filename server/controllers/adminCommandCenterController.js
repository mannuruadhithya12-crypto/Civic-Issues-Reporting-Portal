const Issue = require('../models/Issue');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const Notification = require('../models/Notification');
const InterventionOutcome = require('../models/InterventionOutcome');
const SystemSettings = require('../models/SystemSettings');
const mongoose = require('mongoose');
const { getRealTimeWeather } = require('../services/weatherService');

// Helper to build match stage for date range
const getRangeFilter = (period, startDateStr, endDateStr) => {
    let startDate = new Date();
    let endDate = new Date();

    if (startDateStr && endDateStr) {
        startDate = new Date(startDateStr);
        endDate = new Date(endDateStr);
    } else {
        switch (period) {
            case '7d':
                startDate.setDate(startDate.getDate() - 7);
                break;
            case '90d':
                startDate.setDate(startDate.getDate() - 90);
                break;
            case 'all':
                startDate = new Date(0);
                break;
            case '30d':
            default:
                startDate.setDate(startDate.getDate() - 30);
                break;
        }
    }
    return { dateMatch: { createdAt: { $gte: startDate, $lte: endDate } }, startDate, endDate };
};

// Helper for previous period filter (for trend calculations)
const getPrevRangeFilter = (startDate, endDate) => {
    const duration = endDate.getTime() - startDate.getTime();
    const prevEndDate = new Date(startDate.getTime());
    const prevStartDate = new Date(startDate.getTime() - duration);
    return { createdAt: { $gte: prevStartDate, $lte: prevEndDate } };
};

// Helper to calculate percentage change (returns null if no historical baseline exists)
const calcTrend = (current, previous) => {
    if (!previous || previous === 0) return null;
    return Math.round(((current - previous) / previous) * 100);
};

// Helper to sanitize CSV cell values against formula injection
const escapeCsvCell = (val) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
};

const isValidLatLng = (lat, lng) => (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0)
);

// Helper to generate real 7-point bucket array (returns null on query failure, never fake numbers)
const generateSparkline = async (matchFilter, dateField = 'createdAt') => {
    try {
        const endDate = matchFilter[dateField]?.$lte || new Date();
        const startDate = matchFilter[dateField]?.$gte || new Date(Date.now() - 30 * 86400000);
        const intervalMs = (endDate.getTime() - startDate.getTime()) / 7;

        const sparkline = [];
        for (let i = 0; i < 7; i++) {
            const stepStart = new Date(startDate.getTime() + i * intervalMs);
            const stepEnd = new Date(startDate.getTime() + (i + 1) * intervalMs);
            const count = await Issue.countDocuments({
                ...matchFilter,
                [dateField]: { $gte: stepStart, $lte: stepEnd }
            });
            sparkline.push(count);
        }
        return sparkline;
    } catch (e) {
        return [];
    }
};

/**
 * GET /api/admin/command-center
 * Main aggregator for real Command Center metrics
 */
exports.getCommandCenterSummary = async (req, res) => {
    try {
        const { period = '30d', startDate: startDateQuery, endDate: endDateQuery } = req.query;
        const { dateMatch, startDate, endDate } = getRangeFilter(period, startDateQuery, endDateQuery);
        const prevMatch = getPrevRangeFilter(startDate, endDate);

        const isDemoFilter = req.isDemo ? { isDemo: true } : { isDemo: { $ne: true } };

        // Fetch all primary dataset components concurrently
        const [
            totalIssues,
            totalIssuesPrev,
            highPriority,
            highPriorityPrev,
            resolved,
            resolvedPrev,
            allWorkers,
            allWorkersPrevCount,
            slaIssues,
            slaIssuesPrev,
            categoryStats,
            slaStats,
            recentIssues,
            auditLogs,
            notifications,
            interventions
        ] = await Promise.all([
            // 1. Total Issues
            Issue.countDocuments({ ...dateMatch, ...isDemoFilter }),
            Issue.countDocuments({ ...prevMatch, ...isDemoFilter }),

            // 2. High Priority (urgent & high)
            Issue.countDocuments({ priority: { $in: ['urgent', 'high'] }, status: { $nin: ['resolved', 'closed', 'rejected'] }, ...dateMatch, ...isDemoFilter }),
            Issue.countDocuments({ priority: { $in: ['urgent', 'high'] }, status: { $nin: ['resolved', 'closed', 'rejected'] }, ...prevMatch, ...isDemoFilter }),

            // 3. Resolved Issues
            Issue.countDocuments({ status: { $in: ['resolved', 'closed'] }, ...dateMatch, ...isDemoFilter }),
            Issue.countDocuments({ status: { $in: ['resolved', 'closed'] }, ...prevMatch, ...isDemoFilter }),

            // 4. Workers
            User.find({ role: 'worker', ...isDemoFilter }).select('_id name email phone department dutyStatus location avatar createdAt').lean(),
            User.countDocuments({ role: 'worker', dutyStatus: 'on_duty', ...isDemoFilter }),

            // 5. SLA At Risk / Breached
            Issue.find({ status: { $nin: ['resolved', 'closed', 'rejected'] }, ...isDemoFilter }).select('sla status priority createdAt').lean(),
            Issue.countDocuments({ 'sla.isBreached': true, ...prevMatch, ...isDemoFilter }),

            // 6. Category Aggregation
            Issue.aggregate([
                { $match: { ...dateMatch, ...isDemoFilter } },
                { $group: { _id: { $ifNull: ['$department', 'Other'] }, count: { $sum: 1 } } },
                { $sort: { count: -1 } }
            ]),

            // 7. SLA Analytics
            Issue.aggregate([
                { $match: { ...dateMatch, ...isDemoFilter } },
                {
                    $group: {
                        _id: null,
                        total: { $sum: 1 },
                        breached: {
                            $sum: {
                                $cond: [{ $eq: ['$sla.isBreached', true] }, 1, 0]
                            }
                        },
                        resolvedInSla: {
                            $sum: {
                                $cond: [
                                    {
                                        $and: [
                                            { $in: ['$status', ['resolved', 'closed']] },
                                            { $eq: ['$sla.isBreached', false] }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        }
                    }
                }
            ]),

            // 8. Recent Issues
            Issue.find({ ...dateMatch, ...isDemoFilter })
                .sort({ createdAt: -1 })
                .limit(10)
                .populate('createdBy', 'name email')
                .populate('assignedTo', 'name email department dutyStatus')
                .lean(),

            // 9. Recent Activity Events
            AuditLog.find(isDemoFilter)
                .sort({ createdAt: -1 })
                .limit(15)
                .populate('actor', 'name role')
                .lean(),

            // 10. Notifications
            Notification.find({ recipientRole: 'admin', ...isDemoFilter })
                .sort({ createdAt: -1 })
                .limit(10)
                .lean(),

            // 11. Active Interventions
            InterventionOutcome.find(isDemoFilter)
                .sort({ createdAt: -1 })
                .limit(10)
                .populate('issueId', 'title locationName department priority')
                .lean()
        ]);

        // Compute SLA At Risk & Breached counts
        let slaAtRiskCount = 0;
        let slaBreachedCount = 0;
        let slaWithinCount = 0;

        const now = new Date();
        slaIssues.forEach(issue => {
            if (issue.sla?.isBreached) {
                slaBreachedCount++;
            } else if (issue.sla?.dueAt) {
                const hoursLeft = (new Date(issue.sla.dueAt).getTime() - now.getTime()) / (1000 * 60 * 60);
                if (hoursLeft <= 6 && hoursLeft > 0) {
                    slaAtRiskCount++;
                } else {
                    slaWithinCount++;
                }
            } else {
                slaWithinCount++;
            }
        });

        // Compute Field Operations counts (strictly from real worker records; no fabricated vehicles)
        const activeWorkersList = allWorkers.filter(w => !w.dutyStatus || w.dutyStatus === 'on_duty');
        const activeWorkersCount = activeWorkersList.length;
        const onBreakCount = allWorkers.filter(w => w.dutyStatus === 'on_break' || w.dutyStatus === 'busy').length;
        const offDutyCount = allWorkers.filter(w => w.dutyStatus === 'off_duty' || w.dutyStatus === 'unavailable').length;

        // KPI trends (only computed when historical baseline exists)
        const totalIssuesTrend = calcTrend(totalIssues, totalIssuesPrev);
        const highPriorityTrend = calcTrend(highPriority, highPriorityPrev);
        const resolvedTrend = calcTrend(resolved, resolvedPrev);
        const slaAtRiskTrend = calcTrend(slaAtRiskCount + slaBreachedCount, slaIssuesPrev);

        // Format Category Distribution for Donut Chart
        const totalCatCount = categoryStats.reduce((sum, item) => sum + item.count, 0) || 1;
        const formattedCategories = categoryStats.map(item => ({
            name: item._id,
            count: item.count,
            percentage: Math.round((item.count / totalCatCount) * 100)
        }));

        // Format SLA Compliance Data
        const totalSlaEvaluated = slaWithinCount + slaAtRiskCount + slaBreachedCount || 1;
        const overallSlaPercentage = Math.round((slaWithinCount / totalSlaEvaluated) * 100);

        // Build Combined Live Activity Feed from real AuditLogs, Notifications, and Issue updates
        const liveActivityFeed = [];

        auditLogs.forEach(log => {
            let icon = '🔔';
            let title = log.action.replace(/_/g, ' ');
            if (log.action.includes('ISSUE_CREATE')) icon = '🚨';
            else if (log.action.includes('ASSIGN')) icon = '👤';
            else if (log.action.includes('RESOLV') || log.action.includes('CLOSE')) icon = '✅';
            else if (log.action.includes('INTERVENTION')) icon = '⚡';
            else if (log.action.includes('DUTY')) icon = '👷';

            liveActivityFeed.push({
                id: `audit-${log._id}`,
                icon,
                title: log.targetLabel ? `${title}: ${log.targetLabel}` : title,
                subtitle: log.actorName ? `By ${log.actorName}` : 'System action',
                timestamp: log.createdAt,
                entityId: log.targetId,
                entityType: log.targetType
            });
        });

        // Add recent issue updates if feed is small
        if (liveActivityFeed.length < 10) {
            recentIssues.forEach(issue => {
                const isResolved = ['resolved', 'closed'].includes(issue.status);
                liveActivityFeed.push({
                    id: `issue-${issue._id}`,
                    icon: isResolved ? '✅' : '🆕',
                    title: isResolved ? `Issue Resolved` : `New issue reported`,
                    subtitle: `${issue.title} - ${issue.locationName || issue.location || 'Central District'}`,
                    timestamp: issue.createdAt,
                    entityId: issue._id,
                    entityType: 'Issue'
                });
            });
        }

        // Sort activity feed by timestamp descending and take top 8
        liveActivityFeed.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const finalActivityFeed = liveActivityFeed.slice(0, 8);

        // Format Map GeoJSON Markers strictly with validated coordinates (no New York fallback)
        const mapIssues = await Issue.find({
            ...isDemoFilter,
            coordinates: { $exists: true },
            'coordinates.coordinates': { $exists: true, $ne: [] }
        })
            .select('_id title department priority status locationName location coordinates createdAt assignedTo sla')
            .populate('assignedTo', 'name email phone')
            .lean();

        const formattedMapMarkers = mapIssues.map(issue => {
            const coords = issue.coordinates?.coordinates || [];
            const lng = Number(coords[0]);
            const lat = Number(coords[1]);
            if (!isValidLatLng(lat, lng)) return null;

            return {
                id: issue._id,
                title: issue.title,
                category: issue.department || 'Other',
                priority: issue.priority || 'normal',
                status: issue.status || 'reported',
                location: issue.locationName || issue.location || 'Location Unavailable',
                lat,
                lng,
                createdAt: issue.createdAt,
                assignedToName: issue.assignedTo?.name || 'Unassigned',
                isSlaRisk: Boolean(issue.sla?.isBreached || (issue.sla?.dueAt && new Date(issue.sla.dueAt) < new Date(Date.now() + 6 * 3600000)))
            };
        }).filter(Boolean);

        // Build Requires Attention items from genuine overdue, unassigned urgent, and SLA-breached issues
        const attentionRaw = await Issue.find({
            ...isDemoFilter,
            status: { $nin: ['resolved', 'closed', 'rejected'] },
            $or: [
                { 'sla.isBreached': true },
                { priority: 'urgent', assignedTo: { $in: [null, undefined] } },
                { 'sla.dueAt': { $lt: new Date(Date.now() + 6 * 3600000) } }
            ]
        })
            .select('_id title department priority status locationName location sla assignedTo createdAt')
            .sort({ 'sla.isBreached': -1, createdAt: 1 })
            .limit(8)
            .lean();

        const requiresAttention = attentionRaw.map(issue => {
            const reasons = [];
            if (issue.sla?.isBreached) reasons.push('SLA Breached');
            else if (issue.sla?.dueAt && new Date(issue.sla.dueAt) < new Date(Date.now() + 6 * 3600000)) reasons.push('SLA At Risk');
            if (!issue.assignedTo && ['urgent', 'high'].includes(issue.priority)) reasons.push('Unassigned High Priority');
            return {
                id: issue._id,
                title: issue.title,
                department: issue.department || 'Other',
                priority: issue.priority || 'normal',
                status: issue.status || 'reported',
                location: issue.locationName || issue.location || 'Location Unavailable',
                reason: reasons[0] || 'Needs Review',
                isBreached: Boolean(issue.sla?.isBreached),
                createdAt: issue.createdAt
            };
        });

        // Format Recent Issues for table
        const formattedRecentIssues = recentIssues.map(issue => ({
            id: `#${issue._id.toString().slice(-6).toUpperCase()}`,
            rawId: issue._id,
            title: issue.title,
            category: issue.department || 'Other',
            location: issue.locationName || issue.location || 'Location Unavailable',
            priority: issue.priority || 'normal',
            status: issue.status || 'reported',
            createdAt: issue.createdAt,
            assignedTo: issue.assignedTo ? issue.assignedTo.name : 'Unassigned'
        }));

        // Format Active Workers list for table
        const formattedActiveWorkers = allWorkers.slice(0, 10).map(worker => ({
            id: worker._id,
            name: worker.name,
            role: worker.department ? `${worker.department} Specialist` : 'Field Worker',
            status: worker.dutyStatus === 'on_break' ? 'On Break' : (worker.dutyStatus === 'off_duty' || worker.dutyStatus === 'unavailable' ? 'Off Duty' : (worker.dutyStatus === 'busy' ? 'Busy' : 'On Duty')),
            rawStatus: worker.dutyStatus || 'on_duty',
            location: worker.location || 'Location Unavailable',
            phone: worker.phone || 'Unavailable'
        }));

        const weather = await getRealTimeWeather().catch(() => ({
            temp: 'Unavailable',
            condition: 'Unavailable',
            humidity: 'Unavailable',
            wind: 'Unavailable',
            airQuality: 'Unavailable',
            rainChance: 'Unavailable'
        }));

        res.json({
            success: true,
            data: {
                serviceRegion: { lat: 12.9716, lng: 77.5946, name: 'Bengaluru Municipal Service Region' },
                kpis: {
                    totalIssues: { value: totalIssues, trend: totalIssuesTrend },
                    highPriority: { value: highPriority, trend: highPriorityTrend },
                    resolved: { value: resolved, trend: resolvedTrend },
                    activeWorkers: { value: activeWorkersCount, totalWorkers: allWorkers.length },
                    slaBreaches: { value: slaBreachedCount, atRisk: slaAtRiskCount },
                    slaAtRisk: { value: slaAtRiskCount + slaBreachedCount, trend: slaAtRiskTrend }
                },
                issueOverview: {
                    total: totalIssues,
                    categories: formattedCategories
                },
                slaCompliance: {
                    overallPercentage: overallSlaPercentage,
                    withinSla: slaWithinCount,
                    atRisk: slaAtRiskCount,
                    breached: slaBreachedCount
                },
                fieldOperations: {
                    activeWorkers: activeWorkersCount,
                    onBreak: onBreakCount,
                    offDuty: offDutyCount,
                    fieldVehicles: null,
                    vehiclesAvailable: false
                },
                requiresAttention,
                liveActivity: finalActivityFeed,
                weather,
                recentIssues: formattedRecentIssues,
                activeWorkers: formattedActiveWorkers,
                mapMarkers: formattedMapMarkers
            },
            meta: {
                generatedAt: new Date().toISOString(),
                period
            }
        });
    } catch (err) {
        console.error('Error serving Command Center summary:', err);
        res.status(500).json({
            success: false,
            error: {
                code: 'COMMAND_CENTER_ERROR',
                message: 'Failed to compute Command Center operational summary.'
            }
        });
    }
};

/**
 * GET /api/admin/command-center/search
 * Global backend search for Command Center top header search bar
 */
exports.globalSearch = async (req, res) => {
    try {
        const { q } = req.query;
        if (!q || q.trim().length === 0) {
            return res.json({ success: true, results: [] });
        }

        const regex = new RegExp(q.trim(), 'i');

        const [issues, workers, citizens] = await Promise.all([
            Issue.find({
                $or: [
                    { title: regex },
                    { description: regex },
                    { locationName: regex },
                    { location: regex },
                    { department: regex }
                ]
            })
                .limit(5)
                .select('_id title department priority status locationName createdAt')
                .lean(),

            User.find({
                role: 'worker',
                $or: [{ name: regex }, { email: regex }, { department: regex }]
            })
                .limit(5)
                .select('_id name email department dutyStatus')
                .lean(),

            User.find({
                role: 'citizen',
                $or: [{ name: regex }, { email: regex }]
            })
                .limit(5)
                .select('_id name email createdAt')
                .lean()
        ]);

        const results = [
            ...issues.map(i => ({
                type: 'Issue',
                id: i._id,
                title: i.title,
                subtitle: `${i.department || 'Roads'} • ${i.locationName || 'Central District'} [${i.status}]`,
                route: `/admin/civic?highlight=${i._id}`
            })),
            ...workers.map(w => ({
                type: 'Worker',
                id: w._id,
                title: w.name,
                subtitle: `Worker • ${w.department || 'General'} (${w.dutyStatus || 'on_duty'})`,
                route: `/admin/workers`
            })),
            ...citizens.map(c => ({
                type: 'Citizen',
                id: c._id,
                title: c.name,
                subtitle: `Citizen • ${c.email}`,
                route: `/admin/citizens`
            }))
        ];

        res.json({ success: true, results });
    } catch (err) {
        console.error('Error executing global search:', err);
        res.status(500).json({ success: false, message: 'Search failed' });
    }
};

/**
 * GET /api/admin/command-center/export
 * Generates export report in CSV or PDF format with real data
 */
exports.exportCommandCenterData = async (req, res) => {
    try {
        const { format = 'csv' } = req.query;
        const issues = await Issue.find()
            .sort({ createdAt: -1 })
            .populate('assignedTo', 'name email')
            .populate('createdBy', 'name email')
            .lean();

        if (format === 'csv') {
            let csv = 'Issue ID,Title,Category,Priority,Status,Location,Assigned Worker,Reported Date\n';
            issues.forEach(i => {
                const id = escapeCsvCell(`#${i._id.toString().slice(-6).toUpperCase()}`);
                const title = escapeCsvCell(i.title || '');
                const cat = escapeCsvCell(i.department || 'Other');
                const priority = escapeCsvCell(i.priority || 'normal');
                const status = escapeCsvCell(i.status || 'reported');
                const loc = escapeCsvCell(i.locationName || i.location || 'Location Unavailable');
                const worker = escapeCsvCell(i.assignedTo?.name || 'Unassigned');
                const date = i.createdAt ? new Date(i.createdAt).toISOString().split('T')[0] : '';
                csv += `${id},${title},${cat},${priority},${status},${loc},${worker},${date}\n`;
            });

            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename=CivicConnect_Command_Center_Report_${Date.now()}.csv`);
            return res.send(csv);
        } else {
            // PDF or JSON export fallback
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Content-Disposition', `attachment; filename=CivicConnect_Command_Center_Export_${Date.now()}.json`);
            return res.json({
                generatedAt: new Date().toISOString(),
                totalCount: issues.length,
                issues
            });
        }
    } catch (err) {
        console.error('Error generating export:', err);
        res.status(500).json({ success: false, message: 'Export failed' });
    }
};

/**
 * GET /api/admin/command-center/system-status
 * Real system health & observability metrics
 */
exports.getSystemStatus = async (req, res) => {
    try {
        const dbState = mongoose.connection.readyState;
        const states = ['Disconnected', 'Connected', 'Connecting', 'Disconnecting'];

        const [totalIssues, totalUsers, totalAuditLogs] = await Promise.all([
            Issue.countDocuments(),
            User.countDocuments(),
            AuditLog.countDocuments()
        ]);

        res.json({
            success: true,
            data: {
                status: dbState === 1 ? 'Operational' : 'Degraded',
                database: {
                    connection: states[dbState] || 'Unknown',
                    totalIssues,
                    totalUsers,
                    totalAuditLogs
                },
                server: {
                    uptimeSeconds: Math.floor(process.uptime()),
                    nodeVersion: process.version,
                    memoryUsageMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
                },
                timestamp: new Date().toISOString()
            }
        });
    } catch (err) {
        console.error('Error fetching system status:', err);
        res.status(500).json({ success: false, message: 'System status unavailable' });
    }
};
