/**
 * server/controllers/workerAssistantController.js
 * Controller handling field worker conversational AI assistant interactions.
 * Strictly enforces worker role authorization, task ownership verification,
 * and database isolation.
 */

'use strict';

const crypto = require('crypto');
const {
  consultWorkerAssistant,
  getWorkerTasks,
  getWorkerTaskById,
  generateCompletionReportDraft,
  generateEscalationDraft
} = require('../services/gemini/workerAssistant');
const WorkerAIConversation = require('../models/WorkerAIConversation');

/**
 * In-memory rate limiting map for worker assistant calls.
 * 60 requests per 1-minute window per authenticated worker.
 */
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;

function checkWorkerRateLimit(workerId) {
  const now = Date.now();
  const record = rateLimitMap.get(workerId.toString());

  if (!record || now > record.resetAt) {
    rateLimitMap.set(workerId.toString(), { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }

  if (record.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, retryAfterMs: record.resetAt - now };
  }

  record.count += 1;
  return { allowed: true };
}

/**
 * POST /api/worker/ai-assistant/chat
 * Primary conversational endpoint for authenticated field workers.
 */
exports.chat = async (req, res) => {
  try {
    const worker = req.user;
    if (!worker || worker.role !== 'worker') {
      try {
        const { aiGovernanceService } = require('../services/aiGovernance');
        aiGovernanceService.recordSecurityEvent({
          threatType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
          severity: 'HIGH',
          sanitizedVector: 'Non-worker account attempted to access worker assistant',
          actorId: worker?._id ? worker._id.toString() : 'anonymous',
          actorRole: worker?.role || 'unauthenticated',
          mitigationAction: 'REJECTED_WITH_403'
        });
      } catch (e) {}
      return res.status(403).json({
        success: false,
        message: 'Worker authorization required: Access restricted to field worker accounts.'
      });
    }

    // Rate limiting check
    const rateCheck = checkWorkerRateLimit(worker._id);
    if (!rateCheck.allowed) {
      try {
        const { aiGovernanceService } = require('../services/aiGovernance');
        aiGovernanceService.recordSecurityEvent({
          threatType: 'RATE_LIMIT_VIOLATION',
          severity: 'MEDIUM',
          sanitizedVector: `Worker exceeded rate limit (retryAfterMs: ${rateCheck.retryAfterMs})`,
          actorId: worker._id.toString(),
          actorRole: 'worker',
          mitigationAction: 'RATE_LIMITED_429'
        });
      } catch (e) {}
      return res.status(429).json({
        success: false,
        message: `Worker assistant rate limit exceeded. Please wait ${Math.ceil(rateCheck.retryAfterMs / 1000)} seconds before trying again.`
      });
    }

    const { message, conversationId, taskId } = req.body || {};

    // 1. Validate Input
    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Worker message is required and cannot be empty.'
      });
    }

    if (message.length > 1200) {
      return res.status(400).json({
        success: false,
        message: 'Message length exceeds maximum allowed limit of 1200 characters.'
      });
    }

    // 2. Strict Task Ownership Validation if taskId supplied
    let verifiedTaskId = null;
    if (taskId) {
      const task = await getWorkerTaskById(worker._id, taskId);
      if (!task) {
        try {
          const { aiGovernanceService } = require('../services/aiGovernance');
          aiGovernanceService.recordSecurityEvent({
            threatType: 'CROSS_WORKER_VIOLATION',
            severity: 'HIGH',
            sanitizedVector: 'Worker attempted to query unowned or invalid taskId',
            actorId: worker._id.toString(),
            actorRole: 'worker',
            mitigationAction: 'BLOCKED_ACCESS'
          });
        } catch (e) {}
        return res.status(404).json({
          success: false,
          message: 'Specified task not found or access denied.'
        });
      }
      verifiedTaskId = task._id;
    }

    // 3. Resolve active conversation session
    const resolvedConvId = conversationId || `conv_worker_${worker._id}_${Date.now()}`;
    const mongoose = require('mongoose');
    const isObjectId = mongoose.Types.ObjectId.isValid(resolvedConvId);
    let conversation = await WorkerAIConversation.findOne({
      workerId: worker._id,
      $or: [
        { conversationId: resolvedConvId },
        ...(isObjectId ? [{ _id: resolvedConvId }] : [])
      ]
    });

    // 3a. Re-verify active task authorization on every conversation turn:
    // If the task was reassigned or revoked while the conversation was open, invalidate access.
    if (!verifiedTaskId && conversation && conversation.activeTaskId) {
      const activeTaskOwned = await getWorkerTaskById(worker._id, conversation.activeTaskId);
      if (activeTaskOwned) {
        verifiedTaskId = activeTaskOwned._id;
      } else {
        conversation.activeTaskId = null;
        await conversation.save();
      }
    }

    let previousTurn = null;
    if (conversation && conversation.messages && conversation.messages.length > 0) {
      const lastMsg = conversation.messages[conversation.messages.length - 1];
      previousTurn = {
        role: lastMsg.role,
        intent: lastMsg.intent,
        summary: lastMsg.answer?.summary || ''
      };
    }

    // 4. Consult Worker Assistant Engine
    const result = await consultWorkerAssistant(worker, {
      message: message.trim(),
      taskId: verifiedTaskId,
      conversationId: resolvedConvId,
      previousTurn
    });

    // 5. Persist turn to conversation session
    try {
      const userMsg = {
        id: `msg_u_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        role: 'user',
        content: message.trim(),
        intent: result.intent,
        timestamp: new Date()
      };

      const assistantMsg = {
        id: `msg_a_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        role: 'assistant',
        content: result.answer?.summary || 'Task guidance provided.',
        intent: result.intent,
        answer: result.answer,
        tasks: (result.tasks || []).map(t => ({
          issueId: t._id,
          title: t.title,
          department: t.department,
          status: t.status,
          priority: t.priority,
          locationName: t.locationName,
          assignedAt: t.assignedAt,
          slaDeadline: t.slaDeadline
        })),
        completionDraft: result.completionDraft,
        escalationDraft: result.escalationDraft,
        navigation: result.navigation,
        guidance: result.guidance,
        suggestedActions: result.suggestedActions,
        sources: result.sources,
        metadata: result.metadata,
        timestamp: new Date()
      };

      if (!conversation) {
        const titleCandidate = verifiedTaskId
          ? `Task #${verifiedTaskId} Guidance`
          : message.trim().slice(0, 50);

        conversation = new WorkerAIConversation({
          conversationId: resolvedConvId,
          workerId: worker._id,
          title: titleCandidate,
          activeTaskId: verifiedTaskId,
          messages: [userMsg, assistantMsg],
          lastActiveAt: new Date()
        });
      } else {
        conversation.messages.push(userMsg, assistantMsg);
        // Keep last 30 turns max to bound memory
        if (conversation.messages.length > 30) {
          conversation.messages = conversation.messages.slice(-30);
        }
        if (verifiedTaskId) {
          conversation.activeTaskId = verifiedTaskId;
        }
        conversation.lastActiveAt = new Date();
      }

      await conversation.save();
    } catch (saveErr) {
      console.warn('[WorkerAssistantController] Conversation save warning:', saveErr.message);
    }

    return res.status(200).json(result);

  } catch (err) {
    console.error('[WorkerAssistantController] Error in chat:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to process worker assistant request.',
      error: err.message
    });
  }
};

