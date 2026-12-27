/**
 * client/src/components/admin/AdminAIAnalyst.js
 * Responsive Conversational Administrator AI Analyst Workspace (UI/UX 2.0).
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import api from '../../services/api';
import { Toast } from '../ui';
import { BrainIcon, RefreshIcon, PlusIcon, MessageSquareIcon } from '../ui/Icons';
import '../../styles/adminAnalyst.css';

const QUICK_QUESTIONS = [
  {
    label: 'Overall Civic Situation',
    query: 'Give me an overall summary of the current civic situation across all departments.'
  },
  {
    label: 'Department Workload & Backlog',
    query: 'Which department has the highest unresolved workload and critical backlog?'
  },
  {
    label: 'Geographic Hotspots',
    query: 'Which geographic hotspots require attention based on clustering density?'
  },
  {
    label: 'SLA Risk & Breaches',
    query: 'Which complaints and departments are at greatest risk of SLA breaches?'
  },
  {
    label: 'Predictive Intelligence',
    query: 'What does the predictive intelligence indicate for elevated civic activity over the next 7 days?'
  },
  {
    label: 'Recurring Problems',
    query: 'What are the most common recurring civic problems and chronic complaint types?'
  },
  {
    label: 'Top Administrative Priorities',
    query: 'What are the top administrative priorities and suggested interventions right now?'
  }
];

const DEPARTMENTS = [
  'all',
  'Roads & Infrastructure',
  'Roads',
  'Sanitation',
  'Waste',
  'Water Supply',
  'Water',
  'Drainage',
  'Electrical',
  'Lighting',
  'Parks & Recreation',
  'Public Safety'
];

const AdminAIAnalyst = () => {
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lastFailedQuery, setLastFailedQuery] = useState(null);
  const [conversationId, setConversationId] = useState(null);
  const [filters, setFilters] = useState({ period: '30d', department: 'all' });
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [toast, setToast] = useState(null);

  // Collapsible history sidebar
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Live backend Gemini diagnostics
  const [backendStatus, setBackendStatus] = useState({
    operationalLabel: '● Operational',
    modelLabel: 'Gemini 2.5 Flash',
    available: true
  });

  const scrollRef = useRef(null);
  const textareaRef = useRef(null);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  useEffect(() => {
    let mounted = true;
    const loadDiagnostics = async () => {
      try {
        if (typeof api.get !== 'function') return;
        const res = await api.get('/admin/gemini/diagnostics');
        if (!mounted || !res?.data) return;
        const avail = res.data.available !== false;
        setBackendStatus({
          available: avail,
          operationalLabel: avail ? '● Operational' : '● Deterministic Mode',
          modelLabel: res.data.model || 'Gemini 2.5 Flash'
        });
      } catch {
        // Keep safe initial display if diagnostics check fails
      }
    };
    loadDiagnostics();
    return () => { mounted = false; };
  }, []);

  const loadConversations = async () => {
    setHistoryLoading(true);
    try {
      const res = await api.get('/admin/ai-analyst/conversations');
      if (res?.data?.conversations) {
        setConversations(res.data.conversations);
      }
    } catch {
      setToast({ type: 'error', message: 'Could not load consultation history.' });
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleOpenHistory = () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) loadConversations();
  };

  const handleSelectConversation = async (convId) => {
    try {
      const res = await api.get(`/admin/ai-analyst/conversations/${convId}`);
      if (res?.data?.messages) {
        setConversationId(res.data.conversationId || convId);
        setMessages(
          res.data.messages.map((m, idx) => ({
            id: m._id || `hist-${idx}`,
            role: m.role,
            content: m.content,
            answer: m.structuredAnswer || (m.role === 'assistant' ? { summary: m.content } : undefined),
            intent: m.intent,
            sources: m.sources,
            timestamp: m.timestamp || new Date()
          }))
        );
      }
    } catch {
      setError('Unable to load selected consultation.');
    }
  };

  const handleInputChange = (e) => {
    setInputValue(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend(inputValue);
    }
  };

  const handleSend = async (messageText) => {
    const text = (messageText || '').trim();
    if (!text || loading) return;

    setError(null);
    setLastFailedQuery(null);
    setLoading(true);

    const userMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date()
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    try {
      const res = await api.post('/admin/ai-analyst/chat', {
        message: text,
        conversationId,
        filters
      });

      const data = res.data;
      if (data && data.success) {
        if (data.conversationId) {
          setConversationId(data.conversationId);
        }

        const assistantMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          intent: data.intent,
          answer: data.answer,
          sources: data.sources || [],
          followUpSuggestions: data.followUpSuggestions || data.answer?.followUpSuggestions || [],
          metadata: data.metadata || {},
          available: data.available,
          timestamp: new Date()
        };

        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        throw new Error(data?.message || 'Unexpected response format from analyst service');
      }
    } catch (err) {
      console.error('AI Analyst chat error:', err);
      const msg = err.response?.data?.message || err.message || 'An error occurred while contacting AI Analyst.';
      setError(msg);
      setLastFailedQuery(text);
    } finally {
      setLoading(false);
    }
  };

  const handleNewConsultation = () => {
    setMessages([]);
    setConversationId(null);
    setError(null);
    setLastFailedQuery(null);
    setInputValue('');
  };

  const handleCopy = (text, index) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="analyst-container" style={{ maxWidth: '100%', padding: 0 }}>
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {/* Header */}
      <div className="analyst-header" style={{ background: '#fff', padding: '14px 20px', borderRadius: 12, border: '1px solid var(--ui-border)' }}>
        <div className="analyst-header-left">
          <div className="analyst-icon-badge" style={{ background: 'var(--ui-ai)', boxShadow: 'none' }}>
            <BrainIcon size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Admin AI Analyst</h1>
              <span className="analyst-badge analyst-badge-operational">{backendStatus.operationalLabel}</span>
              <span className="analyst-badge analyst-badge-model">{backendStatus.modelLabel}</span>
            </div>
            <p>Conversational municipal intelligence grounded in verified backend metrics.</p>
          </div>
        </div>

        <div className="analyst-header-actions">
          <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={handleOpenHistory}>
            <MessageSquareIcon size={15} />
            <span>{historyOpen ? 'Hide History' : 'History'}</span>
          </button>

          <select
            className="cc-select"
            style={{ width: 'auto', minHeight: 34, padding: '4px 10px', fontSize: 13 }}
            value={filters.period}
            onChange={(e) => setFilters((prev) => ({ ...prev, period: e.target.value }))}
            aria-label="Time period filter"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
          </select>

          <select
            className="cc-select"
            style={{ width: 'auto', minHeight: 34, padding: '4px 10px', fontSize: 13 }}
            value={filters.department}
            onChange={(e) => setFilters((prev) => ({ ...prev, department: e.target.value }))}
            aria-label="Department filter"
          >
            {DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept === 'all' ? 'All Departments' : dept}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="cc-btn cc-btn-secondary cc-btn-sm"
            onClick={handleNewConsultation}
            title="Start a new consultation"
          >
            <PlusIcon size={15} />
            <span>New Consultation</span>
          </button>
        </div>
      </div>

      {/* Error Banner with Retry */}
      {error && (
        <div className="analyst-error-banner" role="alert">
          <div>
            <strong>Analysis Request Warning:</strong> {error}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {lastFailedQuery && (
              <button type="button" className="cc-btn cc-btn-secondary cc-btn-sm" onClick={() => handleSend(lastFailedQuery)}>
                <RefreshIcon size={14} />
                <span>Retry</span>
              </button>
            )}
            <button type="button" onClick={() => setError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#b91c1c' }} aria-label="Dismiss error">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main Split: Collapsible History Sidebar + Conversation Workspace */}
      <div style={{ display: 'flex', gap: 16, minHeight: 0, flex: 1 }}>
        {historyOpen && (
          <aside className="cc-card" style={{ width: 260, flexShrink: 0, padding: 14, overflowY: 'auto', maxHeight: 'calc(100vh - 220px)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 className="cc-card-title" style={{ fontSize: 14 }}>Past Consultations</h3>
              <button type="button" className="cc-btn cc-btn-ghost cc-btn-sm" onClick={loadConversations} aria-label="Reload history">
                <RefreshIcon size={14} />
              </button>
            </div>
            {historyLoading ? (
              <p className="cc-support-text">Loading history...</p>
            ) : conversations.length === 0 ? (
              <p className="cc-support-text">No saved consultations yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {conversations.map((c) => (
                  <button
                    type="button"
                    key={c.conversationId}
                    onClick={() => handleSelectConversation(c.conversationId)}
                    style={{
                      textAlign: 'left',
                      padding: 10,
                      borderRadius: 8,
                      border: `1px solid ${conversationId === c.conversationId ? 'var(--ui-primary)' : 'var(--ui-border)'}`,
                      background: conversationId === c.conversationId ? 'var(--ui-primary-light)' : '#fff',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ui-heading)' }}>{c.title || 'Consultation'}</div>
                    <div className="cc-caption-text">{c.messageCount || 0} messages</div>
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}

        {/* Chat Workspace */}
        <div className="analyst-workspace" style={{ flex: 1, minWidth: 0, height: 'calc(100vh - 220px)', minHeight: 500 }}>
          <div className="analyst-messages-scroll" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="analyst-welcome">
                <div className="analyst-welcome-icon" style={{ background: 'var(--ui-ai-bg)', color: 'var(--ui-ai)' }}>
                  <MessageSquareIcon size={28} />
                </div>
                <h2>Welcome to CivicConnect Admin AI Analyst</h2>
                <p>
                  Ask about departmental backlogs, DBSCAN hotspots, SLA compliance risks, Random Forest predictive zones,
                  and recommended administrative priorities. Recommendations remain advisory only.
                </p>

                <div className="analyst-quick-questions">
                  {QUICK_QUESTIONS.map((q, idx) => (
                    <button
                      type="button"
                      key={idx}
                      className="analyst-quick-btn"
                      onClick={() => handleSend(q.query)}
                    >
                      <span>{q.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, index) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id || index} className="analyst-turn-user">
                      <div className="analyst-user-bubble" style={{ background: 'var(--ui-primary)' }}>
                        <div>{msg.content}</div>
                        <div className="analyst-user-time">
                          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                    </div>
                  );
                }

                const answer = msg.answer || {};
                const copyText = [
                  answer.summary || '',
                  ...(answer.keyFindings || []),
                  ...(answer.recommendations || [])
                ].filter(Boolean).join('\n');

                return (
                  <div key={msg.id || index} className="analyst-turn-assistant">
                    <div className="analyst-turn-header">
                      <div className="analyst-avatar-badge">
                        <BrainIcon size={16} />
                        <span>AI Analyst</span>
                        {msg.intent && (
                          <span className="cc-badge ai">{msg.intent.replace(/_/g, ' ')}</span>
                        )}
                      </div>
                      <div className="analyst-turn-meta">
                        {msg.metadata?.latencyMs && <span>{msg.metadata.latencyMs}ms</span>}
                        {msg.metadata?.cached && <span>• Cached</span>}
                        <span>• {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(copyText, index)}
                          className="cc-btn cc-btn-secondary cc-btn-sm"
                        >
                          {copiedIndex === index ? '✓ Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    {msg.available === false && (
                      <div className="cc-caption-text" style={{ color: 'var(--ui-warning)', fontWeight: 600 }}>
                        Gemini LLM unavailable — displaying deterministic metrics grounded in verified database records.
                      </div>
                    )}

                    {/* Direct Summary */}
                    {answer.summary && <p className="analyst-simple-text">{answer.summary}</p>}

                    {/* Key Findings */}
                    {Array.isArray(answer.keyFindings) && answer.keyFindings.length > 0 && (
                      <ul className="analyst-simple-list">
                        {answer.keyFindings.map((kf, ki) => (
                          <li key={ki}>{kf}</li>
                        ))}
                      </ul>
                    )}

                    {/* Clean Data Evidence Cards */}
                    {Array.isArray(answer.supportingMetrics) && answer.supportingMetrics.length > 0 && (
                      <div className="analyst-metrics-grid">
                        {answer.supportingMetrics.map((sm, si) => (
                          <div key={si} className="analyst-metric-chip">
                            <span className="analyst-metric-label">{sm.label}</span>
                            <span className="analyst-metric-value">{sm.value}</span>
                            {sm.context && <span className="analyst-metric-context">{sm.context}</span>}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Analytical Hypotheses */}
                    {Array.isArray(answer.insights) && answer.insights.length > 0 && (
                      <div style={{ fontSize: 13, color: 'var(--ui-text-secondary)', borderLeft: '3px solid var(--ui-border-strong)', paddingLeft: 10 }}>
                        {answer.insights.map((ins, ii) => (
                          <div key={ii} style={{ marginBottom: 4 }}>{ins}</div>
                        ))}
                      </div>
                    )}

                    {/* Advisory Recommendations */}
                    {Array.isArray(answer.recommendations) && answer.recommendations.length > 0 && (
                      <div style={{ fontSize: 13, color: 'var(--ui-heading)', background: 'var(--ui-bg)', border: '1px solid var(--ui-border)', borderRadius: 8, padding: '10px 12px' }}>
                        {answer.recommendations.map((rec, ri) => (
                          <div key={ri} style={{ marginBottom: 3 }}>{rec}</div>
                        ))}
                      </div>
                    )}

                    {/* Sources */}
                    {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                      <div className="analyst-sources-row">
                        {msg.sources.map((src, sci) => (
                          <span key={sci} className="analyst-source-tag" title={src.description}>
                            ✓ {src.source}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Follow-ups */}
                    {Array.isArray(msg.followUpSuggestions) && msg.followUpSuggestions.length > 0 && (
                      <div className="analyst-followups-row">
                        {msg.followUpSuggestions.map((fu, fi) => (
                          <button
                            type="button"
                            key={fi}
                            className="analyst-followup-pill"
                            onClick={() => handleSend(fu)}
                          >
                            {fu}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {loading && (
              <div className="analyst-typing-indicator" aria-label="AI Analyst is reasoning">
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span style={{ fontSize: 12, color: 'var(--ui-ai)', fontWeight: 600, marginLeft: 6 }}>
                  Querying verified intelligence subsystems...
                </span>
              </div>
            )}
          </div>

          <div className="analyst-input-area">
            <div className="analyst-input-box">
              <textarea
                ref={textareaRef}
                className="analyst-textarea"
                rows={1}
                placeholder="Ask anything about municipal issues, backlogs, hotspots, or predictions..."
                value={inputValue}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                maxLength={1000}
                disabled={loading}
              />
              <button
                type="button"
                onClick={() => handleSend(inputValue)}
                disabled={loading || !inputValue.trim()}
                className="cc-btn cc-btn-primary cc-btn-sm"
                aria-label="Send message"
              >
                <span>Send</span>
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--ui-text-secondary)', padding: '0 4px' }}>
              <span>Advisory intelligence only — grounded in backend database metrics</span>
              <span>{inputValue.length}/1000</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminAIAnalyst;
