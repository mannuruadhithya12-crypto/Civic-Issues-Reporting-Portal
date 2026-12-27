import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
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
  ConfirmDialog,
  Timeline,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Toast
} from '../ui';
import { UsersIcon, UserCheckIcon, PlusIcon, RefreshIcon, ClipboardIcon, MessageSquareIcon } from '../ui/Icons';

const AdminCitizensCenter = () => {
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [selectedCitizen, setSelectedCitizen] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeDetailsTab, setActiveDetailsTab] = useState('overview');
  const [toast, setToast] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [areaFilter, setAreaFilter] = useState('all');
  const [joinedDateFilter, setJoinedDateFilter] = useState('all');
  const [sortOption, setSortOption] = useState('newest');
  const [currentPage, setCurrentPage] = useState(1);

  // Modals & Confirmations
  const [modalType, setModalType] = useState(null); // 'add' | 'edit' | 'message' | 'suspend'
  const [formData, setFormData] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchSummary = useCallback(async (isManual = false, selectId = null) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        search: searchQuery.trim(),
        status: statusFilter,
        area: areaFilter,
        joinedDate: joinedDateFilter,
        sort: sortOption,
        page: currentPage,
        limit: 10
      });
      if (selectId) params.set('selectedId', selectId);

      const res = await api.get(`/admin/citizens/summary?${params.toString()}`);
      if (res.data?.data) {
        setData(res.data.data);
        if (selectId && res.data.data.selectedCitizen) {
          setSelectedCitizen(res.data.data.selectedCitizen);
        }
      }
    } catch (err) {
      console.error('Error fetching citizens:', err);
      setError(err.response?.data?.message || 'Unable to load citizen directory.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [searchQuery, statusFilter, areaFilter, joinedDateFilter, sortOption, currentPage]);

  useEffect(() => {
    fetchSummary(false);
  }, [fetchSummary]);

  const handleSelectCitizen = async (citizen) => {
    setSelectedCitizen(citizen);
    setActiveDetailsTab('overview');
    setDrawerOpen(true);
    await fetchSummary(true, citizen._id);
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/admin/citizens/create', formData);
      setModalType(null);
      setFormData({});
      showToast('success', 'Citizen account created and audited.');
      fetchSummary(true);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to create citizen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCitizen) return;
    setSubmitting(true);
    try {
      await api.patch(`/admin/citizens/${selectedCitizen._id}/update`, formData);
      setModalType(null);
      showToast('success', 'Citizen profile updated.');
      fetchSummary(true, selectedCitizen._id);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update citizen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (targetStatus) => {
    if (!selectedCitizen) return;
    setSubmitting(true);
    try {
      await api.patch(`/admin/citizens/${selectedCitizen._id}/status`, {
        status: targetStatus,
        reason: formData.reason || 'Administrative review'
      });
      setModalType(null);
      setFormData({});
      showToast('success', `Citizen status updated to ${targetStatus}.`);
      fetchSummary(true, selectedCitizen._id);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to update citizen status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMessageSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCitizen) return;
    setSubmitting(true);
    try {
      await api.post(`/admin/citizens/${selectedCitizen._id}/message`, formData);
      setModalType(null);
      setFormData({});
      showToast('success', `Notification sent to ${selectedCitizen.name}.`);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  const hasFilters = Boolean(searchQuery || statusFilter !== 'all' || areaFilter !== 'all' || joinedDateFilter !== 'all');

  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setAreaFilter('all');
    setJoinedDateFilter('all');
    setSortOption('newest');
    setCurrentPage(1);
  };

  const kpis = data?.kpis || {};
  const citizens = data?.citizens || [];
  const pagination = data?.pagination || { totalItems: 0, totalPages: 1, currentPage: 1 };

  const columns = [
    {
      key: 'citizenId',
      header: 'ID',
      render: (row) => <span className="cc-mono-id">{row.citizenId}</span>
    },
    {
      key: 'name',
      header: 'Citizen',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600, color: 'var(--ui-heading)' }}>{row.name}</div>
          <div className="cc-caption-text">{row.email}</div>
        </div>
      )
    },
    {
      key: 'location',
      header: 'Area',
      render: (row) => row.locationFormatted || 'Location Unavailable'
    },
    {
      key: 'reportsCount',
      header: 'Reports',
      render: (row) => <strong>{row.reportsCount ?? 0}</strong>
    },
    {
      key: 'status',
      header: 'Account Status',
      render: (row) => <StatusBadge status={row.status || 'active'} />
    },
    {
      key: 'createdAt',
      header: 'Registered',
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
          onClick={(e) => { e.stopPropagation(); handleSelectCitizen(row); }}
        >
          Details
        </button>
      )
    }
  ];

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Citizens Directory"
        subtitle="Manage registered citizen accounts, civic reports, and administrative communications."
        icon={<UsersIcon size={20} />}
        actions={
          <>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={() => fetchSummary(true)} disabled={refreshing}>
              <RefreshIcon size={16} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              className="cc-btn cc-btn-primary"
              onClick={() => { setFormData({}); setModalType('add'); }}
            >
              <PlusIcon size={16} />
              <span>Add Citizen</span>
            </button>
          </>
        }
      />

      <div className="cc-kpi-grid">
        <MetricCard label="Total Citizens" value={kpis.totalCitizens?.count ?? 0} icon={<UsersIcon size={18} />} tone="primary" />
        <MetricCard label="Active Accounts" value={kpis.activeCitizens?.count ?? 0} icon={<UserCheckIcon size={18} />} tone="success" />
        <MetricCard label="New (30 Days)" value={kpis.newRegistrations?.count ?? 0} icon={<PlusIcon size={18} />} tone="primary" />
        <MetricCard label="Reports (30 Days)" value={kpis.recentReports?.count ?? 0} icon={<ClipboardIcon size={18} />} tone="warning" />
        <MetricCard label="Total Comments" value={kpis.totalComments?.count ?? 0} icon={<MessageSquareIcon size={18} />} tone="ai" />
      </div>

      <FilterBar onClear={clearFilters} hasActiveFilters={hasFilters}>
        <SearchInput
          value={searchQuery}
          onChange={(v) => { setSearchQuery(v); setCurrentPage(1); }}
          placeholder="Search citizens by name, email, or area..."
          ariaLabel="Search citizens"
        />
        <select className="cc-select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }} aria-label="Filter by account status">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="deactivated">Deactivated</option>
        </select>
        <select className="cc-select" style={{ width: 'auto' }} value={joinedDateFilter} onChange={(e) => { setJoinedDateFilter(e.target.value); setCurrentPage(1); }} aria-label="Filter by registration period">
          <option value="all">All Registration Dates</option>
          <option value="today">Today</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>
        <select className="cc-select" style={{ width: 'auto' }} value={sortOption} onChange={(e) => setSortOption(e.target.value)} aria-label="Sort citizens">
          <option value="newest">Newest Registered</option>
          <option value="oldest">Oldest Registered</option>
          <option value="name_asc">Name (A-Z)</option>
          <option value="most_reports">Most Reports</option>
        </select>
      </FilterBar>

      {loading && !data ? (
        <LoadingSkeleton rows={4} height={64} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={() => fetchSummary(false)} />
      ) : (
        <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
          <DataTable
            columns={columns}
            rows={citizens}
            onRowClick={handleSelectCitizen}
            emptyState={
              <EmptyState
                title="No citizens found"
                description="No citizen accounts match the selected filters."
                action={hasFilters ? <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={clearFilters}>Clear Filters</button> : null}
              />
            }
          />
          <Pagination
            currentPage={pagination.currentPage || 1}
            totalPages={pagination.totalPages || 1}
            totalItems={pagination.totalItems || 0}
            pageSize={10}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* Citizen Details Drawer */}
      <DetailDrawer
        isOpen={drawerOpen && Boolean(selectedCitizen)}
        title={selectedCitizen?.name || 'Citizen Details'}
        subtitle={selectedCitizen ? `${selectedCitizen.citizenId} • ${selectedCitizen.email}` : ''}
        onClose={() => setDrawerOpen(false)}
        footer={
          selectedCitizen && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', width: '100%' }}>
              <button
                type="button"
                className="cc-btn cc-btn-secondary cc-btn-sm"
                onClick={() => {
                  setFormData({ name: selectedCitizen.name, phone: selectedCitizen.phone || '', city: selectedCitizen.city || '' });
                  setModalType('edit');
                }}
              >
                Edit Profile
              </button>
              <button
                type="button"
                className="cc-btn cc-btn-secondary cc-btn-sm"
                onClick={() => { setFormData({ title: '', message: '' }); setModalType('message'); }}
              >
                Send Notification
              </button>
              {selectedCitizen.status === 'suspended' ? (
                <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" onClick={() => handleStatusChange('active')} disabled={submitting}>
                  Reactivate Account
                </button>
              ) : (
                <button
                  type="button"
                  className="cc-btn cc-btn-danger cc-btn-sm"
                  onClick={() => { setFormData({ reason: '' }); setModalType('suspend'); }}
                >
                  Suspend Account
                </button>
              )}
            </div>
          )
        }
      >
        {selectedCitizen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <StatusBadge status={selectedCitizen.status || 'active'} />
              <span className="cc-caption-text">
                Joined: {selectedCitizen.createdAt ? new Date(selectedCitizen.createdAt).toLocaleDateString() : 'Unknown'}
              </span>
            </div>

            <div className="cc-tabs" style={{ marginBottom: 4 }}>
              {[
                { id: 'overview', label: 'Profile' },
                { id: 'reports', label: `Reports (${selectedCitizen.reportsCount ?? 0})` },
                { id: 'activity', label: 'Activity' }
              ].map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  className={`cc-tab ${activeDetailsTab === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveDetailsTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeDetailsTab === 'overview' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: 'var(--ui-bg)', padding: 14, borderRadius: 10, border: '1px solid var(--ui-border)' }}>
                <div>
                  <div className="cc-caption-text">Email</div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{selectedCitizen.email}</div>
                </div>
                <div>
                  <div className="cc-caption-text">Phone</div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{selectedCitizen.phone || 'Not provided'}</div>
                </div>
                <div>
                  <div className="cc-caption-text">Area / City</div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{selectedCitizen.locationFormatted || 'Unavailable'}</div>
                </div>
                <div>
                  <div className="cc-caption-text">Reports & Comments</div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {selectedCitizen.reportsCount ?? 0} reports • {selectedCitizen.commentsCount ?? 0} comments
                  </div>
                </div>
              </div>
            )}

            {activeDetailsTab === 'reports' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(!selectedCitizen.recentIssues || selectedCitizen.recentIssues.length === 0) ? (
                  <EmptyState title="No reported issues" description="This citizen has not submitted civic reports." />
                ) : (
                  selectedCitizen.recentIssues.map((issue) => (
                    <div
                      key={issue.issueId}
                      onClick={() => navigate(`/admin/civic?highlight=${issue.issueId}`)}
                      style={{ padding: 12, borderRadius: 8, border: '1px solid var(--ui-border)', cursor: 'pointer' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span className="cc-mono-id">{issue.customId}</span>
                        <StatusBadge status={issue.status} />
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{issue.title}</div>
                      <div className="cc-caption-text">{issue.date}</div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeDetailsTab === 'activity' && (
              <Timeline items={selectedCitizen.recentActivity || []} />
            )}
          </div>
        )}
      </DetailDrawer>

      {/* Add Citizen Modal */}
      <FormModal isOpen={modalType === 'add'} title="Register Citizen Account" onClose={() => setModalType(null)} onSubmit={handleAddSubmit} submitLabel="Create Citizen" loading={submitting}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input className="cc-input" placeholder="Full Name *" required value={formData.name || ''} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
          <input className="cc-input" type="email" placeholder="Email Address *" required value={formData.email || ''} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />
          <input className="cc-input" type="password" placeholder="Temporary Password *" required minLength={6} value={formData.password || ''} onChange={(e) => setFormData({ ...formData, password: e.target.value })} />
          <input className="cc-input" placeholder="Area / City" value={formData.city || ''} onChange={(e) => setFormData({ ...formData, city: e.target.value })} />
          <input className="cc-input" placeholder="Phone Number (Optional)" value={formData.phone || ''} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} />
        </div>
      </FormModal>

      {/* Edit Citizen Modal */}
      <FormModal isOpen={modalType === 'edit'} title="Edit Citizen Profile" onClose={() => setModalType(null)} onSubmit={handleEditSubmit} submitLabel="Save Profile" loading={submitting}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input className="cc-input" placeholder="Full Name *" required value={formData.name || ''} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
          <input className="cc-input" placeholder="Area / City" value={formData.city || ''} onChange={(e) => setFormData({ ...formData, city: e.target.value })} />
          <input className="cc-input" placeholder="Phone Number" value={formData.phone || ''} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} />
        </div>
      </FormModal>

      {/* Send Message Modal */}
      <FormModal isOpen={modalType === 'message'} title={`Message ${selectedCitizen?.name || ''}`} onClose={() => setModalType(null)} onSubmit={handleMessageSubmit} submitLabel="Send Message" loading={submitting}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input className="cc-input" placeholder="Subject *" required value={formData.title || ''} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
          <textarea className="cc-textarea" rows={4} placeholder="Message content *" required value={formData.message || ''} onChange={(e) => setFormData({ ...formData, message: e.target.value })} />
        </div>
      </FormModal>

      {/* Suspend Account Confirmation */}
      <ConfirmDialog
        isOpen={modalType === 'suspend'}
        title="Suspend Citizen Account"
        message={`Are you sure you want to suspend ${selectedCitizen?.name}? This action will be recorded in the administrative audit log.`}
        confirmLabel="Suspend Account"
        danger
        loading={submitting}
        onConfirm={() => handleStatusChange('suspended')}
        onCancel={() => setModalType(null)}
      />
    </div>
  );
};

export default AdminCitizensCenter;
