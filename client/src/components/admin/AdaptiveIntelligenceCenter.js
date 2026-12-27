import React, { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  DataTable,
  FormModal,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Toast
} from '../ui';
import { LayersIcon, RefreshIcon, ShieldIcon, CpuIcon, PlusIcon } from '../ui/Icons';

const TABS = [
  { id: 'state', label: 'Civic State & Strategies' },
  { id: 'safety', label: 'Safety Constraints' },
  { id: 'champion', label: 'Champion / Challenger' },
  { id: 'governance', label: 'Policy Governance' },
  { id: 'history', label: 'Evidence & Decision History' }
];

const AdaptiveIntelligenceCenter = () => {
  const [activeTab, setActiveTab] = useState('state');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const [civicState, setCivicState] = useState(null);
  const [strategies, setStrategies] = useState([]);
  const [safety, setSafety] = useState(null);
  const [championChallenger, setChampionChallenger] = useState(null);
  const [policies, setPolicies] = useState([]);
  const [decisions, setDecisions] = useState([]);
  const [evidence, setEvidence] = useState([]);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [policyForm, setPolicyForm] = useState({ policyId: '', strategyId: 'DETERMINISTIC', policyVersion: '1.0.0' });
  const [busy, setBusy] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAdaptive = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [stRes, stratRes, safeRes, ccRes, polRes, decRes, evRes] = await Promise.all([
        api.get('/admin/adaptive/state'),
        api.get('/admin/adaptive/strategies').catch(() => ({ data: { strategies: [] } })),
        api.get('/admin/adaptive/safety').catch(() => ({ data: null })),
        api.get('/admin/adaptive/champion-challenger').catch(() => ({ data: null })),
        api.get('/admin/adaptive/policies').catch(() => ({ data: { policies: [] } })),
        api.get('/admin/adaptive/decisions').catch(() => ({ data: { decisions: [] } })),
        api.get('/admin/adaptive/evidence').catch(() => ({ data: { evidence: [] } }))
      ]);

      setCivicState(stRes.data?.state || null);
      setStrategies(stratRes.data?.strategies || []);
      setSafety(safeRes.data || null);
      setChampionChallenger(ccRes.data || null);
      setPolicies(polRes.data?.policies || []);
      setDecisions(decRes.data?.decisions || []);
      setEvidence(evRes.data?.evidence || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load Adaptive Intelligence.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdaptive();
  }, [fetchAdaptive]);

  const handleCreatePolicy = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/admin/adaptive/policies', policyForm);
      setCreateModalOpen(false);
      setPolicyForm({ policyId: '', strategyId: 'DETERMINISTIC', policyVersion: '1.0.0' });
      showToast('success', 'Draft policy created.');
      fetchAdaptive();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to create policy.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransitionPolicy = async (policyId, action) => {
    setBusy(true);
    try {
      await api.post(`/admin/adaptive/policies/${policyId}/${action}`);
      showToast('success', `Policy ${action} completed.`);
      fetchAdaptive();
    } catch (err) {
      showToast('error', err.response?.data?.message || `Policy ${action} blocked by governance check.`);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !civicState) {
    return (
      <div>
        <PageHeader title="Adaptive Intelligence" subtitle="Policy governance, champion/challenger shadow evaluation, and safety constraints." icon={<LayersIcon size={20} />} aiAccent />
        <LoadingSkeleton rows={4} height={90} />
      </div>
    );
  }

  if (error && !civicState) {
    return (
      <div>
        <PageHeader title="Adaptive Intelligence" subtitle="Policy governance, champion/challenger shadow evaluation, and safety constraints." icon={<LayersIcon size={20} />} aiAccent />
        <ErrorState message={error} onRetry={fetchAdaptive} />
      </div>
    );
  }

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Adaptive Intelligence & Governance"
        subtitle="Advisory decision strategies with mandatory safety constraints, shadow isolation, and human policy governance."
        icon={<LayersIcon size={20} />}
        aiAccent
        actions={
          <>
            <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchAdaptive} disabled={loading}>
              <RefreshIcon size={16} />
              <span>Refresh</span>
            </button>
            <button type="button" className="cc-btn cc-btn-primary" onClick={() => setCreateModalOpen(true)}>
              <PlusIcon size={16} />
              <span>Draft Policy</span>
            </button>
          </>
        }
      />

      <div className="cc-kpi-grid">
        <MetricCard label="Open Civic Load" value={civicState?.openIssues ?? 0} icon={<LayersIcon size={18} />} tone="primary" />
        <MetricCard label="Available Strategies" value={strategies.length} icon={<CpuIcon size={18} />} tone="ai" />
        <MetricCard label="Safety Engine" value={safety?.safetyEngineStatus || 'ACTIVE'} icon={<ShieldIcon size={18} />} tone="success" />
        <MetricCard label="Governed Policies" value={policies.length} icon={<LayersIcon size={18} />} tone="primary" />
      </div>

      <div className="cc-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={`cc-tab ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: CIVIC STATE & STRATEGIES */}
      {activeTab === 'state' && (
        <div className="cc-responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 20 }}>
          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Unified Civic State Vector</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {Object.entries(civicState || {}).map(([k, v]) => (
                <div key={k} style={{ padding: 10, borderRadius: 8, background: 'var(--ui-bg)', border: '1px solid var(--ui-border)' }}>
                  <div className="cc-caption-text">{k}</div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Available Decision Strategies</h3>
            {strategies.length === 0 ? (
              <EmptyState title="No strategies returned" description="Strategy registry is empty." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {strategies.map((st, idx) => (
                  <div key={idx} style={{ padding: 12, borderRadius: 8, border: '1px solid var(--ui-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{st.name || st.strategyId}</div>
                      <div className="cc-caption-text">{st.description || st.type}</div>
                    </div>
                    <StatusBadge status={st.available === false ? 'unavailable' : 'active'} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SAFETY CONSTRAINTS */}
      {activeTab === 'safety' && (
        <div className="cc-card">
          <h3 className="cc-card-title" style={{ marginBottom: 10 }}>Safety Constraint Engine</h3>
          <p className="cc-body-text">
            Every recommendation passes deterministic resource, budget, and workload bounds before presentation. AI recommendations never execute municipal actions automatically.
          </p>
          <pre style={{ background: 'var(--ui-bg)', padding: 14, borderRadius: 8, border: '1px solid var(--ui-border)', fontSize: 12, overflowX: 'auto' }}>
            {JSON.stringify(safety || {}, null, 2)}
          </pre>
        </div>
      )}

      {/* TAB 3: CHAMPION / CHALLENGER */}
      {activeTab === 'champion' && (
        <div className="cc-responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 20 }}>
          <div className="cc-card">
            <div className="cc-card-header">
              <h3 className="cc-card-title">Champion Strategy</h3>
              <StatusBadge status={championChallenger?.champion?.status || 'ACTIVE'} />
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{championChallenger?.champion?.policy?.strategyId || 'DETERMINISTIC_STRATEGY'}</div>
            <div className="cc-caption-text">Policy ID: {championChallenger?.champion?.policy?.policyId || 'CHAMPION_DEFAULT'}</div>
          </div>

          <div className="cc-card">
            <div className="cc-card-header">
              <h3 className="cc-card-title">Shadow Challenger</h3>
              <StatusBadge status="SHADOW" />
            </div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{championChallenger?.challenger?.policy?.strategyId || 'DQN_STRATEGY'}</div>
            <div className="cc-caption-text">
              Policy ID: {championChallenger?.challenger?.policy?.policyId || 'CHALLENGER_DEFAULT'} • Influences Production: <strong>False (Strictly Read-Only)</strong>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: POLICY GOVERNANCE */}
      {activeTab === 'governance' && (
        <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
            <h3 className="cc-card-title">Adaptive Policies ({policies.length})</h3>
          </div>
          <DataTable
            columns={[
              { key: 'policyId', header: 'Policy ID', render: (r) => <span className="cc-mono-id">{r.policyId}</span> },
              { key: 'strategyId', header: 'Strategy' },
              { key: 'policyVersion', header: 'Version' },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'actions',
                header: 'Governance Lifecycle',
                align: 'right',
                render: (r) => (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    {r.status === 'DRAFT' && (
                      <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" disabled={busy} onClick={() => handleTransitionPolicy(r._id, 'validate')}>
                        Validate
                      </button>
                    )}
                    {r.status === 'SHADOW' && (
                      <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" disabled={busy} onClick={() => handleTransitionPolicy(r._id, 'approve')}>
                        Approve
                      </button>
                    )}
                    {r.status === 'APPROVED' && (
                      <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" disabled={busy} onClick={() => handleTransitionPolicy(r._id, 'activate')}>
                        Activate
                      </button>
                    )}
                    {r.status === 'ACTIVE' && (
                      <button type="button" className="cc-btn cc-btn-danger cc-btn-sm" disabled={busy} onClick={() => handleTransitionPolicy(r._id, 'retire')}>
                        Retire
                      </button>
                    )}
                  </div>
                )
              }
            ]}
            rows={policies}
            emptyState={<EmptyState title="No governed policies" description="Create a draft policy to initiate governance validation." />}
          />
        </div>
      )}

      {/* TAB 5: EVIDENCE & DECISION HISTORY */}
      {activeTab === 'history' && (
        <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
            <h3 className="cc-card-title">Decision History ({decisions.length}) & Evidence ({evidence.length})</h3>
          </div>
          <DataTable
            columns={[
              { key: 'decisionId', header: 'Decision ID', render: (r) => <span className="cc-mono-id">{r.decisionId || String(r._id).slice(-6).toUpperCase()}</span> },
              { key: 'strategyId', header: 'Strategy' },
              { key: 'selectedAction', header: 'Recommended Action', render: (r) => r.selectedAction || r.recommendedAction || '—' },
              { key: 'createdAt', header: 'Timestamp', render: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleString() : '—') }
            ]}
            rows={decisions}
            emptyState={<EmptyState title="No decision records" description="Decision records appear when strategies evaluate municipal issues." />}
          />
        </div>
      )}

      <FormModal isOpen={createModalOpen} title="Create Draft Adaptive Policy" onClose={() => setCreateModalOpen(false)} onSubmit={handleCreatePolicy} submitLabel="Create Draft" loading={busy}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input className="cc-input" placeholder="Policy ID (e.g. POL_ROADS_V2) *" required value={policyForm.policyId} onChange={(e) => setPolicyForm({ ...policyForm, policyId: e.target.value })} />
          <select className="cc-select" value={policyForm.strategyId} onChange={(e) => setPolicyForm({ ...policyForm, strategyId: e.target.value })}>
            <option value="DETERMINISTIC">DETERMINISTIC</option>
            <option value="DQN">DQN</option>
          </select>
          <input className="cc-input" placeholder="Version (e.g. 1.0.0)" value={policyForm.policyVersion} onChange={(e) => setPolicyForm({ ...policyForm, policyVersion: e.target.value })} />
        </div>
      </FormModal>
    </div>
  );
};

export default AdaptiveIntelligenceCenter;