/**
 * GET /api/worker/ai-assistant/tasks
 * Returns authenticated worker's assigned tasks (sanitized, no citizen PII).
 */
exports.getTasks = async (req, res) => {
  try {
    const worker = req.user;
    if (!worker || worker.role !== 'worker') {
      return res.status(403).json({
        success: false,
        message: 'Worker authorization required: Access restricted to field worker accounts.'
      });
    }

    const tasks = await getWorkerTasks(worker._id, req.query);

    return res.status(200).json({
      success: true,
      count: tasks.length,
      tasks
    });
  } catch (err) {
    console.error('[WorkerAssistantController] Error in getTasks:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve assigned tasks.',
      error: err.message
    });
  }
};

/**
 * GET /api/worker/ai-assistant/conversations
 * Lists the authenticated worker's conversation sessions.
 */
exports.getConversations = async (req, res) => {
  try {
    const worker = req.user;
    if (!worker || worker.role !== 'worker') {
      return res.status(403).json({
        success: false,
        message: 'Worker authorization required.'
      });
    }

    const conversations = await WorkerAIConversation.find({
      workerId: worker._id,
      isArchived: { $ne: true }
    })
      .sort({ lastActiveAt: -1 })
      .select('conversationId title activeTaskId lastActiveAt messages createdAt')
      .lean();

    const formatted = conversations.map(c => ({
      conversationId: c.conversationId,
      title: c.title,
      activeTaskId: c.activeTaskId,
      messageCount: c.messages?.length || 0,
      lastActiveAt: c.lastActiveAt,
      createdAt: c.createdAt
    }));

    return res.status(200).json({
      success: true,
      conversations: formatted
    });
  } catch (err) {
    console.error('[WorkerAssistantController] Error in getConversations:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve conversations.'
    });
  }
};

