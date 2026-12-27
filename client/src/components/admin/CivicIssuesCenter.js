import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import {
  PageHeader,
  StatusBadge,
  PriorityBadge,
  DataTable,
  FilterBar,
  SearchInput,
  Pagination,
  DetailDrawer,
  FormModal,
  Timeline,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Toast,
  AIResponseCard,
  DateRangePicker
} from '../ui';
import { ClipboardIcon, RefreshIcon, CheckCircleIcon, UserCheckIcon } from '../ui/Icons';

const VALID_TRANSITIONS = {
  reported: ['verified', 'rejected', 'assigned'],
  verified: ['assigned'],
  assigned: ['in_progress', 'assigned'],
  in_progress: ['resolved', 'assigned'],
  resolved: ['closed', 'reopened'],
  reopened: ['assigned', 'in_progress'],
  closed: [],
  rejected: ['reported']
};

const DEPARTMENTS = [
  'Roads',
  'Roads & Infrastructure',
  'Potholes',
  'Garbage overflow',
  'Sanitation',
  'Streetlight failures',
  'Electrical',
  'Water leakage',
  'Water Supply',
  'Illegal parking',
  'Drainage issues',
  'Broken footpaths',
  'Noise pollution',
  'Sewage problems',
  'Public safety issues',
  'Other'
];

const getSlaStatusInfo = (issue) => {
  if (!issue) return { label: 'Unavailable', tone: 'neutral' };
  if (['resolved', 'closed'].includes(issue.status)) {
    return { label: issue.sla?.isBreached ? 'Resolved (Past SLA)' : 'Met SLA', tone: issue.sla?.isBreached ? 'warning' : 'success' };
  }
  if (issue.sla?.isBreached) return { label: 'Breached', tone: 'danger' };
  if (issue.sla?.dueAt) {
    const hrsLeft = (new Date(issue.sla.dueAt).getTime() - Date.now()) / 3600000;
    if (hrsLeft <= 0) return { label: 'Breached', tone: 'danger' };
    if (hrsLeft <= 6) return { label: 'At Risk', tone: 'warning' };
    return { label: 'On Track', tone: 'success' };
  }
  return { label: 'Unassigned SLA', tone: 'neutral' };
};

