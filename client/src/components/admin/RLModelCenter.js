import React, { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Toast
} from '../ui';
import { CpuIcon, RefreshIcon, ShieldIcon, LayersIcon, CheckCircleIcon } from '../ui/Icons';

const TABS = [
  { id: 'health', label: 'Data Health & Readiness' },
  { id: 'dataset', label: 'Transition Dataset' },
  { id: 'specs', label: 'State & Action Specs' },
  { id: 'models', label: 'Training & Models' },
  { id: 'shadow', label: 'Evaluation & Shadow Mode' }
];

const RLModelCenter = () => {
  const [activeTab, setActiveTab] = useState('health');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const [health, setHealth] = useState(null);
  const [transitions, setTransitions] = useState([]);
  const [modelsData, setModelsData] = useState({ activeModel: null, models: [] });
  const [trainingData, setTrainingData] = useState({ isTrainingRunning: false, runs: [] });
  const [validationData, setValidationData] = useState(null);
  const [inferenceStatus, setInferenceStatus] = useState(null);
  const [issues, setIssues] = useState([]);
  const [shadowIssueId, setShadowIssueId] = useState('');
  const [shadowResult, setShadowResult] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchRLData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hRes, tRes, mRes, trRes, vRes, iRes, issRes] = await Promise.all([
        api.get('/admin/rl/health'),
        api.get('/admin/rl/transitions').catch(() => ({ data: { transitions: [] } })),
        api.get('/admin/rl/model').catch(() => ({ data: { activeModel: null, models: [] } })),
        api.get('/admin/rl/training').catch(() => ({ data: { isTrainingRunning: false, runs: [] } })),
        api.get('/admin/rl/validation').catch(() => ({ data: null })),
        api.get('/admin/rl/inference').catch(() => ({ data: null })),
        api.get('/issues').catch(() => ({ data: [] }))
      ]);

      setHealth(hRes.data);
      setTransitions(tRes.data?.transitions || []);
      setModelsData(mRes.data || { activeModel: null, models: [] });
      setTrainingData(trRes.data || { isTrainingRunning: false, runs: [] });
      setValidationData(vRes.data || null);
      setInferenceStatus(iRes.data || null);
      const issList = Array.isArray(issRes.data) ? issRes.data : [];
      setIssues(issList);
      if (issList.length > 0 && !shadowIssueId) {
        setShadowIssueId(issList[0]._id);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load RL Model Center.');
    } finally {
      setLoading(false);
    }
  }, [shadowIssueId]);

  useEffect(() => {
    fetchRLData();
  }, [fetchRLData]);

  const handleTrainProduction = async () => {
    if (!health?.trainingAllowed) {
      showToast('error', 'Production training is blocked by the readiness gate.');
      return;
    }
    setActionBusy(true);
    try {
      const res = await api.post('/admin/rl/train', { mode: 'production' });
      showToast('success', res.data?.message || 'Production DQN training started.');
      fetchRLData();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Training rejected by readiness gate.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleShadowComparison = async () => {
    if (!shadowIssueId) return;
    setActionBusy(true);
    try {
      const res = await api.post('/admin/rl/shadow-recommendation', { issueId: shadowIssueId });
      setShadowResult(res.data);
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Shadow recommendation failed.');
    } finally {
      setActionBusy(false);
    }
  };

  if (loading && !health) {
    return (
      <div>
        <PageHeader title="RL Model Center" subtitle="Reinforcement Learning dataset health, DQN training safety gates, and offline evaluation." icon={<CpuIcon size={20} />} aiAccent />
        <LoadingSkeleton rows={4} height={90} />
      </div>
    );
  }

  if (error && !health) {
    return (
      <div>
        <PageHeader title="RL Model Center" subtitle="Reinforcement Learning dataset health, DQN training safety gates, and offline evaluation." icon={<CpuIcon size={20} />} aiAccent />
        <ErrorState message={error} onRetry={fetchRLData} />
      </div>
    );
  }

  const report = health?.dataHealthReport || {};
  const readinessReasons = report?.reasons || [];

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="RL Model Center"
        subtitle="Offline DQN dataset readiness, transition integrity, training governance, and read-only shadow evaluation."
        icon={<CpuIcon size={20} />}
        aiAccent
        actions={
          <>
            <StatusBadge status={report.readiness || health?.status || 'INSUFFICIENT_DATA'} />
            <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchRLData} disabled={loading}>
              <RefreshIcon size={16} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      <div className="cc-kpi-grid">
        <MetricCard label="Readiness Status" value={report.readiness || health?.status || 'Unavailable'} icon={<ShieldIcon size={18} />} tone={health?.trainingAllowed ? 'success' : 'warning'} />
        <MetricCard label="Eligible Transitions" value={`${health?.trainingEligibleTransitions ?? 0} / ${health?.requiredTransitions ?? 50}`} subtitle="Minimum governance threshold enforced" icon={<LayersIcon size={18} />} tone="primary" />
        <MetricCard label="Production Model" value={modelsData.activeModel?.modelVersion || 'NOT_TRAINED'} subtitle={modelsData.activeModel ? 'Validated' : 'No validated production model'} icon={<CpuIcon size={18} />} tone="ai" />
        <MetricCard label="Inference Gate" value={inferenceStatus?.inferenceAllowed ? 'Enabled' : 'Blocked'} icon={<CheckCircleIcon size={18} />} tone={inferenceStatus?.inferenceAllowed ? 'success' : 'danger'} />
      </div>

      <div className="cc-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={`cc-tab ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DATA HEALTH */}
      {activeTab === 'health' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-card" style={{ borderLeft: `4px solid ${health?.trainingAllowed ? 'var(--ui-success)' : 'var(--ui-warning)'}` }}>
            <h3 className="cc-card-title" style={{ marginBottom: 8 }}>
              Production Training Gate: {report.readiness || health?.status}
            </h3>
            {readinessReasons.length === 0 ? (
              <p className="cc-body-text" style={{ margin: 0 }}>All dataset readiness checks passed.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ui-text)' }}>
                {readinessReasons.map((r, idx) => <li key={idx} style={{ marginBottom: 4 }}>{r}</li>)}
              </ul>
            )}
          </div>

          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 10 }}>Leakage & Quality Summary</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div style={{ padding: 12, background: 'var(--ui-bg)', borderRadius: 8 }}>
                <div className="cc-caption-text">Total Intervention Records</div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{report.summary?.totalRecords ?? 0}</div>
              </div>
              <div style={{ padding: 12, background: 'var(--ui-bg)', borderRadius: 8 }}>
                <div className="cc-caption-text">Live Data Evaluated</div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{report.summary?.liveDataRecords ?? 0}</div>
              </div>
              <div style={{ padding: 12, background: 'var(--ui-bg)', borderRadius: 8 }}>
                <div className="cc-caption-text">Required Minimum Threshold</div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{health?.requiredTransitions ?? 50}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TRANSITION DATASET */}
      {activeTab === 'dataset' && (
        <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
            <h3 className="cc-card-title">Evaluated Transition Records ({transitions.length})</h3>
          </div>
          <DataTable
            columns={[
              { key: 'id', header: 'ID', render: (r) => <span className="cc-mono-id">#{String(r.id).slice(-6).toUpperCase()}</span> },
              { key: 'category', header: 'Category' },
              { key: 'interventionType', header: 'Action' },
              { key: 'evaluationSource', header: 'Source' },
              { key: 'trainingEligible', header: 'Eligible', render: (r) => <StatusBadge status={r.trainingEligible ? 'active' : 'off_duty'} /> },
              { key: 'reward', header: 'Reward', render: (r) => (r.reward?.value != null ? r.reward.value : 'N/A') }
            ]}
            rows={transitions}
            emptyState={<EmptyState title="No evaluated transitions" description="Complete live intervention evaluations to build the RL transition dataset." />}
          />
        </div>
      )}

      {/* TAB 3: STATE & ACTION SPECS */}
      {activeTab === 'specs' && (
        <div className="cc-card">
          <h3 className="cc-card-title" style={{ marginBottom: 10 }}>MDP State & Action Specifications</h3>
          <p className="cc-support-text">
            State features are strictly pre-action observable municipal indicators audited against data leakage.
          </p>
          <DataTable
            keyField="name"
            columns={[
              { key: 'name', header: 'Feature Name' },
              { key: 'source', header: 'Verified Source' },
              { key: 'preAction', header: 'Pre-Action Safe', render: (r) => (r.preAction ? 'Yes' : 'No') },
              { key: 'leaked', header: 'Leakage Detected', render: (r) => (r.leaked ? 'Yes' : 'No') }
            ]}
            rows={report.leakageAudit || []}
            emptyState={<EmptyState title="Feature specification unavailable" description="Run RL health evaluation to inspect feature audit." />}
          />
        </div>
      )}

      {/* TAB 4: TRAINING HISTORY & MODELS */}
      {activeTab === 'models' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-card">
            <div className="cc-card-header">
              <div>
                <h3 className="cc-card-title">DQN Production Training Control</h3>
                <div className="cc-caption-text">
                  {health?.trainingAllowed
                    ? 'Dataset meets production safety requirements.'
                    : `Blocked: Requires at least ${health?.requiredTransitions ?? 50} eligible transitions and diversity checks.`}
                </div>
              </div>
              <button
                type="button"
                className="cc-btn cc-btn-primary"
                disabled={!health?.trainingAllowed || trainingData.isTrainingRunning || actionBusy}
                onClick={handleTrainProduction}
              >
                {trainingData.isTrainingRunning ? 'Training Running...' : 'Start Production DQN Training'}
              </button>
            </div>
          </div>

          <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
              <h3 className="cc-card-title">Registered RL Models ({(modelsData.models || []).length})</h3>
            </div>
            <DataTable
              columns={[
                { key: 'modelVersion', header: 'Version' },
                { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                { key: 'createdAt', header: 'Created', render: (r) => new Date(r.createdAt).toLocaleString() }
              ]}
              rows={modelsData.models || []}
              emptyState={<EmptyState title="No RL models trained" description="Models appear after a valid training run completes." />}
            />
          </div>
        </div>
      )}

      {/* TAB 5: EVALUATION & SHADOW MODE */}
      {activeTab === 'shadow' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 8 }}>Offline Policy Evaluation</h3>
            <p className="cc-body-text">
              Status: <strong>{validationData?.status || 'NOT_TRAINED'}</strong> — {validationData?.message || 'Evaluated offline metrics appear when a model exists.'}
            </p>
          </div>

          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 10 }}>Shadow Mode Comparison (Read-Only)</h3>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              <select className="cc-select" style={{ flex: 1, minWidth: 240 }} value={shadowIssueId} onChange={(e) => setShadowIssueId(e.target.value)}>
                {issues.map((i) => <option key={i._id} value={i._id}>{i.title} ({i.department})</option>)}
              </select>
              <button type="button" className="cc-btn cc-btn-ai" disabled={!shadowIssueId || actionBusy} onClick={handleShadowComparison}>
                Run Read-Only Shadow Check
              </button>
            </div>
            {shadowResult && (
              <div style={{ padding: 14, borderRadius: 10, background: 'var(--ui-bg)', border: '1px solid var(--ui-border)', fontSize: 13 }}>
                <div><strong>Mode:</strong> {shadowResult.mode} (Does NOT execute or affect live records)</div>
                <div><strong>DQN Available:</strong> {shadowResult.dqn?.available ? 'Yes' : `No (${shadowResult.dqn?.reason || 'UNAVAILABLE'})`}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default RLModelCenter;
