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
import { TargetIcon, RefreshIcon, SlidersIcon, CheckCircleIcon, AlertTriangleIcon, ClipboardIcon } from '../ui/Icons';

const TABS = [
  { id: 'plan', label: 'Candidates & Optimized Plan' },
  { id: 'simulator', label: 'What-If Simulator' },
  { id: 'outcomes', label: 'Intervention Outcomes & Lifecycle' },
  { id: 'collection', label: 'Real Data Collection' }
];

const InterventionCenter = () => {
  const [activeTab, setActiveTab] = useState('plan');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const [candidates, setCandidates] = useState([]);
  const [optimizedPlan, setOptimizedPlan] = useState(null);
  const [outcomes, setOutcomes] = useState([]);
  const [kpis, setKpis] = useState(null);

  // Resource Controls
  const [resources, setResources] = useState({
    workers: 10,
    vehicles: 2,
    workingHours: 40,
    budget: 100000
  });
  const [simResult, setSimResult] = useState(null);
  const [simulating, setSimulating] = useState(false);

  // Execute modal (actual resources)
  const [executingOutcome, setExecutingOutcome] = useState(null);
  const [actualRes, setActualRes] = useState({ workers: 1, vehicles: 1, hours: 2, cost: 100, availabilityStatus: 'KNOWN' });
  const [submitting, setSubmitting] = useState(false);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [candRes, planRes, outRes, kpiRes] = await Promise.all([
        api.get('/interventions/candidates').catch(() => ({ data: [] })),
        api.get('/interventions/optimized-plan').catch(() => ({ data: null })),
        api.get('/interventions/outcomes').catch(() => ({ data: [] })),
        api.get('/interventions/kpis').catch(() => ({ data: null }))
      ]);
      setCandidates(Array.isArray(candRes.data) ? candRes.data : (candRes.data?.candidates || []));
      setOptimizedPlan(planRes.data || null);
      setOutcomes(Array.isArray(outRes.data) ? outRes.data : (outRes.data?.outcomes || []));
      setKpis(kpiRes.data || null);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load Intervention Center.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleRunSimulation = async (e) => {
    e.preventDefault();
    setSimulating(true);
    try {
      const res = await api.post('/interventions/simulate', {
        workers: Number(resources.workers),
        vehicles: Number(resources.vehicles),
        workingHours: Number(resources.workingHours),
        budget: Number(resources.budget)
      });
      setSimResult(res.data);
      showToast('success', 'Deterministic resource optimization simulated (does not modify live data).');
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Simulation failed.');
    } finally {
      setSimulating(false);
    }
  };

  const handleApproveCandidate = async (candidate) => {
    setSubmitting(true);
    try {
      await api.post('/interventions/approve', candidate);
      showToast('success', 'Intervention approved from live baseline metrics.');
      fetchAll();
      setActiveTab('outcomes');
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Failed to approve intervention.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveExisting = async (id) => {
    setSubmitting(true);
    try {
      await api.post(`/interventions/${id}/approve`);
      showToast('success', 'Intervention approved.');
      fetchAll();
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Failed to approve.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteSubmit = async (e) => {
    e.preventDefault();
    if (!executingOutcome) return;
    setSubmitting(true);
    try {
      await api.post(`/interventions/${executingOutcome._id}/execute`, {
        actualResources: {
          workers: Number(actualRes.workers),
          vehicles: Number(actualRes.vehicles),
          hours: Number(actualRes.hours),
          cost: Number(actualRes.cost),
          availabilityStatus: actualRes.availabilityStatus
        }
      });
      setExecutingOutcome(null);
      showToast('success', 'Intervention marked EXECUTED with recorded resources.');
      fetchAll();
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Execution update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEvaluateOutcome = async (id) => {
    setSubmitting(true);
    try {
      await api.post(`/interventions/${id}/evaluate`);
      showToast('success', 'Observed post-intervention metrics evaluated.');
      fetchAll();
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Evaluation rejected by backend safety rules.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !optimizedPlan && outcomes.length === 0) {
    return (
      <div>
        <PageHeader title="Intervention Center" subtitle="Deterministic resource optimization, approval lifecycle, and observed post-intervention evaluation." icon={<TargetIcon size={20} />} />
        <LoadingSkeleton rows={4} height={90} />
      </div>
    );
  }

  if (error && !optimizedPlan) {
    return (
      <div>
        <PageHeader title="Intervention Center" subtitle="Deterministic resource optimization, approval lifecycle, and observed post-intervention evaluation." icon={<TargetIcon size={20} />} />
        <ErrorState message={error} onRetry={fetchAll} />
      </div>
    );
  }

  const selectedPlanItems = optimizedPlan?.selectedInterventions || optimizedPlan?.plan || [];
  const constraintViolations = optimizedPlan?.constraintViolations || simResult?.constraintViolations || [];

  return (
    <div>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      <PageHeader
        title="Intervention Center"
        subtitle="Human-authorized resource allocation, what-if optimization, and post-intervention observation."
        icon={<TargetIcon size={20} />}
        actions={
          <button type="button" className="cc-btn cc-btn-secondary" onClick={fetchAll} disabled={loading}>
            <RefreshIcon size={16} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="cc-kpi-grid">
        <MetricCard label="Candidate Interventions" value={candidates.length} icon={<ClipboardIcon size={18} />} tone="primary" />
        <MetricCard label="Optimized Plan Score" value={optimizedPlan?.optimizationScore ?? kpis?.optimizationScore ?? 'Unavailable'} subtitle="Deterministic score" icon={<SlidersIcon size={18} />} tone="ai" />
        <MetricCard label="Recorded Outcomes" value={outcomes.length} icon={<CheckCircleIcon size={18} />} tone="success" />
        <MetricCard label="Training-Eligible" value={outcomes.filter((o) => o.trainingEligible).length} subtitle="Verified live evaluations" icon={<AlertTriangleIcon size={18} />} tone="warning" />
      </div>

      <div className="cc-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={`cc-tab ${activeTab === t.id ? 'active' : ''}`} onClick={() => setActiveTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: CANDIDATES & OPTIMIZED PLAN */}
      {activeTab === 'plan' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {constraintViolations.length > 0 && (
            <div className="cc-card" style={{ borderLeft: '4px solid var(--ui-warning)' }}>
              <h3 className="cc-card-title" style={{ marginBottom: 6 }}>Resource Constraint Violations</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                {constraintViolations.map((v, idx) => <li key={idx}>{typeof v === 'string' ? v : v.message || JSON.stringify(v)}</li>)}
              </ul>
            </div>
          )}

          <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
              <h3 className="cc-card-title">Recommended Candidate Interventions ({candidates.length})</h3>
              <div className="cc-caption-text">Estimated impact metrics are deterministic projections requiring human approval prior to execution.</div>
            </div>
            <DataTable
              keyField="candidateId"
              columns={[
                { key: 'title', header: 'Target / Area', render: (r) => r.targetArea || r.title || r.category || 'Intervention Candidate' },
                { key: 'interventionType', header: 'Action Type', render: (r) => r.interventionType || 'RESOURCE_DISPATCH' },
                { key: 'estRes', header: 'Estimated Resources', render: (r) => `${r.workers || 1} workers, ${r.vehicles || 1} veh, ${r.hours || 2}h, $${r.cost || 0}` },
                { key: 'expectedImpact', header: 'Estimated Impact', render: (r) => r.expectedImpact != null ? `${r.expectedImpact} (Estimate)` : (r.priorityScore != null ? `Priority ${r.priorityScore}` : 'Estimate') },
                { key: 'explanation', header: 'Deterministic Explanation', render: (r) => <span className="cc-caption-text">{r.explanation || r.reason || 'High severity/backlog score'}</span> },
                {
                  key: 'action',
                  header: 'Authorize',
                  align: 'right',
                  render: (r) => (
                    <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" disabled={submitting} onClick={() => handleApproveCandidate(r)}>
                      Approve
                    </button>
                  )
                }
              ]}
              rows={candidates}
              emptyState={<EmptyState title="No intervention candidates" description="No active issues met intervention candidate thresholds." />}
            />
          </div>

          {selectedPlanItems.length > 0 && (
            <div className="cc-card">
              <h3 className="cc-card-title" style={{ marginBottom: 8 }}>Optimized Allocation Plan ({optimizedPlan?.label || 'Default Resources'})</h3>
              <div className="cc-caption-text" style={{ marginBottom: 12 }}>
                Selected {selectedPlanItems.length} intervention(s) within budget and worker limits.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {selectedPlanItems.map((item, idx) => (
                  <div key={idx} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--ui-border)' }}>
                    <strong>{item.targetArea || item.category}</strong> — {item.interventionType} (Estimated Cost: ${item.cost || 0})
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: WHAT-IF SIMULATOR */}
      {activeTab === 'simulator' && (
        <div className="cc-responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)', gap: 20 }}>
          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Resource Constraint Controls</h3>
            <form onSubmit={handleRunSimulation} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="cc-caption-text">Available Field Workers</label>
                <input type="number" min={1} className="cc-input" value={resources.workers} onChange={(e) => setResources({ ...resources, workers: e.target.value })} />
              </div>
              <div>
                <label className="cc-caption-text">Vehicles</label>
                <input type="number" min={0} className="cc-input" value={resources.vehicles} onChange={(e) => setResources({ ...resources, vehicles: e.target.value })} />
              </div>
              <div>
                <label className="cc-caption-text">Working Hours</label>
                <input type="number" min={1} className="cc-input" value={resources.workingHours} onChange={(e) => setResources({ ...resources, workingHours: e.target.value })} />
              </div>
              <div>
                <label className="cc-caption-text">Budget ($)</label>
                <input type="number" min={0} className="cc-input" value={resources.budget} onChange={(e) => setResources({ ...resources, budget: e.target.value })} />
              </div>
              <button type="submit" className="cc-btn cc-btn-primary" disabled={simulating}>
                {simulating ? 'Simulating...' : 'Run Simulation (Read-Only)'}
              </button>
            </form>
          </div>

          <div className="cc-card">
            <h3 className="cc-card-title" style={{ marginBottom: 12 }}>Simulation Results</h3>
            {!simResult ? (
              <EmptyState title="No simulation executed yet" description="Adjust resource constraints and click Run Simulation. Simulations never write live training records." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="cc-badge primary">{simResult.label || 'SIMULATION ESTIMATE'}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div style={{ padding: 12, borderRadius: 8, background: 'var(--ui-bg)' }}>
                    <div className="cc-caption-text">Optimization Score</div>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>{simResult.optimizationScore ?? 'N/A'}</div>
                  </div>
                  <div style={{ padding: 12, borderRadius: 8, background: 'var(--ui-bg)' }}>
                    <div className="cc-caption-text">Estimated Risk Reduction</div>
                    <div style={{ fontSize: 22, fontWeight: 700 }}>{simResult.expectedImpact ?? simResult.totalEstimatedImpact ?? 'Estimate'}</div>
                  </div>
                </div>
                <div className="cc-caption-text">
                  Selected Interventions: {(simResult.selectedInterventions || simResult.plan || []).length} • Constraint Violations: {(simResult.constraintViolations || []).length}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: OUTCOMES & LIFECYCLE */}
      {activeTab === 'outcomes' && (
        <div className="cc-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--ui-border)' }}>
            <h3 className="cc-card-title">Permitted Lifecycle: Recommended &rarr; Approved &rarr; Executed &rarr; Evaluated</h3>
            <div className="cc-caption-text">Post-evaluation reflects observed change after intervention using real backend metrics only.</div>
          </div>
          <DataTable
            columns={[
              { key: 'type', header: 'Intervention', render: (r) => <strong>{r.interventionType}</strong> },
              { key: 'category', header: 'Category', render: (r) => r.category || r.department || 'General' },
              { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'resources',
                header: 'Resources',
                render: (r) => `${r.resources?.workers ?? 0}w, ${r.resources?.hours ?? 0}h ($${r.resources?.cost ?? 0})`
              },
              {
                key: 'observed',
                header: 'Observed Change After Intervention',
                render: (r) => {
                  if (r.status !== 'EVALUATED' || !r.reward) return <span className="cc-support-text">Pending evaluation</span>;
                  return (
                    <span style={{ fontSize: 12 }}>
                      Risk change: {r.reward.riskReduction >= 0 ? `-${r.reward.riskReduction}` : `+${Math.abs(r.reward.riskReduction)}`} •
                      Open issues change: {r.reward.issueReduction >= 0 ? `-${r.reward.issueReduction}` : `+${Math.abs(r.reward.issueReduction)}`}
                    </span>
                  );
                }
              },
              {
                key: 'actions',
                header: 'Lifecycle Action',
                align: 'right',
                render: (r) => {
                  if (r.status === 'RECOMMENDED') {
                    return <button type="button" className="cc-btn cc-btn-primary cc-btn-sm" disabled={submitting} onClick={() => handleApproveExisting(r._id)}>Approve</button>;
                  }
                  if (r.status === 'APPROVED') {
                    return (
                      <button
                        type="button"
                        className="cc-btn cc-btn-primary cc-btn-sm"
                        onClick={() => {
                          setExecutingOutcome(r);
                          setActualRes({
                            workers: r.resources?.workers || 1,
                            vehicles: r.resources?.vehicles || 1,
                            hours: r.resources?.hours || 2,
                            cost: r.resources?.cost || 100,
                            availabilityStatus: 'KNOWN'
                          });
                        }}
                      >
                        Execute
                      </button>
                    );
                  }
                  if (r.status === 'EXECUTED') {
                    return <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" disabled={submitting} onClick={() => handleEvaluateOutcome(r._id)}>Evaluate Observed Change</button>;
                  }
                  return <span className="cc-badge success">{r.trainingEligible ? 'RL Eligible' : 'Evaluated'}</span>;
                }
              }
            ]}
            rows={outcomes}
            emptyState={<EmptyState title="No intervention outcomes yet" description="Approve a candidate intervention to start the lifecycle." />}
          />
        </div>
      )}

      {/* TAB 4: REAL DATA COLLECTION */}
      {activeTab === 'collection' && (
        <div className="cc-card">
          <h3 className="cc-card-title" style={{ marginBottom: 10 }}>Real Transition Data Collection Integrity</h3>
          <p className="cc-body-text">
            CivicConnect enforces strict separation between simulation runs and real municipal interventions. Only live interventions approved from real before-metrics, executed with verified resource usage, and evaluated after the required observation delay become eligible for Reinforcement Learning dataset ingestion.
          </p>
          <div className="cc-kpi-grid" style={{ marginTop: 16, marginBottom: 0 }}>
            <MetricCard label="Total Recorded" value={outcomes.length} />
            <MetricCard label="Live Source" value={outcomes.filter((o) => o.evaluationSource === 'LIVE_DATA').length} tone="success" />
            <MetricCard label="Training Eligible" value={outcomes.filter((o) => o.trainingEligible).length} tone="primary" />
            <MetricCard label="Simulations Excluded" value={outcomes.filter((o) => o.evaluationSource === 'SIMULATION').length} tone="warning" />
          </div>
        </div>
      )}

      {/* Execute Resources Modal */}
      <FormModal isOpen={Boolean(executingOutcome)} title="Record Actual Execution Resources" onClose={() => setExecutingOutcome(null)} onSubmit={handleExecuteSubmit} submitLabel="Confirm Execution" loading={submitting}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="cc-caption-text">Actual Workers Deployed</label>
          <input type="number" min={0} className="cc-input" value={actualRes.workers} onChange={(e) => setActualRes({ ...actualRes, workers: e.target.value })} />
          <label className="cc-caption-text">Actual Vehicles</label>
          <input type="number" min={0} className="cc-input" value={actualRes.vehicles} onChange={(e) => setActualRes({ ...actualRes, vehicles: e.target.value })} />
          <label className="cc-caption-text">Hours Worked</label>
          <input type="number" min={0} className="cc-input" value={actualRes.hours} onChange={(e) => setActualRes({ ...actualRes, hours: e.target.value })} />
          <label className="cc-caption-text">Cost ($)</label>
          <input type="number" min={0} className="cc-input" value={actualRes.cost} onChange={(e) => setActualRes({ ...actualRes, cost: e.target.value })} />
        </div>
      </FormModal>
    </div>
  );
};

export default InterventionCenter;
