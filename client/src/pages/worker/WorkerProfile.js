import React, { useState, useEffect, useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';
import api from '../../services/api';
import { PageHeader, MetricCard, StatusBadge, Toast } from '../../components/ui';
import { UserIcon, ClipboardIcon, CheckCircleIcon, ClockIcon, ShieldIcon } from '../../components/ui/Icons';

const getInitials = (name) => {
    const clean = (name || '').trim();
    if (!clean) return 'FW';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase();
};

const WorkerProfile = () => {
    const { user, updateUser } = useContext(AuthContext);

    const [profileForm, setProfileForm] = useState({
        name: '',
        phone: '',
        city: ''
    });
    const [initialProfile, setInitialProfile] = useState({ name: '', phone: '', city: '' });
    const [savingProfile, setSavingProfile] = useState(false);

    const [pwdForm, setPwdForm] = useState({
        currentPassword: '',
        newPassword: '',
        confirmNewPassword: ''
    });
    const [savingPwd, setSavingPwd] = useState(false);

    const [workStats, setWorkStats] = useState({ total: 0, completed: 0, active: 0 });
    const [toast, setToast] = useState(null);

    useEffect(() => {
        if (user) {
            const next = {
                name: user.name || '',
                phone: user.phone || '',
                city: user.city || ''
            };
            setProfileForm(next);
            setInitialProfile(next);
        }
    }, [user]);

    useEffect(() => {
        let active = true;
        api.get('/worker/assigned')
            .then((res) => {
                if (!active) return;
                const list = Array.isArray(res?.data) ? res.data : [];
                const completed = list.filter((i) => i.status === 'resolved' || i.status === 'closed').length;
                setWorkStats({
                    total: list.length,
                    completed,
                    active: list.length - completed
                });
            })
            .catch(() => {
                // Keep zeroed counts if unavailable
            });
        return () => { active = false; };
    }, []);

    const handleSaveProfile = async (e) => {
        e.preventDefault();
        if (!profileForm.name.trim()) {
            setToast({ type: 'error', message: 'Full name is required.' });
            return;
        }
        setSavingProfile(true);
        try {
            const res = await api.patch('/users/me', {
                name: profileForm.name.trim(),
                phone: profileForm.phone.trim(),
                city: profileForm.city.trim()
            });
            const updatedUser = res?.data?.user;
            if (updatedUser) {
                updateUser(updatedUser);
                const synced = {
                    name: updatedUser.name || '',
                    phone: updatedUser.phone || '',
                    city: updatedUser.city || ''
                };
                setProfileForm(synced);
                setInitialProfile(synced);
            }
            setToast({ type: 'success', message: res?.data?.message || 'Profile updated successfully.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Failed to update profile.' });
        } finally {
            setSavingProfile(false);
        }
    };

    const handleCancelProfile = () => {
        setProfileForm(initialProfile);
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (!pwdForm.currentPassword || !pwdForm.newPassword) {
            setToast({ type: 'error', message: 'Enter your current and new password.' });
            return;
        }
        if (pwdForm.newPassword.length < 6) {
            setToast({ type: 'error', message: 'New password must be at least 6 characters.' });
            return;
        }
        if (pwdForm.newPassword !== pwdForm.confirmNewPassword) {
            setToast({ type: 'error', message: 'New passwords do not match.' });
            return;
        }

        setSavingPwd(true);
        try {
            const res = await api.post('/users/me/change-password', pwdForm);
            setPwdForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
            setToast({ type: 'success', message: res?.data?.message || 'Password updated successfully.' });
        } catch (err) {
            setToast({ type: 'error', message: err?.response?.data?.message || 'Unable to change password.' });
        } finally {
            setSavingPwd(false);
        }
    };

    const initials = getInitials(profileForm.name || user?.name || user?.username);
    const joinedDate = user?.createdAt
        ? new Date(user.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
        : 'Unavailable';
    const isDirty = profileForm.name !== initialProfile.name || profileForm.phone !== initialProfile.phone || profileForm.city !== initialProfile.city;

    return (
        <div className="cc-page">
            <Toast toast={toast} onDismiss={() => setToast(null)} />

            <PageHeader
                title="My Worker Profile"
                subtitle="Verified municipal identity, field workload statistics, and security controls"
                icon={<UserIcon size={20} />}
            />

            <section className="cc-metrics-grid">
                <MetricCard label="Total Assigned" value={workStats.total} subtitle="All recorded assignments" icon={<ClipboardIcon size={18} />} tone="primary" />
                <MetricCard label="Active Tasks" value={workStats.active} subtitle="Assigned or in progress" icon={<ClockIcon size={18} />} tone="warning" />
                <MetricCard label="Completed Tasks" value={workStats.completed} subtitle="Verified resolutions" icon={<CheckCircleIcon size={18} />} tone="success" />
            </section>

            <div className="cc-grid-main">
                {/* Identity Summary Card */}
                <section className="cc-card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <div
                            style={{
                                width: 68,
                                height: 68,
                                borderRadius: '50%',
                                background: 'var(--cc-primary)',
                                color: '#FFFFFF',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 22,
                                fontWeight: 700,
                                flexShrink: 0
                            }}
                        >
                            {initials}
                        </div>
                        <div style={{ minWidth: 0 }}>
                            <h2 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 700, color: 'var(--cc-text-heading)' }}>
                                {user?.name || 'Field Worker'}
                            </h2>
                            <div style={{ fontSize: 13, color: 'var(--cc-text-secondary)', marginBottom: 6 }}>
                                {user?.department || 'Department not recorded'}
                            </div>
                            <StatusBadge status={user?.dutyStatus || 'on_duty'} />
                        </div>
                    </div>

                    <div style={{ borderTop: '1px solid var(--cc-border)', paddingTop: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13 }}>
                        <div>
                            <div style={{ color: 'var(--cc-text-muted)', fontSize: 12 }}>Account ID</div>
                            <div style={{ fontWeight: 600 }}>{user?._id ? `#${String(user._id).slice(-6).toUpperCase()}` : 'Unavailable'}</div>
                        </div>
                        <div>
                            <div style={{ color: 'var(--cc-text-muted)', fontSize: 12 }}>Joined</div>
                            <div style={{ fontWeight: 600 }}>{joinedDate}</div>
                        </div>
                        <div>
                            <div style={{ color: 'var(--cc-text-muted)', fontSize: 12 }}>Role</div>
                            <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{user?.role || 'worker'}</div>
                        </div>
                        <div>
                            <div style={{ color: 'var(--cc-text-muted)', fontSize: 12 }}>Email</div>
                            <div style={{ fontWeight: 600, wordBreak: 'break-all' }}>{user?.email || 'Unavailable'}</div>
                        </div>
                    </div>
                </section>

                {/* Forms Column */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <form className="cc-card" onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <h3 className="cc-card-title">Personal Details</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                            <div>
                                <label htmlFor="wp-name" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Full Name</label>
                                <input
                                    id="wp-name"
                                    type="text"
                                    className="cc-input"
                                    value={profileForm.name}
                                    onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="wp-email" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Email Address (Read-only)</label>
                                <input
                                    id="wp-email"
                                    type="email"
                                    className="cc-input"
                                    value={user?.email || ''}
                                    disabled
                                />
                            </div>
                            <div>
                                <label htmlFor="wp-phone" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Phone Number</label>
                                <input
                                    id="wp-phone"
                                    type="tel"
                                    className="cc-input"
                                    placeholder="Enter contact number"
                                    value={profileForm.phone}
                                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                                />
                            </div>
                            <div>
                                <label htmlFor="wp-city" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Service City / Zone</label>
                                <input
                                    id="wp-city"
                                    type="text"
                                    className="cc-input"
                                    placeholder="e.g., Bengaluru"
                                    value={profileForm.city}
                                    onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))}
                                />
                            </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                            <button type="button" className="cc-btn cc-btn-secondary" onClick={handleCancelProfile} disabled={!isDirty || savingProfile}>
                                Cancel
                            </button>
                            <button type="submit" className="cc-btn cc-btn-primary" disabled={!isDirty || savingProfile}>
                                {savingProfile ? 'Saving...' : 'Save Changes'}
                            </button>
                        </div>
                    </form>

                    <form className="cc-card" onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <ShieldIcon size={18} />
                            <h3 className="cc-card-title" style={{ margin: 0 }}>Account Security & Password</h3>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                            <div>
                                <label htmlFor="wp-cur-pwd" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Current Password</label>
                                <input
                                    id="wp-cur-pwd"
                                    type="password"
                                    className="cc-input"
                                    value={pwdForm.currentPassword}
                                    onChange={(e) => setPwdForm((p) => ({ ...p, currentPassword: e.target.value }))}
                                    autoComplete="current-password"
                                />
                            </div>
                            <div>
                                <label htmlFor="wp-new-pwd" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>New Password</label>
                                <input
                                    id="wp-new-pwd"
                                    type="password"
                                    className="cc-input"
                                    value={pwdForm.newPassword}
                                    onChange={(e) => setPwdForm((p) => ({ ...p, newPassword: e.target.value }))}
                                    autoComplete="new-password"
                                />
                            </div>
                            <div>
                                <label htmlFor="wp-conf-pwd" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Confirm New Password</label>
                                <input
                                    id="wp-conf-pwd"
                                    type="password"
                                    className="cc-input"
                                    value={pwdForm.confirmNewPassword}
                                    onChange={(e) => setPwdForm((p) => ({ ...p, confirmNewPassword: e.target.value }))}
                                    autoComplete="new-password"
                                />
                            </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                            <button type="submit" className="cc-btn cc-btn-primary" disabled={savingPwd}>
                                {savingPwd ? 'Updating...' : 'Update Password'}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
};

export default WorkerProfile;
