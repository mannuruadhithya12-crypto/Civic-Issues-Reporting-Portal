import React, { useState, useEffect, useRef } from 'react';
import api from '../../services/api';

const PredictedRisks = () => {
    const [predictions, setPredictions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // AI Explanation State
    const [selectedPrediction, setSelectedPrediction] = useState(null);
    const [explanation, setExplanation] = useState(null);
    const [explaining, setExplaining] = useState(false);
    const [explainError, setExplainError] = useState(null);
    const [cooldown, setCooldown] = useState(0);

    const activeRequestIdRef = useRef(0);
    const cooldownTimerRef = useRef(null);

    useEffect(() => {
        const fetchPredictions = async () => {
            try {
                const res = await api.get('/predictions/geographic');
                if (res.data) {
                    setPredictions(res.data);
                }
            } catch (err) {
                setError(err.response?.data?.error || 'Failed to fetch predictions');
            } finally {
                setLoading(false);
            }
        };

        fetchPredictions();

        return () => {
            if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
        };
    }, []);

    const fetchExplanation = async (pred, forceRefresh = false) => {
        if (!pred) return;
        const requestId = ++activeRequestIdRef.current;

        setSelectedPrediction(pred);
        setExplanation(null);
        setExplaining(true);
        setExplainError(null);

        try {
            const predId = pred.id || `pred-${Math.round(pred.location[0] * 1000)}_${Math.round(pred.location[1] * 1000)}-${encodeURIComponent(pred.category)}`;
            const res = await api.post(`/admin/intelligence/predictions/${encodeURIComponent(predId)}/explain`, {
                gridLat: pred.location[0],
                gridLon: pred.location[1],
                category: pred.category,
                forceRefresh
            });

            // Prevent stale responses from overwriting current selection
            if (requestId === activeRequestIdRef.current) {
                if (res.data?.success && res.data?.explanation) {
                    setExplanation(res.data);
                } else if (res.data?.message) {
                    setExplainError(res.data.message);
                } else {
                    setExplainError('AI explanation is currently unavailable for this prediction.');
                }
            }
        } catch (err) {
            if (requestId === activeRequestIdRef.current) {
                setExplainError(err.response?.data?.message || err.message || 'Error generating AI explanation.');
            }
        } finally {
            if (requestId === activeRequestIdRef.current) {
                setExplaining(false);
            }
        }
    };

    const handleRegenerate = () => {
        if (cooldown > 0 || !selectedPrediction) return;
        fetchExplanation(selectedPrediction, true);
        setCooldown(8);
        if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
        cooldownTimerRef.current = setInterval(() => {
            setCooldown((prev) => {
                if (prev <= 1) {
                    clearInterval(cooldownTimerRef.current);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
    };

    if (loading) return <div>Loading risks...</div>;
    
    if (error) return (
        <div className="card">
            <h3>Top Predicted Risks</h3>
            <div className="alert alert-secondary">{error}</div>
        </div>
    );

    if (predictions.length === 0) return (
        <div className="card">
            <h3>Top Predicted Risks</h3>
            <p>No elevated risks predicted in the current horizon.</p>
        </div>
    );

    // Sort to show HIGHEST risks first
    const sorted = [...predictions].sort((a, b) => b.riskScore - a.riskScore).slice(0, 5);

    return (
        <div className="predicted-risks-list">
            <h3>Top Predicted Risks</h3>
            {sorted.map((p, index) => {
                const predId = p.id || `pred-${Math.round(p.location[0] * 1000)}_${Math.round(p.location[1] * 1000)}-${p.category}`;
                const isSelected = selectedPrediction?.id === predId || (selectedPrediction?.location?.[0] === p.location[0] && selectedPrediction?.category === p.category);

                return (
                    <div
                        key={index}
                        className={`card risk-item-card ${isSelected ? 'border-primary' : ''}`}
                        style={{
                            marginBottom: '15px',
                            borderWidth: isSelected ? '2px' : '1px',
                            transition: 'all 0.2s ease-in-out'
                        }}
                    >
                        <div className="d-flex justify-content-between align-items-center">
                            <h4 style={{ margin: 0 }}>📍 LAT: {p.location[0].toFixed(3)}, LON: {p.location[1].toFixed(3)}</h4>
                            <span className={`badge ${p.riskLevel === 'HIGH' ? 'bg-danger' : 'bg-warning'}`}>
                                {p.riskLevel}
                            </span>
                        </div>
                        <div style={{ marginTop: '10px' }}>
                            <strong>Category:</strong> {p.category}
                        </div>
                        <div>
                            <strong>Predicted Risk Score:</strong> {p.riskScore} / 100
                        </div>
                        <div>
                            <strong>Horizon:</strong> Next {p.horizonDays || 7} days (Elevated activity &ge; 2 issues)
                        </div>
                        
                        <div style={{ marginTop: '10px', fontSize: '0.9em' }}>
                            <strong>Model Factors:</strong>
                            <ul style={{ paddingLeft: '20px', marginBottom: '5px' }}>
                                {(p.factors || []).map((f, i) => <li key={i}>{f}</li>)}
                            </ul>
                        </div>
                        
                        <div className="d-flex justify-content-between align-items-center mt-3 pt-2 border-top">
                            <span style={{ fontSize: '0.8em', color: '#6c757d' }}>
                                Model: v{p.modelVersion || '1.0.0'} | {p.generatedAt ? new Date(p.generatedAt).toLocaleTimeString() : 'Fresh'}
                            </span>
                            <button
                                className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline-primary'}`}
                                onClick={() => fetchExplanation(p, false)}
                                disabled={explaining && isSelected}
                            >
                                {explaining && isSelected ? 'Analyzing...' : '✨ Explain with Gemini AI'}
                            </button>
                        </div>
                    </div>
                );
            })}

            {/* AI Predictive Intelligence Explanation Panel */}
            {selectedPrediction && (
                <div
                    className="card mt-4 border-info shadow-sm"
                    style={{
                        background: '#fcfdff',
                        borderColor: '#0284c7',
                        borderRadius: '8px',
                        padding: '16px'
                    }}
                >
                    <div className="d-flex justify-content-between align-items-center mb-3">
                        <div>
                            <h4 style={{ margin: 0, color: '#0369a1', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span>🔮</span> Gemini AI Predictive Civic Intelligence
                            </h4>
                            <small className="text-muted">
                                Target: {selectedPrediction.category} in Grid [{selectedPrediction.location[0].toFixed(3)}, {selectedPrediction.location[1].toFixed(3)}]
                            </small>
                        </div>
                        <div className="d-flex gap-2 align-items-center">
                            <button
                                className="btn btn-sm btn-outline-secondary"
                                onClick={handleRegenerate}
                                disabled={explaining || cooldown > 0}
                            >
                                {cooldown > 0 ? `Wait ${cooldown}s` : '🔄 Regenerate'}
                            </button>
                            <button
                                className="btn btn-sm btn-light"
                                onClick={() => {
                                    setSelectedPrediction(null);
                                    setExplanation(null);
                                    setExplainError(null);
                                }}
                            >
                                ✕
                            </button>
                        </div>
                    </div>

                    {explaining && (
                        <div className="text-center p-4">
                            <div className="spinner-border text-info" role="status" style={{ width: '2rem', height: '2rem' }}></div>
                            <p className="mt-2 text-muted" style={{ fontSize: '0.9em' }}>
                                Grounding prediction features and cross-referencing municipal records...
                            </p>
                        </div>
                    )}

                    {explainError && !explaining && (
                        <div className="alert alert-warning mb-0" style={{ fontSize: '0.9em' }}>
                            <strong>Notice:</strong> {explainError}
                        </div>
                    )}

                    {explanation && !explaining && (
                        <div className="ai-explanation-content">
                            {/* Summary & Interpretation */}
                            <div className="p-3 mb-3 bg-white rounded border">
                                <h6 className="text-primary mb-1">Executive Summary</h6>
                                <p style={{ fontSize: '0.95em', margin: 0 }}>
                                    {explanation.explanation?.summary}
                                </p>
                                <hr style={{ margin: '10px 0' }} />
                                <h6 className="text-secondary mb-1">Operational Interpretation</h6>
                                <p style={{ fontSize: '0.9em', color: '#4b5563', margin: 0 }}>
                                    {explanation.explanation?.predictionInterpretation}
                                </p>
                            </div>

                            {/* Verified Evidence Layer (Fact-Checked Grounding) */}
                            {explanation.evidence && (
                                <div className="p-3 mb-3 bg-light rounded border">
                                    <h6 className="text-dark mb-2" style={{ fontSize: '0.9em', fontWeight: 600 }}>
                                        📊 Verified Backend Evidence Layer (Factual Grounding)
                                    </h6>
                                    <div className="row text-center" style={{ fontSize: '0.85em' }}>
                                        <div className="col-4">
                                            <div className="fw-bold">{explanation.evidence.metrics?.categoryIssuesLast7Days || 0}</div>
                                            <div className="text-muted">Target Reports (7d)</div>
                                        </div>
                                        <div className="col-4">
                                            <div className="fw-bold">{explanation.evidence.metrics?.total90DaysIssues || 0}</div>
                                            <div className="text-muted">Total Nearby (90d)</div>
                                        </div>
                                        <div className="col-4">
                                            <div className="fw-bold text-danger">{explanation.evidence.metrics?.slaAtRiskCount || 0}</div>
                                            <div className="text-muted">SLA At-Risk</div>
                                        </div>
                                    </div>
                                    {explanation.evidence.overlappingHotspot && (
                                        <div className="mt-2 p-2 bg-white rounded border border-warning" style={{ fontSize: '0.85em' }}>
                                            ⚠️ <strong>Cross-referenced DBSCAN Hotspot:</strong> Cluster ID {explanation.evidence.overlappingHotspot.id} ({explanation.evidence.overlappingHotspot.issueCount} verified issues, severity {explanation.evidence.overlappingHotspot.severityLevel}).
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Observed Patterns & Contributing Hypotheses */}
                            <div className="row g-2 mb-3">
                                <div className="col-md-6">
                                    <div className="p-3 bg-white rounded border h-100">
                                        <h6 className="text-info mb-2">Historical Patterns</h6>
                                        <ul style={{ fontSize: '0.88em', paddingLeft: '18px', margin: 0 }}>
                                            {(explanation.explanation?.observedHistoricalPatterns || []).map((p, i) => (
                                                <li key={i} className="mb-1">{p}</li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                                <div className="col-md-6">
                                    <div className="p-3 bg-white rounded border h-100">
                                        <h6 className="text-warning text-dark mb-2">Contributing Factors (Hypotheses)</h6>
                                        <ul style={{ fontSize: '0.88em', paddingLeft: '18px', margin: 0 }}>
                                            {(explanation.explanation?.contributingFactors || []).map((f, i) => (
                                                <li key={i} className="mb-1">{f}</li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            {/* Recommendations & Interventions */}
                            <div className="row g-2 mb-3">
                                <div className="col-md-6">
                                    <div className="p-3 bg-white rounded border h-100">
                                        <h6 className="text-success mb-2">Recommended Investigations</h6>
                                        <ul style={{ fontSize: '0.88em', paddingLeft: '18px', margin: 0 }}>
                                            {(explanation.explanation?.recommendedInvestigations || []).map((inv, i) => (
                                                <li key={i} className="mb-1">{inv}</li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                                <div className="col-md-6">
                                    <div className="p-3 bg-white rounded border h-100">
                                        <h6 className="text-primary mb-2">Suggested Interventions</h6>
                                        <ul style={{ fontSize: '0.88em', paddingLeft: '18px', margin: 0 }}>
                                            {(explanation.explanation?.suggestedInterventions || []).map((act, i) => (
                                                <li key={i} className="mb-1">{act}</li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            {/* Uncertainty, Limitations & Monitoring */}
                            <div className="p-3 mb-2 bg-white rounded border">
                                <h6 className="text-muted mb-2">Uncertainty & Data Limitations</h6>
                                <ul style={{ fontSize: '0.85em', color: '#6b7280', paddingLeft: '18px', margin: 0 }}>
                                    {(explanation.explanation?.uncertaintyAndLimitations || []).map((lim, i) => (
                                        <li key={i} className="mb-1">{lim}</li>
                                    ))}
                                </ul>
                                <div className="mt-2 text-muted" style={{ fontSize: '0.8em' }}>
                                    <em>Confidence note:</em> {explanation.explanation?.confidenceExplanation}
                                </div>
                            </div>

                            {/* Telemetry Footer */}
                            <div className="d-flex justify-content-between align-items-center mt-2 pt-2 border-top text-muted" style={{ fontSize: '0.75em' }}>
                                <span>Model: {explanation.metadata?.model || 'gemini-2.5-flash'} | Version: v1</span>
                                <span>
                                    Latency: {explanation.metadata?.latencyMs || 0}ms
                                    {explanation.metadata?.cached ? ' (Cached)' : ''}
                                    {explanation.metadata?.totalTokens ? ` | Tokens: ${explanation.metadata.totalTokens}` : ''}
                                </span>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default PredictedRisks;
