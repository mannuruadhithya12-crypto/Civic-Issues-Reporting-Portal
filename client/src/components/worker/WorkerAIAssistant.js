/**
 * client/src/components/worker/WorkerAIAssistant.js
 * Production-ready Field Worker AI Assistant component for CivicConnect.
 * Integrates directly with G1-G7 intelligence and G8 Worker Assistant APIs.
 */

import React, { useState, useEffect, useContext, useRef } from 'react';
import { AuthContext } from '../../context/AuthContext';
import api from '../../services/api';
import '../../styles/workerAIAssistant.css';

const QUICK_PROMPT_CHIPS = [
  { label: '📋 My Assigned Tasks', prompt: 'Show my assigned tasks', requiresTask: false },
  { label: '⚡ Which Task First?', prompt: 'Which task needs attention first?', requiresTask: false },
  { label: '🔍 Explain Current Task', prompt: 'Explain my current task', requiresTask: true },
  { label: '📍 Navigate to Site', prompt: 'Navigate to my assigned issue', requiresTask: true },
  { label: '🧰 Tools & Materials', prompt: 'What materials might be needed?', requiresTask: true },
  { label: '⚠️ Safety Precautions', prompt: 'Explain the safety precautions', requiresTask: true },
  { label: '📝 Progress Update', prompt: 'Prepare a progress update', requiresTask: true },
  { label: '✅ Draft Completion', prompt: 'Draft a completion report', requiresTask: true },
  { label: '🚨 Report Blocked Task', prompt: 'Help me report a blocked task', requiresTask: true }
];

