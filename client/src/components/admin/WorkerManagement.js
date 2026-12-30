import React, { useState, useMemo } from 'react';
import api from '../../services/api';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  DataTable,
  FilterBar,
  SearchInput,
  Pagination,
  DetailDrawer,
  FormModal,
  EmptyState,
  Toast
} from '../ui';
import { UserCheckIcon, UsersIcon, ClipboardIcon, LayersIcon, PlusIcon, DownloadIcon } from '../ui/Icons';

const DEPARTMENTS = [
  'Roads & Infrastructure',
  'Sanitation',
  'Electrical',
  'Water Supply',
  'Drainage',
  'Public Safety',
  'Parks & Recreation',
  'Other'
];

const escapeCsv = (v) => {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

const WorkerManagement = ({
  workers = [],
  newWorker,
  setNewWorker,
  showWorkerForm,
  setShowWorkerForm,
  handleCreateWorker,
  issues = [],
  handleAssign,
  fetchWorkers
}) => {
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [dutyFilter, setDutyFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [editingWorker, setEditingWorker] = useState(null);
  const [assigningWorker, setAssigningWorker] = useState(null);
  const [assignIssueId, setAssignIssueId] = useState('');
  const [viewingWorker, setViewingWorker] = useState(null);
  const [workerTasks, setWorkerTasks] = useState([]);
  const [toast, setToast] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const filteredWorkers = useMemo(() => {
    return workers.filter((w) => {
      if (departmentFilter !== 'All' && !(w.department || '').toLowerCase().includes(departmentFilter.toLowerCase())) {
        return false;
      }
      if (dutyFilter !== 'all' && (w.dutyStatus || 'on_duty') !== dutyFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          (w.name || '').toLowerCase().includes(q) ||
          (w.email || '').toLowerCase().includes(q) ||
          (w.department || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [workers, departmentFilter, dutyFilter, searchQuery]);

  const totalPages = Math.ceil(filteredWorkers.length / pageSize) || 1;
  const safePage = Math.min(currentPage, totalPages);
  const paginatedWorkers = filteredWorkers.slice((safePage - 1) * pageSize, safePage * pageSize);

  const onDutyWorkers = workers.filter((w) => !w.dutyStatus || w.dutyStatus === 'on_duty').length;
  const activeAssignments = issues.filter((i) => i.assignedTo && ['assigned', 'in_progress'].includes(i.status)).length;
  const uniqueDepts = new Set(workers.map((w) => w.department).filter(Boolean)).size;

  const openIssuesForAssign = useMemo(
    () => issues.filter((i) => ['reported', 'verified', 'reopened'].includes(i.status)),
    [issues]
  );

  const handleExport = () => {
    const headers = ['Worker ID', 'Name', 'Department', 'Duty Status', 'Assigned Tasks', 'Active Workload', 'Overdue Tasks'];
    const rows = filteredWorkers.map((w) => [
      escapeCsv(w._id),
      escapeCsv(w.name),
      escapeCsv(w.department || 'Unassigned'),
      escapeCsv(w.dutyStatus || 'on_duty'),
      escapeCsv(w.stats?.totalTasks ?? 0),
      escapeCsv(w.stats?.activeTasks ?? 0),
      escapeCsv(w.stats?.overdueTasks ?? 0)
    ]);
    const csvContent = `${headers.join(',')}\n${rows.map((r) => r.join(',')).join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `workers_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    showToast('success', 'Workforce CSV exported.');
  };

  const handleOpenDetails = async (worker) => {
    setViewingWorker(worker);
    try {
      const res = await api.get(`/admin/workers/${worker._id}`);
      setWorkerTasks(res.data?.tasks || []);
    } catch {
      setWorkerTasks(issues.filter((i) => (i.assignedTo?._id || i.assignedTo) === worker._id));
    }
  };

  const handleUpdateWorker = async (e) => {
    e.preventDefault();
    if (!editingWorker) return;
    setSubmitting(true);
    try {
      await api.put(`/admin/workers/${editingWorker._id}`, {
        name: editingWorker.name,
        email: editingWorker.email,
        department: editingWorker.department,
        dutyStatus: editingWorker.dutyStatus
      });
      setEditingWorker(null);
      showToast('success', 'Worker record updated.');
      if (fetchWorkers) fetchWorkers();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update worker.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDutyStatusChange = async (workerId, dutyStatus) => {
    try {
      await api.patch(`/admin/workers/${workerId}/status`, { dutyStatus });
      showToast('success', `Duty status changed to ${dutyStatus.replace(/_/g, ' ')}.`);
      if (fetchWorkers) fetchWorkers();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update duty status.');
    }
  };

  const submitAssignment = async (e) => {
    e.preventDefault();
    if (!assignIssueId || !assigningWorker) return;
    setSubmitting(true);
    try {
      await handleAssign(assignIssueId, assigningWorker._id);
      showToast('success', `Assigned task to ${assigningWorker.name}.`);
      setAssigningWorker(null);
      setAssignIssueId('');
      if (fetchWorkers) fetchWorkers();
    } catch (err) {
      showToast('error', 'Assignment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Worker',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600, color: 'var(--ui-heading)' }}>{row.name}</div>
          <div className="cc-caption-text">{row.email}</div>
        </div>
      )
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => row.department || 'Unassigned'
    },
    {
      key: 'dutyStatus',
      header: 'Duty Status',
      render: (row) => (
        <select
          className="cc-select"
          style={{ width: 'auto', minHeight: 32, padding: '2px 8px', fontSize: 12 }}
          value={row.dutyStatus || 'on_duty'}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => handleDutyStatusChange(row._id, e.target.value)}
          aria-label={`Change duty status for ${row.name}`}
        >
          <option value="on_duty">On Duty</option>
          <option value="busy">Busy</option>
          <option value="off_duty">Off Duty</option>
          <option value="unavailable">Unavailable</option>
        </select>
      )
    },
    {
      key: 'assignedTasks',
      header: 'Assigned Tasks',
      render: (row) => row.stats?.totalTasks ?? 0
    },
    {
      key: 'activeWorkload',
      header: 'Active Workload',
      render: (row) => <strong>{row.stats?.activeTasks ?? 0}</strong>
    },
    {
      key: 'overdueTasks',
      header: 'Overdue Tasks',
      render: (row) => {
        const overdue = row.stats?.overdueTasks ?? 0;
        return overdue > 0 ? <span className="cc-badge danger">{overdue}</span> : <span>0</span>;
      }
    },
    {
      key: 'lastActivity',
      header: 'Last Recorded Activity',
      render: (row) => {
        const dt = row.updatedAt || row.lastLogin || row.createdAt;
        return dt ? new Date(dt).toLocaleString() : 'Unavailable';
      }
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }} onClick={(e) => e.stopPropagation()}>
          <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => setEditingWorker({ ...row })}>
            Edit
          </button>
          <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" onClick={() => { setAssigningWorker(row); setAssignIssueId(''); }}>
            Assign Task
          </button>
        </div>
      )
    }
  ];

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Worker Management"
        subtitle="Manage field personnel, duty readiness, department compatibility, and task workloads."
        icon={<UserCheckIcon size={20} />}
        actions={
          <>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={handleExport}>
              <DownloadIcon size={16} />
              <span>Export Workforce CSV</span>
            </button>
            <button type="button" className="cc-btn cc-btn-primary" onClick={() => setShowWorkerForm(!showWorkerForm)}>
              <PlusIcon size={16} />
              <span>{showWorkerForm ? 'Cancel' : 'Create Worker'}</span>
            </button>
          </>
        }
      />

      <div className="cc-kpi-grid">
        <MetricCard label="Total Workers" value={workers.length} icon={<UsersIcon size={18} />} tone="primary" />
        <MetricCard label="On-Duty Workers" value={onDutyWorkers} icon={<UserCheckIcon size={18} />} tone="success" />
        <MetricCard label="Active Assignments" value={activeAssignments} icon={<ClipboardIcon size={18} />} tone="warning" />
        <MetricCard label="Departments Covered" value={uniqueDepts} icon={<LayersIcon size={18} />} tone="primary" />
      </div>

      {showWorkerForm && (
        <div className="cc-card" style={{ marginBottom: 20 }}>
          <h3 className="cc-card-title" style={{ marginBottom: 14 }}>Register New Field Worker</h3>
          <form onSubmit={handleCreateWorker} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, alignItems: 'end' }}>
            <div>
              <label className="cc-caption-text" style={{ display: 'block', marginBottom: 4 }}>Full Name *</label>
              <input className="cc-input" required value={newWorker.name} onChange={(e) => setNewWorker({ ...newWorker, name: e.target.value })} placeholder="Full name" />
            </div>
            <div>
              <label className="cc-caption-text" style={{ display: 'block', marginBottom: 4 }}>Email *</label>
              <input className="cc-input" type="email" required value={newWorker.email} onChange={(e) => setNewWorker({ ...newWorker, email: e.target.value })} placeholder="worker@civic.gov" />
            </div>
            <div>
              <label className="cc-caption-text" style={{ display: 'block', marginBottom: 4 }}>Password *</label>
              <input className="cc-input" type="password" required minLength={6} value={newWorker.password} onChange={(e) => setNewWorker({ ...newWorker, password: e.target.value })} />
            </div>
            <div>
              <label className="cc-caption-text" style={{ display: 'block', marginBottom: 4 }}>Department *</label>
              <select className="cc-select" required value={newWorker.department || ''} onChange={(e) => setNewWorker({ ...newWorker, department: e.target.value })}>
                <option value="" disabled>Select department</option>
                {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <button type="submit" className="cc-btn cc-btn-primary">Create Worker</button>
          </form>
        </div>
      )}

      <FilterBar
        hasActiveFilters={departmentFilter !== 'All' || dutyFilter !== 'all' || Boolean(searchQuery)}
        onClear={() => { setDepartmentFilter('All'); setDutyFilter('all'); setSearchQuery(''); setCurrentPage(1); }}
      >
        <SearchInput
          value={searchQuery}
          onChange={(v) => { setSearchQuery(v); setCurrentPage(1); }}
          placeholder="Search workers by name, email, or department..."
          ariaLabel="Search workers"
        />
        <select className="cc-select" style={{ width: 'auto' }} value={departmentFilter} onChange={(e) => { setDepartmentFilter(e.target.value); setCurrentPage(1); }} aria-label="Filter by department">
          <option value="All">All Departments</option>
          {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select className="cc-select" style={{ width: 'auto' }} value={dutyFilter} onChange={(e) => { setDutyFilter(e.target.value); setCurrentPage(1); }} aria-label="Filter by duty status">
          <option value="all">All Duty Statuses</option>
          <option value="on_duty">On Duty</option>
          <option value="busy">Busy</option>
          <option value="off_duty">Off Duty</option>
          <option value="unavailable">Unavailable</option>
        </select>
      </FilterBar>

      <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
        <DataTable
          columns={columns}
          rows={paginatedWorkers}
          onRowClick={handleOpenDetails}
          emptyState={<EmptyState title="No workers match criteria" description="Adjust filters or register a new field worker." />}
        />
        <Pagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredWorkers.length}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* View Assignments Drawer */}
      <DetailDrawer
        isOpen={Boolean(viewingWorker)}
        title={viewingWorker?.name || 'Worker Assignments'}
        subtitle={viewingWorker ? `${viewingWorker.department || 'Unassigned'} • ${viewingWorker.email}` : ''}
        onClose={() => setViewingWorker(null)}
      >
        {viewingWorker && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: 'var(--ui-bg)', padding: 14, borderRadius: 10, border: '1px solid var(--ui-border)' }}>
              <div>
                <div className="cc-caption-text">Duty Availability</div>
                <StatusBadge status={viewingWorker.dutyStatus || 'on_duty'} />
              </div>
              <div>
                <div className="cc-caption-text">Capacity Limit</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{viewingWorker.capacity ?? 'Unknown'}</div>
              </div>
              <div>
                <div className="cc-caption-text">Active Workload</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{viewingWorker.stats?.activeTasks ?? 0} active task(s)</div>
              </div>
              <div>
                <div className="cc-caption-text">Recorded Skills / Dept</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{viewingWorker.department || 'Unknown'}</div>
              </div>
            </div>

            <h4 className="cc-card-title">Assigned Tasks ({workerTasks.length})</h4>
            {workerTasks.length === 0 ? (
              <EmptyState title="No assigned tasks" description="This worker has no recorded task assignments." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {workerTasks.map((t) => (
                  <div key={t._id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--ui-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className="cc-mono-id">#{String(t._id).slice(-6).toUpperCase()}</span>
                      <StatusBadge status={t.status} />
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{t.title}</div>
                    <div className="cc-caption-text">{t.locationName || t.location || 'Location Unavailable'}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </DetailDrawer>

      {/* Edit Worker Modal */}
      <FormModal isOpen={Boolean(editingWorker)} title="Edit Worker" onClose={() => setEditingWorker(null)} onSubmit={handleUpdateWorker} submitLabel="Save Worker" loading={submitting}>
        {editingWorker && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input className="cc-input" required value={editingWorker.name || ''} onChange={(e) => setEditingWorker({ ...editingWorker, name: e.target.value })} placeholder="Name" />
            <input className="cc-input" type="email" required value={editingWorker.email || ''} onChange={(e) => setEditingWorker({ ...editingWorker, email: e.target.value })} placeholder="Email" />
            <select className="cc-select" value={editingWorker.department || 'Other'} onChange={(e) => setEditingWorker({ ...editingWorker, department: e.target.value })}>
              {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select className="cc-select" value={editingWorker.dutyStatus || 'on_duty'} onChange={(e) => setEditingWorker({ ...editingWorker, dutyStatus: e.target.value })}>
              <option value="on_duty">On Duty</option>
              <option value="busy">Busy</option>
              <option value="off_duty">Off Duty</option>
              <option value="unavailable">Unavailable</option>
            </select>
          </div>
        )}
      </FormModal>

      {/* Assign Task Drawer / Modal showing actual compatibility */}
      <FormModal isOpen={Boolean(assigningWorker)} title={`Assign Task to ${assigningWorker?.name || ''}`} onClose={() => setAssigningWorker(null)} onSubmit={submitAssignment} submitLabel="Confirm Assignment" loading={submitting}>
        {assigningWorker && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, background: 'var(--ui-bg)', padding: 12, borderRadius: 8, border: '1px solid var(--ui-border)' }}>
              <div>
                <div className="cc-caption-text">Department</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{assigningWorker.department || 'Unknown'}</div>
              </div>
              <div>
                <div className="cc-caption-text">Duty Status</div>
                <StatusBadge status={assigningWorker.dutyStatus || 'on_duty'} />
              </div>
              <div>
                <div className="cc-caption-text">Active Workload</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{assigningWorker.stats?.activeTasks ?? 0} active task(s)</div>
              </div>
              <div>
                <div className="cc-caption-text">Recorded Capacity</div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{assigningWorker.capacity ?? 'Unknown'}</div>
              </div>
            </div>

            <div>
              <label className="cc-caption-text" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Select Open Issue *</label>
              <select className="cc-select" required value={assignIssueId} onChange={(e) => setAssignIssueId(e.target.value)}>
                <option value="">Choose issue...</option>
                {openIssuesForAssign.map((issue) => {
                  const deptMatch = assigningWorker.department && issue.department &&
                    (assigningWorker.department.toLowerCase().includes(issue.department.toLowerCase()) ||
                      issue.department.toLowerCase().includes(assigningWorker.department.toLowerCase()));
                  return (
                    <option key={issue._id} value={issue._id}>
                      {issue.title} [{issue.department} • {issue.priority}] {deptMatch ? '(Dept Match)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        )}
      </FormModal>
    </div>
  );
};

export default WorkerManagement;
