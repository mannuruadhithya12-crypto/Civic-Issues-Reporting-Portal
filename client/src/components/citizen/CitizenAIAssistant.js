/**
 * client/src/components/citizen/CitizenAIAssistant.js
 * Conversational Citizen AI Assistant Workspace.
 * Helps residents draft high-clarity civic complaints, check personal issue status,
 * understand municipal SLAs, and avoid submitting duplicate reports.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import '../../styles/citizenAIAssistant.css';

const QUICK_PROMPTS = [
  {
    icon: '📝',
    title: 'Improve Complaint Draft',
    desc: 'Turn a brief complaint into a clear, professional description.',
    query: 'Help me improve this complaint description: There is a deep pothole on Main St near 4th Ave and it gets worse after rain.'
  },
  {
    icon: '🔍',
    title: 'Check My Reported Issues',
    desc: 'View recent complaints you have filed and their progress.',
    query: 'What is the current status of my reported issues?'
  },
  {
    icon: '⏱️',
    title: 'Turnaround Times & SLAs',
    desc: 'Learn expected resolution times across municipal departments.',
    query: 'What are the municipal turnaround times and SLA standards for road and water repairs?'
  },
  {
    icon: '📸',
    title: 'Evidence & Photo Tips',
    desc: 'What pictures help field crews locate and fix problems fastest.',
    query: 'What photo evidence should I include when reporting a civic issue?'
  },
  {
    icon: '🚦',
    title: 'Issue Status Stages',
    desc: 'Understand the lifecycle from reported to verified, assigned, and resolved.',
    query: 'What do the different issue status stages mean from reported to closed?'
  },
  {
    icon: '🔄',
    title: 'Check for Duplicates',
    desc: 'Avoid redundant filings and see if others reported your issue.',
    query: 'How do I check if an issue in my neighborhood has already been reported?'
  }
];

const POPULAR_DEPARTMENTS = [
  'Roads',
  'Potholes',
  'Waste',
  'Garbage overflow',
  'Water',
  'Water leakage',
  'Electricity',
  'Streetlight failures',
  'Parks',
  'Sanitation',
  'Drainage issues',
  'Public Safety',
  'Other'
];

const CitizenAIAssistant = () => {
  const navigate = useNavigate();

  // Mode: 'chat' | 'improver'
  const [activeTab, setActiveTab] = useState('chat');

  // Conversational state
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [conversationId, setConversationId] = useState(null);
  const [copiedDraft, setCopiedDraft] = useState(false);

  // Dedicated smart improver form state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftCategory, setDraftCategory] = useState('Roads');
  const [improverResult, setImproverResult] = useState(null);
  const [improverLoading, setImproverLoading] = useState(false);

  const scrollRef = useRef(null);
  const textareaRef = useRef(null);

  // Auto-scroll to bottom of chat
  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  // Adjust textarea height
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

  // Primary send handler
  const handleSend = async (textToSend) => {
    const text = (textToSend || inputValue).trim();
    if (!text || loading) return;

    setError(null);
    setInputValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    // Add user message to UI
    const userMsg = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: text
    };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    try {
      const payload = {
        message: text,
        conversationId
      };

      const res = await api.post('/citizen/ai-assistant/chat', payload);

      if (res.data?.success) {
        if (!conversationId && res.data.conversationId) {
          setConversationId(res.data.conversationId);
        }

        const assistantMsg = {
          id: `ast-${Date.now()}`,
          role: 'assistant',
          content: res.data.answer,
          intent: res.data.intent,
          improvedReport: res.data.improvedReport,
          issues: res.data.issues || [],
          duplicates: res.data.duplicates || [],
          suggestedActions: res.data.suggestedActions || [],
          evidenceGuidance: res.data.evidenceGuidance || [],
          followUpSuggestions: res.data.followUpSuggestions || []
        };

        setMessages(prev => [...prev, assistantMsg]);
      } else {
        throw new Error(res.data?.message || 'Unexpected response format');
      }
    } catch (err) {
      console.error('Citizen Assistant error:', err);
      const errMsg = err.response?.data?.message || err.message || 'Failed to reach Citizen Assistant.';
      setError(errMsg);
      setMessages(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ Note: ${errMsg} Please check your connection or try again.`
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Dedicated smart improver analyze handler
  const handleAnalyzeDraft = async (e) => {
    e.preventDefault();
    if (!draftTitle && !draftDesc) {
      setError('Please provide at least a title or description to improve.');
      return;
    }

    setError(null);
    setImproverLoading(true);
    setImproverResult(null);

    try {
      const res = await api.post('/citizen/ai-assistant/improve-report', {
        title: draftTitle,
        description: draftDesc,
        category: draftCategory
      });

      if (res.data?.success) {
        setImproverResult(res.data);
      } else {
        throw new Error(res.data?.message || 'Failed to improve report');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to improve report');
    } finally {
      setImproverLoading(false);
    }
  };

  const handleUseDraftInReport = (report) => {
    navigate('/submit', {
      state: {
        prefillTitle: report.improvedTitle || report.originalTitle,
        prefillDescription: report.improvedDescription || report.originalDescription,
        prefillCategory: report.suggestedDepartment || report.suggestedCategory || 'Roads'
      }
    });
  };

  const handleCopyText = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedDraft(true);
    setTimeout(() => setCopiedDraft(false), 2000);
  };

  const handleClearChat = async () => {
    if (conversationId) {
      try {
        await api.delete(`/citizen/ai-assistant/conversations/${conversationId}`);
      } catch (e) {
        // Silently clear local UI
      }
    }
    setMessages([]);
    setConversationId(null);
    setError(null);
  };

  return (
    <div className="citizen-assistant-container">
      {/* Header Bar */}
      <div className="ca-header">
        <div className="ca-header-left">
          <div className="ca-avatar-badge" aria-label="AI Icon">🤖</div>
          <div>
            <h1>Citizen AI Assistant</h1>
            <p>Smart complaint drafting, tracking, municipal SLAs, and civic guidance</p>
          </div>
        </div>

        <div className="ca-header-actions">
          <button
            type="button"
            className={`ca-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            💬 Chat Assistant
          </button>
          <button
            type="button"
            className={`ca-tab-btn ${activeTab === 'improver' ? 'active' : ''}`}
            onClick={() => setActiveTab('improver')}
          >
            ✍️ Smart Draft Improver
          </button>
          {messages.length > 0 && activeTab === 'chat' && (
            <button
              type="button"
              className="ca-btn-clear"
              onClick={handleClearChat}
              title="Clear conversation"
            >
              Clear Chat
            </button>
          )}
        </div>
      </div>

      {error && (
        <div style={{
          padding: '12px 16px',
          background: '#fee2e2',
          border: '1px solid #f87171',
          borderRadius: '10px',
          color: '#b91c1c',
          fontSize: '13px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer', fontWeight: 'bold' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* MODE 1: CHAT ASSISTANT */}
      {activeTab === 'chat' && (
        <div className="ca-chat-wrapper">
          <div className="ca-messages-viewport" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="ca-welcome">
                <div className="ca-welcome-icon">🏛️</div>
                <h2>How can I assist your civic reporting today?</h2>
                <p>
                  I can help you write a clear complaint description, find the right department,
                  check the status of your existing issues, or explain city turnaround times.
                </p>

                <div className="ca-quick-grid">
                  {QUICK_PROMPTS.map((qp, idx) => (
                    <div
                      key={idx}
                      className="ca-quick-card"
                      onClick={() => handleSend(qp.query)}
                    >
                      <div className="ca-quick-card-icon">{qp.icon}</div>
                      <div className="ca-quick-card-title">{qp.title}</div>
                      <div className="ca-quick-card-desc">{qp.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className={`ca-message ${msg.role}`}>
                  <div className="ca-msg-avatar">
                    {msg.role === 'user' ? '👤' : '🤖'}
                  </div>

                  <div className="ca-msg-bubble">
                    <div>{msg.content}</div>

                    {/* SMART REPORTING DIFF CARD */}
                    {msg.improvedReport && (
                      <div className="ca-diff-card">
                        <div className="ca-diff-badge">
                          AI-assisted draft — review the suggested changes before applying.
                        </div>

                        <div className="ca-diff-comparison">
                          <div className="ca-diff-pane original">
                            <div className="ca-diff-pane-label">Original Draft</div>
                            <div className="ca-diff-title">
                              {msg.improvedReport.originalTitle || 'No title provided'}
                            </div>
                            <div className="ca-diff-desc">
                              {msg.improvedReport.originalDescription || 'No description provided'}
                            </div>
                          </div>

                          <div className="ca-diff-pane improved">
                            <div className="ca-diff-pane-label">
                              Suggested Improvement ({msg.improvedReport.suggestedDepartment || 'Roads'})
                            </div>
                            <div className="ca-diff-title">
                              {msg.improvedReport.improvedTitle}
                            </div>
                            <div className="ca-diff-desc">
                              {msg.improvedReport.improvedDescription}
                            </div>
                          </div>
                        </div>

                        {msg.improvedReport.factualDiffs && msg.improvedReport.factualDiffs.length > 0 && (
                          <div style={{ fontSize: '11px', color: '#059669', background: '#ecfdf5', padding: '8px 12px', borderRadius: '8px' }}>
                            <strong>Preservation Notes:</strong> {msg.improvedReport.factualDiffs.join(' • ')}
                          </div>
                        )}

                        <div className="ca-diff-actions">
                          <button
                            type="button"
                            className="ca-btn-use-draft"
                            onClick={() => handleUseDraftInReport(msg.improvedReport)}
                          >
                            🚀 Use in New Report
                          </button>
                          <button
                            type="button"
                            className="ca-btn-copy"
                            onClick={() => handleCopyText(`${msg.improvedReport.improvedTitle}\n\n${msg.improvedReport.improvedDescription}`)}
                          >
                            {copiedDraft ? '✓ Copied!' : '📋 Copy Draft'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* CITIZEN ISSUES STATUS CARDS */}
                    {msg.issues && msg.issues.length > 0 && (
                      <div className="ca-issues-list">
                        <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                          Your Recent Reports
                        </div>
                        {msg.issues.map((iss) => (
                          <div key={iss.issueId || iss._id} className="ca-issue-card">
                            <div className="ca-issue-details">
                              <h4>{iss.title}</h4>
                              <div className="ca-issue-meta">
                                <span>🏢 {iss.department}</span>
                                <span>📍 {iss.locationName || 'Location on map'}</span>
                                <span>📅 {new Date(iss.createdAt).toLocaleDateString()}</span>
                              </div>
                            </div>
                            <span className={`ca-status-pill ca-status-${iss.status || 'reported'}`}>
                              {iss.status || 'reported'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* NEARBY DUPLICATE ALERTS */}
                    {msg.duplicates && msg.duplicates.length > 0 && (
                      <div style={{
                        padding: '12px 14px',
                        background: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        borderRadius: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px'
                      }}>
                        <div style={{ fontSize: '12px', fontWeight: '700', color: '#1e40af' }}>
                          ℹ️ Similar reports detected nearby ({msg.duplicates.length})
                        </div>
                        <div style={{ fontSize: '11px', color: '#3b82f6' }}>
                          Checking existing tickets helps avoid redundant dispatch for municipal crews.
                        </div>
                      </div>
                    )}

                    {/* EVIDENCE TIPS */}
                    {msg.evidenceGuidance && msg.evidenceGuidance.length > 0 && (
                      <div style={{
                        padding: '10px 14px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#475569'
                      }}>
                        <strong>📸 Photo Recommendation:</strong> {msg.evidenceGuidance[0]}
                      </div>
                    )}

                    {/* FOLLOW-UP SUGGESTIONS CHIPS */}
                    {msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
                      <div className="ca-suggestions">
                        <span className="ca-suggestions-label">Suggested follow-ups</span>
                        <div className="ca-chips-container">
                          {msg.followUpSuggestions.map((suggestion, sIdx) => (
                            <button
                              key={sIdx}
                              type="button"
                              className="ca-chip"
                              onClick={() => handleSend(suggestion)}
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="ca-message assistant">
                <div className="ca-msg-avatar">🤖</div>
                <div className="ca-msg-bubble" style={{ color: '#64748b', fontStyle: 'italic' }}>
                  Synthesizing civic guidance and checking verified platform data...
                </div>
              </div>
            )}
          </div>

          {/* Chat Input Bar */}
          <div className="ca-input-bar">
            <textarea
              ref={textareaRef}
              className="ca-textarea"
              placeholder="Ask a question, describe an issue, or ask for turnaround times... (Press Enter to send)"
              value={inputValue}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              rows={1}
            />
            <button
              type="button"
              className="ca-btn-send"
              onClick={() => handleSend(inputValue)}
              disabled={loading || !inputValue.trim()}
            >
              Send
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: SMART DRAFT IMPROVER */}
      {activeTab === 'improver' && (
        <div className="ca-improver-pane">
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: '800', margin: '0 0 6px 0' }}>
              Smart Complaint Enhancement Tool
            </h2>
            <p style={{ fontSize: '13px', color: '#64748b', margin: 0 }}>
              Type your raw complaint notes. The AI will structure them, recommend the correct department,
              and prepare an AI-assisted draft — review the suggested changes before applying.
            </p>
          </div>

          <form onSubmit={handleAnalyzeDraft} className="ca-improver-form">
            <div className="ca-form-group">
              <label>Draft Title</label>
              <input
                type="text"
                className="ca-input"
                placeholder="e.g. big hole in street"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
              />
            </div>

            <div className="ca-form-group">
              <label>Complaint Description</label>
              <textarea
                className="ca-textarea"
                rows={4}
                placeholder="e.g. Water is leaking out of the pipe near 5th and Elm since yesterday. Pavement is cracking."
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
              />
            </div>

            <div className="ca-form-group">
              <label>Suspected Category</label>
              <select
                className="ca-select"
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value)}
              >
                {POPULAR_DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="ca-btn-use-draft"
              disabled={improverLoading || (!draftTitle && !draftDesc)}
              style={{ alignSelf: 'flex-start' }}
            >
              {improverLoading ? 'Analyzing & Structuring...' : '✨ Enhance Complaint Draft'}
            </button>
          </form>

          {improverResult && (
            <div className="ca-diff-card" style={{ marginTop: '16px' }}>
              <div className="ca-diff-badge">
                AI-assisted draft — review the suggested changes before applying.
              </div>

              <div className="ca-diff-comparison">
                <div className="ca-diff-pane original">
                  <div className="ca-diff-pane-label">Your Input</div>
                  <div className="ca-diff-title">{improverResult.originalTitle || 'No title'}</div>
                  <div className="ca-diff-desc">{improverResult.originalDescription || 'No description'}</div>
                </div>

                <div className="ca-diff-pane improved">
                  <div className="ca-diff-pane-label">
                    AI Improved ({improverResult.suggestedDepartment})
                  </div>
                  <div className="ca-diff-title">{improverResult.improvedTitle}</div>
                  <div className="ca-diff-desc">{improverResult.improvedDescription}</div>
                </div>
              </div>

              {improverResult.factualDiffs && improverResult.factualDiffs.length > 0 && (
                <div style={{ fontSize: '11px', color: '#059669', background: '#ecfdf5', padding: '10px 14px', borderRadius: '8px' }}>
                  <strong>Preservation Guarantees:</strong>
                  <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                    {improverResult.factualDiffs.map((diff, dIdx) => (
                      <li key={dIdx}>{diff}</li>
                    ))}
                  </ul>
                </div>
              )}

              {improverResult.clarityTips && improverResult.clarityTips.length > 0 && (
                <div style={{ fontSize: '12px', color: '#475569', background: '#f8fafc', padding: '10px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <strong>💡 Clarity Advice:</strong> {improverResult.clarityTips.join(' ')}
                </div>
              )}

              <div className="ca-diff-actions">
                <button
                  type="button"
                  className="ca-btn-use-draft"
                  onClick={() => handleUseDraftInReport(improverResult)}
                >
                  🚀 Use This in New Report
                </button>
                <button
                  type="button"
                  className="ca-btn-copy"
                  onClick={() => handleCopyText(`${improverResult.improvedTitle}\n\n${improverResult.improvedDescription}`)}
                >
                  {copiedDraft ? '✓ Copied!' : '📋 Copy Draft'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CitizenAIAssistant;