const WorkerAIAssistant = () => {
  const { user } = useContext(AuthContext);

  const [tasks, setTasks] = useState([]);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [taskDrawerOpen, setTaskDrawerOpen] = useState(false);

  const [conversationId, setConversationId] = useState(() => `conv_worker_${Date.now()}`);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hello ${user?.name || 'Field Worker'}! I am your Field Operations Assistant. I can help you prioritize assigned tasks, check navigation and coordinates, verify safety PPE & SOPs, draft completion reports, and prepare supervisor escalations.`,
      intent: 'WORKER_OVERVIEW',
      answer: {
        summary: `Ready for field operations. Select an assigned task or ask any question to get started.`,
        keyFindings: [
          'All guidance is grounded in your verified assigned tasks.',
          'Never start work without mandatory PPE and proper work zone traffic controls.'
        ],
        recommendations: [
          'Select a task from the sidebar or click a prompt chip below.'
        ],
        safetyWarnings: [],
        limitations: ['Advisory field assistant — official task completion and status changes must be confirmed by you.']
      },
      timestamp: new Date()
    }
  ]);

  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [copiedDraft, setCopiedDraft] = useState(null);

  // History Drawer State
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);

  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  useEffect(() => {
    fetchAssignedTasks();
  }, []);

  const fetchAssignedTasks = async () => {
    setTasksLoading(true);
    try {
      const res = await api.get('/worker/ai-assistant/tasks');
      if (res.data?.success && Array.isArray(res.data.tasks)) {
        setTasks(res.data.tasks);
        const freshTasks = res.data.tasks;
        setSelectedTaskId(prevId => {
          if (freshTasks.length === 0) return null;
          const stillValid = freshTasks.some(t => t._id === prevId);
          return stillValid ? prevId : freshTasks[0]._id;
        });
      }
    } catch (err) {
      console.warn('Failed to load worker tasks for assistant:', err.message);
    } finally {
      setTasksLoading(false);
    }
  };

  const fetchConversations = async () => {
    setConversationsLoading(true);
    try {
      const res = await api.get('/worker/ai-assistant/conversations');
      if (res.data?.success && Array.isArray(res.data.conversations)) {
        setConversations(res.data.conversations);
      }
    } catch (err) {
      console.warn('Failed to load past conversations:', err.message);
    } finally {
      setConversationsLoading(false);
    }
  };

  const handleOpenHistory = () => {
    setHistoryModalOpen(true);
    fetchConversations();
  };

  const handleSelectConversation = async (convId) => {
    try {
      const res = await api.get(`/worker/ai-assistant/conversations/${convId}`);
      if (res.data?.success && res.data.messages) {
        setConversationId(res.data.conversationId);
        if (res.data.activeTaskId) {
          setSelectedTaskId(res.data.activeTaskId);
        }
        setMessages(res.data.messages);
        setHistoryModalOpen(false);
      }
    } catch (err) {
      setError('Unable to load past conversation.');
    }
  };

  const handleNewSession = () => {
    const newId = `conv_worker_${Date.now()}`;
    setConversationId(newId);
    setMessages([
      {
        id: `welcome_${Date.now()}`,
        role: 'assistant',
        content: `New session started. How can I assist you with your field tasks today?`,
        intent: 'WORKER_OVERVIEW',
        answer: {
          summary: 'Ready for a new task inquiry.',
          keyFindings: [],
          recommendations: ['Select an active task or ask for an overview of your shift.'],
          safetyWarnings: [],
          limitations: []
        },
        timestamp: new Date()
      }
    ]);
  };

  const handleSendMessage = async (textToSend = null) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || loading) return;

    setError(null);
    setInputMessage('');

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await api.post('/worker/ai-assistant/chat', {
        message: text,
        conversationId,
        taskId: selectedTaskId
      });

      if (res.data && res.data.success) {
        const assistantMsg = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: res.data.answer?.summary || 'Guidance processed.',
          intent: res.data.intent,
          answer: res.data.answer,
          navigation: res.data.navigation,
          completionDraft: res.data.completionDraft,
          escalationDraft: res.data.escalationDraft,
          guidance: res.data.guidance,
          suggestedActions: res.data.suggestedActions,
          sources: res.data.sources,
          metadata: res.data.metadata,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, assistantMsg]);
      } else {
        throw new Error(res.data?.message || 'Unexpected response format.');
      }
    } catch (err) {
      console.error('Worker Assistant request error:', err);
      const errMsg = err.response?.data?.message || err.message || 'Failed to reach Worker AI Assistant.';
      setError(errMsg);

      setMessages(prev => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `Service Notice: ${errMsg}`,
          intent: 'UNKNOWN',
          answer: {
            summary: 'Unable to connect to assistant service. Please check network connectivity or try again shortly.',
            keyFindings: [],
            recommendations: ['Check assigned tasks manually on the dashboard.'],
            safetyWarnings: [],
            limitations: ['Network or service error encountered.']
          },
          timestamp: new Date()
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyDraft = (text, draftType = 'draft') => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedDraft(draftType);
    setTimeout(() => setCopiedDraft(null), 2500);
  };

  const activeTask = tasks.find(t => t._id === selectedTaskId);

  return (
    <div className="worker-assistant-container" data-testid="worker-ai-assistant">
      {/* 1. Header */}
      <header className="worker-assistant-header">
        <div className="worker-header-left">
          <div className="worker-avatar-badge" aria-label="Field Assistant">
            👷‍♂️
          </div>
          <div>
            <h1 className="worker-header-title">Field Worker AI Assistant</h1>
            <div className="worker-header-meta">
              <span>{user?.name || 'Field Specialist'}</span>
              <span className="worker-badge-tag dept">{user?.department || 'Field Operations'}</span>
              <span className="worker-badge-tag status">● Active Duty</span>
            </div>
          </div>
        </div>

        <div className="worker-header-actions">
          <button
            type="button"
            className="worker-btn-secondary"
            onClick={handleNewSession}
            title="Start new conversation session"
          >
            ➕ New Session
          </button>
          <button
            type="button"
            className="worker-btn-secondary"
            onClick={handleOpenHistory}
            title="View past sessions"
          >
            📜 History
          </button>
        </div>
      </header>

      {/* 2. Main Grid: Sidebar + Chat */}
      <div className="worker-assistant-main">
        {/* Left Column: Assigned Tasks Selector */}
        <aside className={`worker-tasks-sidebar ${taskDrawerOpen ? '' : 'drawer-collapsed'}`} aria-label="Assigned Tasks">
          <div className="sidebar-header">
            <h2 className="sidebar-title">
              <span>📌</span> Assigned Queue ({tasks.length})
            </h2>
            <button
              type="button"
              onClick={fetchAssignedTasks}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--w-primary)', fontWeight: 700, fontSize: '0.775rem' }}
            >
              Refresh
            </button>
          </div>

          <div className="task-list-scroll">
            {tasksLoading ? (
              <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--w-text-muted)', fontSize: '0.85rem' }}>
                Loading assigned tasks...
              </div>
            ) : tasks.length === 0 ? (
              <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--w-text-muted)', fontSize: '0.85rem' }}>
                No active tasks currently assigned to your queue.
              </div>
            ) : (
              tasks.map(t => {
                const isActive = t._id === selectedTaskId;
                return (
                  <div
                    key={t._id}
                    className={`worker-task-card ${isActive ? 'active' : ''}`}
                    onClick={() => setSelectedTaskId(t._id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') setSelectedTaskId(t._id); }}
                    aria-pressed={isActive}
                  >
                    <div className="task-card-top">
                      <span className={`priority-pill ${t.priority || 'normal'}`}>
                        {t.priority}
                      </span>
                      <span className="status-indicator">
                        {t.status}
                      </span>
                    </div>
                    <div className="task-card-title">{t.title}</div>
                    <div className="task-card-loc">
                      <span>📍</span> {t.locationName || 'Location on order'}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {activeTask && (
            <div style={{ padding: '0.75rem', background: '#F8FAFC', borderTop: '1px solid var(--w-border)', fontSize: '0.75rem', color: 'var(--w-text-sub)' }}>
              <strong>Selected:</strong> #{activeTask._id.slice(-6)} ({activeTask.department})
            </div>
          )}
        </aside>

        {/* Right Column: Chat Interface */}
        <main className="worker-chat-pane" aria-label="Field Chat Interface">
          <div className="chat-banner-disclaimer">
            <span>AI-assisted draft — review the suggested changes before applying. Guidance is advisory and must not replace approved departmental procedures.</span>
            <button
              type="button"
              className="worker-btn-secondary"
              style={{ marginLeft: 'auto', minHeight: 30, padding: '0.2rem 0.6rem', fontSize: '0.75rem' }}
              onClick={() => setTaskDrawerOpen((prev) => !prev)}
            >
              {taskDrawerOpen ? 'Hide Queue' : `Task Queue (${tasks.length})`}
            </button>
          </div>


          {/* Error Banner */}
          {error && (
            <div style={{ background: '#FEE2E2', borderBottom: '1px solid #FCA5A5', color: '#991B1B', padding: '0.5rem 1rem', fontSize: '0.825rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>⚠️ {error}</span>
              <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', color: '#991B1B', fontWeight: 800, cursor: 'pointer' }}>✕</button>
            </div>
          )}

          {/* Message Stream */}
          <div className="chat-message-stream" role="log" aria-live="polite">
            {messages.map(msg => {
              const isAssistant = msg.role === 'assistant';
              return (
                <div key={msg.id} className={`chat-bubble ${isAssistant ? 'assistant' : 'user'}`}>
                  <div className="bubble-content">
                    {msg.content}



                    {/* Navigation Guidance Card */}
                    {isAssistant && msg.navigation && (
                      <div className="nav-action-card">
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1E40AF', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span>📍</span> Navigation & GPS Location
                          </div>
                          <div style={{ fontSize: '0.775rem', color: '#1E3A8A', marginTop: '2px' }}>
                            {msg.navigation.coordinatesValid
                              ? `Coordinates: [Latitude ${msg.navigation.lat}, Longitude ${msg.navigation.lng}]`
                              : 'Exact GPS not recorded; refer to address below.'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '1px' }}>
                            {msg.navigation.locationName}
                          </div>
                        </div>

                        {msg.navigation.googleMapsUrl && (
                          <a
                            href={msg.navigation.googleMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="nav-btn"
                          >
                            <span>🧭</span> Open Navigation
                          </a>
                        )}
                      </div>
                    )}

                    {/* Recommended Tools & Materials Card */}
                    {isAssistant && msg.guidance && (msg.guidance.requiredTools?.length > 0 || msg.guidance.ppe?.length > 0) && (
                      <div style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '1rem', marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0F172A', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span>🧰</span> Recommended Tools & Materials ({msg.guidance.category || msg.guidance.department})
                          </span>
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: '#E2E8F0', color: '#334155' }}>
                            Depot SOP
                          </span>
                        </div>

                        {msg.guidance.requiredTools && msg.guidance.requiredTools.length > 0 && (
                          <div>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>Essential Tools & Equipment:</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              {msg.guidance.requiredTools.map((tool, tIdx) => (
                                <span key={tIdx} style={{ fontSize: '0.75rem', background: '#FFFFFF', border: '1px solid #CBD5E1', padding: '3px 8px', borderRadius: '6px', color: '#1E293B' }}>
                                  🔨 {tool}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {msg.guidance.ppe && msg.guidance.ppe.length > 0 && (
                          <div>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>Required Protective Gear (PPE):</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              {msg.guidance.ppe.map((item, pIdx) => (
                                <span key={pIdx} style={{ fontSize: '0.75rem', background: '#EFF6FF', border: '1px solid #BFDBFE', padding: '3px 8px', borderRadius: '6px', color: '#1E40AF' }}>
                                  🦺 {item}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Safety Alert Card */}
                    {isAssistant && msg.answer?.safetyWarnings && msg.answer.safetyWarnings.length > 0 && (
                      <div className="safety-alert-card">
                        <div className="safety-alert-header">
                          <span>⚠️</span> MANDATORY SAFETY WARNINGS
                        </div>
                        <ul className="card-item-list" style={{ color: '#7F1D1D' }}>
                          {msg.answer.safetyWarnings.map((warn, wIdx) => (
                            <li key={wIdx}><strong>{warn}</strong></li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Completion Report Draft Card */}
                    {isAssistant && msg.completionDraft && (
                      <div className="completion-draft-card">
                        <div className="draft-header">
                          <div className="draft-title">
                            <span>📝</span> Work Completion Report Draft
                          </div>
                          <span className="draft-badge">Advisory Draft</span>
                        </div>

                        <div className="draft-original-box">
                          <div className="draft-original-label">Worker Field Notes:</div>
                          {msg.completionDraft.originalNotes}
                        </div>

                        <div style={{ fontSize: '0.825rem', color: '#166534', fontWeight: 600 }}>
                          <strong>Suggested Summary:</strong> {msg.completionDraft.suggestedSummary}
                        </div>

                        {msg.completionDraft.workPerformed && (
                          <div>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#15803D' }}>Work Executed:</div>
                            <ul className="card-item-list" style={{ color: '#166534', fontSize: '0.8rem' }}>
                              {msg.completionDraft.workPerformed.map((wp, wpIdx) => (
                                <li key={wpIdx}>{wp}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {msg.completionDraft.evidenceChecklist && (
                          <div>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#15803D' }}>Evidence Required:</div>
                            <ul className="card-item-list" style={{ color: '#166534', fontSize: '0.8rem' }}>
                              {msg.completionDraft.evidenceChecklist.map((ev, evIdx) => (
                                <li key={evIdx}>{ev}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.7rem', color: '#15803D' }}>
                            {msg.completionDraft.disclaimer}
                          </span>
                          <button
                            type="button"
                            className="copy-draft-btn"
                            onClick={() => handleCopyDraft(msg.completionDraft.suggestedSummary, 'completion')}
                          >
                            <span>📋</span> {copiedDraft === 'completion' ? 'Copied to Clipboard!' : 'Copy Summary'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Escalation Draft Card */}
                    {isAssistant && msg.escalationDraft && (
                      <div style={{ background: '#FFF7ED', border: '1.5px solid #FDBA74', borderRadius: '8px', padding: '0.85rem', marginTop: '0.6rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                          <span style={{ fontWeight: 800, color: '#C2410C', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span>🚨</span> Supervisor Escalation Advisory
                          </span>
                          <span style={{ background: '#FFEDD5', color: '#9A3412', fontSize: '0.7rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: '4px' }}>
                            {msg.escalationDraft.urgency?.toUpperCase()}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.825rem', color: '#431407', whiteSpace: 'pre-wrap', background: 'white', padding: '0.6rem', borderRadius: '6px', border: '1px solid #FED7AA' }}>
                          {msg.escalationDraft.suggestedMessage}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                          <button
                            type="button"
                            className="copy-draft-btn"
                            style={{ background: '#EA580C' }}
                            onClick={() => handleCopyDraft(msg.escalationDraft.suggestedMessage, 'escalation')}
                          >
                            <span>📋</span> {copiedDraft === 'escalation' ? 'Copied!' : 'Copy Escalation'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="bubble-meta">
                    <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="chat-bubble assistant">
                <div className="bubble-content" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ animation: 'spin 1s linear infinite' }}>⚙️</span>
                  <span>Analyzing task records and department procedures...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompt Chips */}
          <div className="worker-quick-chips" aria-label="Suggested Prompts">
            {QUICK_PROMPT_CHIPS.map((chip, cIdx) => (
              <button
                key={cIdx}
                type="button"
                className="chip-btn"
                onClick={() => handleSendMessage(chip.prompt)}
                disabled={loading || (!tasksLoading && tasks.length === 0 && chip.requiresTask)}
                title={(!tasksLoading && tasks.length === 0 && chip.requiresTask) ? 'Assign or select a task to enable task-specific prompts' : chip.label}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
          >
            <input
              type="text"
              className="chat-input-field"
              placeholder="Ask about tasks, priority, navigation, materials, safety, or progress..."
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              disabled={loading}
              maxLength={1200}
              aria-label="Worker Message Input"
            />
            <button
              type="submit"
              className="chat-send-btn"
              disabled={loading || !inputMessage.trim()}
              aria-label="Send Message"
            >
              <span>Send</span>
              <span>➤</span>
            </button>
          </form>
        </main>
      </div>

      {/* History Drawer Modal */}
      {historyModalOpen && (
        <div className="worker-history-modal-overlay" onClick={() => setHistoryModalOpen(false)}>
          <div className="worker-history-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Past Field Sessions</h3>
              <button className="modal-close-btn" onClick={() => setHistoryModalOpen(false)}>✕</button>
            </div>
            <div className="modal-body">
              {conversationsLoading ? (
                <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--w-text-muted)' }}>
                  Loading sessions...
                </div>
              ) : conversations.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--w-text-muted)' }}>
                  No saved conversations found for this worker account.
                </div>
              ) : (
                conversations.map(c => (
                  <div
                    key={c.conversationId}
                    className="history-session-item"
                    onClick={() => handleSelectConversation(c.conversationId)}
                  >
                    <div>
                      <div className="history-session-title">{c.title || 'Field Session'}</div>
                      <div className="history-session-meta">
                        {c.messageCount} messages • Last active: {new Date(c.lastActiveAt).toLocaleString()}
                      </div>
                    </div>
                    <span style={{ color: 'var(--w-primary)', fontWeight: 700, fontSize: '0.85rem' }}>Open →</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkerAIAssistant;