const CivicIssuesCenter = ({ workers = [], onIssueUpdated }) => {
  const [searchParams, setSearchParams] = useSearchParams();

  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // Filters
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState(() => searchParams.get('priority') || '');
  const [workerFilter, setWorkerFilter] = useState('');
  const [slaRiskOnly, setSlaRiskOnly] = useState(() => searchParams.get('slaRisk') === 'true');
  const [dateRange, setDateRange] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Modals
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState('');
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [adminComment, setAdminComment] = useState('');
  const [viewingImage, setViewingImage] = useState(null);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const openIssueDetail = useCallback(async (issueOrId) => {
    const id = typeof issueOrId === 'string' ? issueOrId : issueOrId?._id;
    if (!id) return;
    if (typeof issueOrId === 'object') setSelectedIssue(issueOrId);
    setDrawerLoading(true);
    try {
      const res = await api.get(`/issues/${id}`);
      if (res.data) setSelectedIssue(res.data);
    } catch (err) {
      console.warn('Could not load full issue details:', err.message);
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  const fetchIssues = useCallback(async (highlightId = null) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/issues');
      const list = Array.isArray(res.data) ? res.data : (res.data?.issues || []);
      setIssues(list);
      if (highlightId) {
        const found = list.find((i) => i._id === highlightId);
        if (found) openIssueDetail(found);
      }
    } catch (err) {
      console.error('Failed to fetch issues:', err);
      setError(err.response?.data?.message || 'Unable to load civic issues.');
    } finally {
      setLoading(false);
    }
  }, [openIssueDetail]);

  useEffect(() => {
    const qSearch = searchParams.get('search');
    const qPriority = searchParams.get('priority');
    const qStatus = searchParams.get('status');
    const qSla = searchParams.get('slaRisk') === 'true';
    const highlightId = searchParams.get('highlight');

    if (qSearch !== null) setSearch(qSearch);
    if (qPriority !== null) setPriorityFilter(qPriority);
    if (qStatus !== null) setStatusFilter(qStatus);
    if (searchParams.has('slaRisk')) setSlaRiskOnly(qSla);

    fetchIssues(highlightId);
  }, [searchParams, fetchIssues]);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setCategoryFilter('');
    setDepartmentFilter('');
    setPriorityFilter('');
    setWorkerFilter('');
    setSlaRiskOnly(false);
    setDateRange('all');
    setSortBy('newest');
    setCurrentPage(1);
    setSearchParams({});
  };

  const hasActiveFilters = Boolean(
    search || statusFilter || categoryFilter || departmentFilter || priorityFilter || workerFilter || slaRiskOnly || dateRange !== 'all'
  );

  const uniqueCategories = useMemo(() => {
    const s = new Set(issues.map((i) => i.aiAnalysis?.category?.value || i.department).filter(Boolean));
    return Array.from(s).sort();
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const now = Date.now();
    const daysMs = dateRange === '7d' ? 7 * 86400000 : dateRange === '30d' ? 30 * 86400000 : dateRange === '90d' ? 90 * 86400000 : null;

    return issues.filter((issue) => {
      if (statusFilter && issue.status !== statusFilter) return false;
      if (departmentFilter && issue.department !== departmentFilter) return false;
      if (categoryFilter) {
        const cat = issue.aiAnalysis?.category?.value || issue.department || '';
        if (cat.toLowerCase() !== categoryFilter.toLowerCase()) return false;
      }
      if (priorityFilter) {
        if (priorityFilter === 'high') {
          if (!['high', 'urgent'].includes(issue.priority)) return false;
        } else if (issue.priority !== priorityFilter) {
          return false;
        }
      }
      if (workerFilter) {
        const assignedId = issue.assignedTo?._id || issue.assignedTo;
        if (assignedId !== workerFilter) return false;
      }
      if (slaRiskOnly) {
        const slaInfo = getSlaStatusInfo(issue);
        if (slaInfo.label !== 'Breached' && slaInfo.label !== 'At Risk') return false;
      }
      if (daysMs && issue.createdAt) {
        if (now - new Date(issue.createdAt).getTime() > daysMs) return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          String(issue._id).toLowerCase().includes(q) ||
          (issue.title || '').toLowerCase().includes(q) ||
          (issue.description || '').toLowerCase().includes(q) ||
          (issue.locationName || issue.location || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [issues, statusFilter, departmentFilter, categoryFilter, priorityFilter, workerFilter, slaRiskOnly, dateRange, search]);

  const sortedIssues = useMemo(() => {
    const arr = [...filteredIssues];
    if (sortBy === 'priority') {
      const order = { urgent: 4, high: 3, normal: 2, low: 1 };
      return arr.sort((a, b) => (order[b.priority] || 2) - (order[a.priority] || 2));
    }
    if (sortBy === 'oldest') {
      return arr.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    }
    if (sortBy === 'sla') {
      return arr.sort((a, b) => {
        const aDue = a.sla?.dueAt ? new Date(a.sla.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        const bDue = b.sla?.dueAt ? new Date(b.sla.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        return aDue - bDue;
      });
    }
    return arr.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [filteredIssues, sortBy]);

  const totalPages = Math.ceil(sortedIssues.length / pageSize) || 1;
  const safePage = Math.min(currentPage, totalPages);
  const paginatedIssues = sortedIssues.slice((safePage - 1) * pageSize, safePage * pageSize);

  const syncIssueUpdate = (updated) => {
    setIssues((prev) => prev.map((i) => (i._id === updated._id ? { ...i, ...updated } : i)));
    if (selectedIssue && selectedIssue._id === updated._id) {
      setSelectedIssue((prev) => ({ ...prev, ...updated }));
    }
    if (onIssueUpdated) onIssueUpdated();
  };

  const handleVerify = async (issueId) => {
    setActionLoading(true);
    try {
      const res = await api.patch(`/issues/${issueId}/verify`);
      syncIssueUpdate(res.data);
      showToast('success', 'Issue verified and SLA timer initialized.');
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to verify issue.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAssignWorker = async (e) => {
    e.preventDefault();
    if (!selectedWorkerId || !selectedIssue) return;
    setActionLoading(true);
    try {
      const res = await api.patch(`/issues/${selectedIssue._id}/assign`, { assignedTo: selectedWorkerId });
      syncIssueUpdate(res.data);
      setAssignModalOpen(false);
      setSelectedWorkerId('');
      showToast('success', 'Worker assigned successfully.');
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to assign worker.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateStatus = async (e) => {
    e.preventDefault();
    if (!targetStatus || !selectedIssue) return;
    setActionLoading(true);
    try {
      const res = await api.patch(`/issues/${selectedIssue._id}/status`, { status: targetStatus });
      syncIssueUpdate(res.data);
      setStatusModalOpen(false);
      setTargetStatus('');
      showToast('success', `Status updated to ${targetStatus}.`);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Transition not permitted.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectWithReason = async () => {
    if (!selectedIssue) return;
    setActionLoading(true);
    try {
      if (rejectReason.trim()) {
        await api.post(`/issues/${selectedIssue._id}/comments`, { text: `[Rejection Reason] ${rejectReason.trim()}` });
      }
      const res = await api.patch(`/issues/${selectedIssue._id}/status`, { status: 'rejected' });
      syncIssueUpdate(res.data);
      setRejectConfirmOpen(false);
      setRejectReason('');
      showToast('success', 'Issue rejected with recorded reason.');
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to reject issue.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdatePriority = async (newPriority) => {
    if (!selectedIssue) return;
    setActionLoading(true);
    try {
      const res = await api.put(`/issues/${selectedIssue._id}/priority`, { priority: newPriority });
      syncIssueUpdate(res.data);
      showToast('success', `Priority updated to ${newPriority}.`);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update priority.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!adminComment.trim() || !selectedIssue) return;
    setActionLoading(true);
    try {
      const res = await api.post(`/issues/${selectedIssue._id}/comments`, { text: adminComment.trim() });
      setAdminComment('');
      syncIssueUpdate(res.data);
      showToast('success', 'Administrative comment recorded.');
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to post comment.');
    } finally {
      setActionLoading(false);
    }
  };

  const permittedNextStatuses = selectedIssue ? (VALID_TRANSITIONS[selectedIssue.status] || []) : [];

  const columns = [
    {
      key: 'id',
      header: 'Issue ID',
      render: (row) => <span className="cc-mono-id">#{String(row._id).slice(-6).toUpperCase()}</span>
    },
    {
      key: 'title',
      header: 'Issue Title',
      render: (row) => (
        <div style={{ maxWidth: 260 }}>
          <div style={{ fontWeight: 600, color: 'var(--ui-heading)' }}>{row.title}</div>
          <div className="cc-caption-text" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {row.locationName || row.location || 'Location Unavailable'}
          </div>
        </div>
      )
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => row.aiAnalysis?.category?.value || row.department || 'Other'
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => row.department || 'Unassigned'
    },
    {
      key: 'priority',
      header: 'Priority',
      render: (row) => <PriorityBadge priority={row.priority} />
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />
    },
    {
      key: 'assignedTo',
      header: 'Assigned Worker',
      render: (row) => row.assignedTo?.name || <span className="cc-support-text">Unassigned</span>
    },
    {
      key: 'slaDeadline',
      header: 'SLA Deadline',
      render: (row) => (row.sla?.dueAt ? new Date(row.sla.dueAt).toLocaleDateString() : 'Not set')
    },
    {
      key: 'slaStatus',
      header: 'SLA Status',
      render: (row) => {
        const s = getSlaStatusInfo(row);
        return <span className={`cc-badge ${s.tone}`}>{s.label}</span>;
      }
    },
    {
      key: 'createdAt',
      header: 'Reported',
      render: (row) => (row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—')
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          className="cc-btn cc-btn-secondary cc-btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            openIssueDetail(row);
          }}
        >
          Manage
        </button>
      )
    }
  ];

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Civic Issues Management"
        subtitle={`${sortedIssues.length} matching issue(s) across municipal departments`}
        icon={<ClipboardIcon size={20} />}
        actions={
          <button type="button" className="cc-btn cc-btn-secondary" onClick={() => fetchIssues()} disabled={loading}>
            <RefreshIcon size={16} />
            <span>Refresh</span>
          </button>
        }
      />

      <FilterBar onClear={clearFilters} hasActiveFilters={hasActiveFilters}>
        <SearchInput
          value={search}
          onChange={(v) => { setSearch(v); setCurrentPage(1); }}
          placeholder="Search by title, issue ID, or location..."
          ariaLabel="Search civic issues"
        />

        <select className="cc-select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }} aria-label="Status filter">
          <option value="">All Statuses</option>
          <option value="reported">Reported</option>
          <option value="verified">Verified</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
          <option value="reopened">Reopened</option>
          <option value="rejected">Rejected</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1); }} aria-label="Category filter">
          <option value="">All Categories</option>
          {uniqueCategories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={departmentFilter} onChange={(e) => { setDepartmentFilter(e.target.value); setCurrentPage(1); }} aria-label="Department filter">
          <option value="">All Departments</option>
          {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setCurrentPage(1); }} aria-label="Priority filter">
          <option value="">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High (incl. Urgent)</option>
          <option value="normal">Normal</option>
          <option value="low">Low</option>
        </select>

        <select className="cc-select" style={{ width: 'auto' }} value={workerFilter} onChange={(e) => { setWorkerFilter(e.target.value); setCurrentPage(1); }} aria-label="Assigned worker filter">
          <option value="">All Workers</option>
          {workers.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}
        </select>

        <DateRangePicker
          value={dateRange}
          onChange={(v) => { setDateRange(v); setCurrentPage(1); }}
          options={[
            { value: 'all', label: 'All Dates' },
            { value: '7d', label: 'Last 7 Days' },
            { value: '30d', label: 'Last 30 Days' },
            { value: '90d', label: 'Last 90 Days' }
          ]}
        />

        <select className="cc-select" style={{ width: 'auto' }} value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort issues">
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="priority">Highest Priority</option>
          <option value="sla">Earliest SLA Deadline</option>
        </select>
      </FilterBar>

      {loading ? (
        <LoadingSkeleton rows={5} height={64} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => fetchIssues()} />
      ) : (
        <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
          <DataTable
            columns={columns}
            rows={paginatedIssues}
            onRowClick={(row) => openIssueDetail(row)}
            emptyState={
              <EmptyState
                title="No issues match your filters"
                description="Try clearing search keywords or widening your filter selection."
                action={hasActiveFilters ? <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={clearFilters}>Clear Filters</button> : null}
              />
            }
          />
          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={sortedIssues.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* Right-Side Issue Details Drawer */}
      <DetailDrawer
        isOpen={Boolean(selectedIssue)}
        title={selectedIssue?.title || 'Issue Details'}
        subtitle={selectedIssue ? `#${String(selectedIssue._id).slice(-6).toUpperCase()} • ${selectedIssue.department || 'General'}` : ''}
        onClose={() => setSelectedIssue(null)}
        footer={
          selectedIssue && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, width: '100%', justifyContent: 'flex-end' }}>
              {selectedIssue.status === 'reported' && (
                <>
                  <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" onClick={() => handleVerify(selectedIssue._id)} disabled={actionLoading}>
                    <CheckCircleIcon size={15} />
                    <span>Verify</span>
                  </button>
                  <button type="button" className="cc-btn cc-btn-danger cc-btn-sm" onClick={() => setRejectConfirmOpen(true)} disabled={actionLoading}>
                    Reject
                  </button>
                </>
              )}
              {(VALID_TRANSITIONS[selectedIssue.status] || []).includes('assigned') && (
                <button
                  type="button"
                  className="cc-btn cc-btn-secondary cc-btn-sm"
                  onClick={() => { setSelectedWorkerId(selectedIssue.assignedTo?._id || ''); setAssignModalOpen(true); }}
                  disabled={actionLoading}
                >
                  <UserCheckIcon size={15} />
                  <span>{selectedIssue.assignedTo ? 'Reassign Worker' : 'Assign Worker'}</span>
                </button>
              )}
              {permittedNextStatuses.length > 0 && (
                <button
                  type="button"
                  className="cc-btn cc-btn-secondary cc-btn-sm"
                  onClick={() => { setTargetStatus(permittedNextStatuses[0]); setStatusModalOpen(true); }}
                  disabled={actionLoading}
                >
                  Change Status
                </button>
              )}
            </div>
          )
        }
      >
        {selectedIssue && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {drawerLoading && <div className="cc-support-text">Refreshing live record...</div>}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <StatusBadge status={selectedIssue.status} />
              <PriorityBadge priority={selectedIssue.priority} />
              <span className={`cc-badge ${getSlaStatusInfo(selectedIssue).tone}`}>
                SLA: {getSlaStatusInfo(selectedIssue).label}
              </span>
            </div>

            <div>
              <h4 className="cc-card-title" style={{ marginBottom: 6 }}>Description</h4>
              <p className="cc-body-text" style={{ margin: 0 }}>{selectedIssue.description || 'No description provided.'}</p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: 'var(--ui-bg)', padding: 14, borderRadius: 10, border: '1px solid var(--ui-border)' }}>
              <div>
                <div className="cc-caption-text">Location</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{selectedIssue.locationName || selectedIssue.location || 'Unavailable'}</div>
              </div>
              <div>
                <div className="cc-caption-text">Assigned Worker</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{selectedIssue.assignedTo?.name || 'Unassigned'}</div>
              </div>
              <div>
                <div className="cc-caption-text">SLA Deadline</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{selectedIssue.sla?.dueAt ? new Date(selectedIssue.sla.dueAt).toLocaleString() : 'Not initialized'}</div>
              </div>
              <div>
                <div className="cc-caption-text">Reported By</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{selectedIssue.createdBy?.name || 'Citizen Reporter'}</div>
              </div>
            </div>

            {/* Priority Controls */}
            <div>
              <label className="cc-caption-text" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
                Update Priority Level
              </label>
              <select
                className="cc-select"
                value={selectedIssue.priority || 'normal'}
                onChange={(e) => handleUpdatePriority(e.target.value)}
                disabled={actionLoading}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            {/* Evidence Photos (Genuine Only) */}
            <div>
              <h4 className="cc-card-title" style={{ marginBottom: 8 }}>Submitted & Resolution Evidence</h4>
              {(!selectedIssue.images || selectedIssue.images.length === 0) && !selectedIssue.resolutionProof ? (
                <p className="cc-support-text">No photographs attached to this record.</p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {(selectedIssue.images || []).map((img, idx) => {
                    const src = img.startsWith('http') || img.startsWith('/') ? img : `/${img}`;
                    return (
                      <button
                        type="button"
                        key={idx}
                        onClick={() => setViewingImage(src)}
                        style={{ padding: 0, border: '1px solid var(--ui-border)', borderRadius: 8, overflow: 'hidden', cursor: 'pointer', background: 'none' }}
                      >
                        <img src={src} alt={`Issue evidence ${idx + 1}`} style={{ width: 88, height: 88, objectFit: 'cover', display: 'block' }} />
                      </button>
                    );
                  })}
                  {selectedIssue.resolutionProof && (
                    <button
                      type="button"
                      onClick={() => setViewingImage(selectedIssue.resolutionProof.startsWith('http') || selectedIssue.resolutionProof.startsWith('/') ? selectedIssue.resolutionProof : `/${selectedIssue.resolutionProof}`)}
                      style={{ padding: 0, border: '2px solid var(--ui-success)', borderRadius: 8, overflow: 'hidden', cursor: 'pointer', background: 'none' }}
                    >
                      <img
                        src={selectedIssue.resolutionProof.startsWith('http') || selectedIssue.resolutionProof.startsWith('/') ? selectedIssue.resolutionProof : `/${selectedIssue.resolutionProof}`}
                        alt="Resolution proof"
                        style={{ width: 88, height: 88, objectFit: 'cover', display: 'block' }}
                      />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* AI Explanation & Duplicate Candidates */}
            {(selectedIssue.aiAnalysis?.summary || selectedIssue.aiAnalysis?.category?.value) && (
              <AIResponseCard
                title="AI Classification & Priority Reasoning"
                generatedAt={selectedIssue.aiAnalysis?.analyzedAt}
                summary={selectedIssue.aiAnalysis?.summary || `Classified as ${selectedIssue.aiAnalysis?.category?.value || selectedIssue.department} with ${selectedIssue.aiAnalysis?.severity?.value || selectedIssue.priority} severity.`}
                metrics={[
                  { label: 'Predicted Category', value: selectedIssue.aiAnalysis?.category?.value || 'Unavailable' },
                  {
                    label: 'Confidence',
                    value: typeof selectedIssue.aiAnalysis?.category?.confidence === 'number'
                      ? `${Math.round(selectedIssue.aiAnalysis.category.confidence * 100)}%`
                      : 'Unavailable'
                  }
                ]}
              />
            )}

            {Array.isArray(selectedIssue.duplicateCandidates) && selectedIssue.duplicateCandidates.length > 0 && (
              <div className="cc-card" style={{ padding: 14 }}>
                <h4 className="cc-card-title" style={{ marginBottom: 6 }}>Duplicate Candidates ({selectedIssue.duplicateCandidates.length})</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {selectedIssue.duplicateCandidates.map((cand, idx) => (
                    <button
                      type="button"
                      key={cand._id || cand || idx}
                      className="cc-btn cc-btn-secondary cc-btn-sm"
                      style={{ justifyContent: 'space-between' }}
                      onClick={() => openIssueDetail(cand._id || cand)}
                    >
                      <span>{cand.title || `Issue #${String(cand._id || cand).slice(-6).toUpperCase()}`}</span>
                      <span>Inspect</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Activity Timeline */}
            <div>
              <h4 className="cc-card-title" style={{ marginBottom: 10 }}>Activity Timeline</h4>
              <Timeline items={selectedIssue.timeline || []} />
            </div>

            {/* Add Comment */}
            <form onSubmit={handleAddComment} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label className="cc-caption-text" style={{ fontWeight: 600 }}>Add Administrative Note</label>
              <textarea
                className="cc-textarea"
                rows={3}
                value={adminComment}
                onChange={(e) => setAdminComment(e.target.value)}
                placeholder="Write a note or dispatch instruction..."
              />
              <button type="submit" className="cc-btn cc-btn-primary cc-btn-sm" style={{ alignSelf: 'flex-end' }} disabled={actionLoading || !adminComment.trim()}>
                Post Comment
              </button>
            </form>
          </div>
        )}
      </DetailDrawer>

      {/* Assign Worker Modal */}
      <FormModal
        isOpen={assignModalOpen}
        title={selectedIssue?.assignedTo ? 'Reassign Field Worker' : 'Assign Field Worker'}
        onClose={() => setAssignModalOpen(false)}
        onSubmit={handleAssignWorker}
        submitLabel="Assign Worker"
        loading={actionLoading}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="cc-support-text" style={{ margin: 0 }}>
            Issue: <strong>{selectedIssue?.title}</strong> ({selectedIssue?.department})
          </p>
          <select className="cc-select" value={selectedWorkerId} onChange={(e) => setSelectedWorkerId(e.target.value)} required>
            <option value="">Select worker...</option>
            {workers.map((w) => (
              <option key={w._id} value={w._id}>
                {w.name} — {w.department || 'General'} ({w.stats?.activeTasks ?? 0} active tasks, {w.dutyStatus || 'on_duty'})
              </option>
            ))}
          </select>
        </div>
      </FormModal>

      {/* Change Status Modal (Permitted Lifecycle Transitions Only) */}
      <FormModal
        isOpen={statusModalOpen}
        title="Change Lifecycle Status"
        onClose={() => setStatusModalOpen(false)}
        onSubmit={handleUpdateStatus}
        submitLabel="Update Status"
        loading={actionLoading}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="cc-support-text" style={{ margin: 0 }}>
            Current status: <strong>{selectedIssue?.status}</strong>
          </p>
          <select className="cc-select" value={targetStatus} onChange={(e) => setTargetStatus(e.target.value)} required>
            {permittedNextStatuses.map((st) => (
              <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
            ))}
          </select>
        </div>
      </FormModal>

      {/* Reject Confirmation */}
      <FormModal
        isOpen={rejectConfirmOpen}
        title="Reject Civic Issue"
        onClose={() => setRejectConfirmOpen(false)}
        onSubmit={(e) => { e.preventDefault(); handleRejectWithReason(); }}
        submitLabel="Confirm Rejection"
        loading={actionLoading}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="cc-body-text" style={{ margin: 0 }}>
            Provide a reason for rejecting <strong>{selectedIssue?.title}</strong>. This action will be recorded in the issue timeline.
          </p>
          <textarea
            className="cc-textarea"
            rows={3}
            required
            placeholder="Reason for rejection (duplicate, invalid location, out of jurisdiction)..."
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
        </div>
      </FormModal>

      {/* Evidence Lightbox */}
      {viewingImage && (
        <div className="cc-backdrop" onClick={() => setViewingImage(null)} role="dialog" aria-modal="true" aria-label="Evidence viewer">
          <div className="cc-modal" style={{ maxWidth: 760 }} onClick={(e) => e.stopPropagation()}>
            <div className="cc-modal-header">
              <h3 className="cc-card-title">Evidence Inspection</h3>
              <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => setViewingImage(null)}>Close</button>
            </div>
            <div className="cc-modal-body" style={{ textAlign: 'center' }}>
              <img src={viewingImage} alt="Full size evidence" style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: 8 }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CivicIssuesCenter;