/**
 * GET /api/worker/ai-assistant/conversations/:conversationId
 * Retrieves full turn history for a specific worker conversation.
 */
exports.getConversationById = async (req, res) => {
  try {
    const worker = req.user;
    if (!worker || worker.role !== 'worker') {
      return res.status(403).json({
        success: false,
        message: 'Worker authorization required.'
      });
    }

    const { conversationId } = req.params;
    const conversation = await WorkerAIConversation.findOne({
      conversationId,
      workerId: worker._id
    }).lean();

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found or access denied.'
      });
    }

    return res.status(200).json({
      success: true,
      conversationId: conversation.conversationId,
      title: conversation.title,
      activeTaskId: conversation.activeTaskId,
      messages: conversation.messages,
      lastActiveAt: conversation.lastActiveAt,
      createdAt: conversation.createdAt
    });
  } catch (err) {
    console.error('[WorkerAssistantController] Error in getConversationById:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load conversation details.'
    });
  }
};

/**
 * DELETE /api/worker/ai-assistant/conversations/:conversationId
 * Deletes a worker conversation session.
 */
exports.deleteConversation = async (req, res) => {
  try {
    const worker = req.user;
    if (!worker || worker.role !== 'worker') {
      return res.status(403).json({
        success: false,
        message: 'Worker authorization required.'
      });
    }

    const { conversationId } = req.params;
    const deleted = await WorkerAIConversation.findOneAndDelete({
      conversationId,
      workerId: worker._id
    });

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found or access denied.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Conversation deleted successfully.'
    });
  } catch (err) {
    console.error('[WorkerAssistantController] Error in deleteConversation:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete conversation.'
    });
  }
};

/**
 * POST /api/worker/ai-assistant/completion-draft
 * Dedicated endpoint to generate a structured completion report draft from field notes.
 */
exports.createCompletionDraft = async (req, res) => {
  try {
    const worker = req.user;
    if (!worker || worker.role !== 'worker') {
      return res.status(403).json({
        success: false,
        message: 'Worker authorization required.'
      });
    }

    const { taskId, completionNotes = '', workPerformed = '', materialsUsed = '' } = req.body || {};

    if (!taskId) {
      return res.status(400).json({
        success: false,
        message: 'Task ID is required to generate completion draft.'
      });
    }

    const task = await getWorkerTaskById(worker._id, taskId);
    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found or access denied.'
      });
    }

    const combinedNotes = `${completionNotes} ${workPerformed} ${materialsUsed}`.trim();
    const draft = generateCompletionReportDraft(task, combinedNotes);

    return res.status(200).json({
      success: true,
      taskId: task._id,
      taskTitle: task.title,
      draft
    });
  } catch (err) {
    console.error('[WorkerAssistantController] Error in createCompletionDraft:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate completion report draft.',
      error: err.message
    });
  }
};

/**
 * POST /api/worker/ai-assistant/escalation-draft
 * Dedicated endpoint to draft a supervisor escalation request.
 */
exports.createEscalationDraft = async (req, res) => {
  try {
    const worker = req.user;
    if (!worker || worker.role !== 'worker') {
      return res.status(403).json({
        success: false,
        message: 'Worker authorization required.'
      });
    }

    const { taskId, reason = '', category = 'OTHER' } = req.body || {};

    if (!taskId) {
      return res.status(400).json({
        success: false,
        message: 'Task ID is required to generate escalation draft.'
      });
    }

    const task = await getWorkerTaskById(worker._id, taskId);
    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found or access denied.'
      });
    }

    const escalation = generateEscalationDraft(task, reason, category);

    return res.status(200).json({
      success: true,
      taskId: task._id,
      taskTitle: task.title,
      escalation
    });
  } catch (err) {
    console.error('[WorkerAssistantController] Error in createEscalationDraft:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to generate escalation draft.',
      error: err.message
    });
  }
};

