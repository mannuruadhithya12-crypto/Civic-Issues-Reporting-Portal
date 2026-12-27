/**
 * server/controllers/adminAnalystController.js
 * Controller handling administrator conversational AI analyst interactions.
 * Strictly enforces administrator role authorization and input validation.
 */

'use strict';

const { consultAdminAnalyst } = require('../services/gemini/adminAnalyst');
const AnalystConversation = require('../models/AnalystConversation');
const { logAudit } = require('../services/auditService');
const { aiGovernanceService } = require('../services/aiGovernance');

/**
 * POST /api/admin/ai-analyst/chat
 * Primary conversational query endpoint for authorized administrators.
 */
exports.chat = async (req, res) => {
  try {
    const { message, conversationId, filters = {}, forceRefresh = false } = req.body || {};

    // 1. Validate Input
    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Administrator query message is required and cannot be empty.'
      });
    }

    if (message.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Message length exceeds maximum allowed limit of 1000 characters.'
      });
    }

    // 2. Validate Filters
    const safeFilters = {};
    if (filters && typeof filters === 'object') {
      if (['7d', '30d', '90d'].includes(filters.period)) {
        safeFilters.period = filters.period;
      } else {
        safeFilters.period = '30d';
      }

      if (typeof filters.department === 'string' && filters.department.trim().length > 0) {
        safeFilters.department = filters.department.trim();
      } else {
        safeFilters.department = 'all';
      }
    } else {
      safeFilters.period = '30d';
      safeFilters.department = 'all';
    }

    const userId = req.user?._id;

    // 3. Consult Admin Analyst
    const result = await consultAdminAnalyst({
      message: message.trim(),
      conversationId,
      userId,
      filters: safeFilters,
      forceRefresh: Boolean(forceRefresh),
      geminiClient: req.geminiClient || null
    });

    // 4. Audit Log (Fail-safe, non-blocking)
    if (req.user) {
      try {
        await logAudit({
          req,
          action: 'AI_ANALYST_QUERY',
          targetType: 'ANALYST',
          targetId: result.conversationId,
          targetLabel: `AI Analyst Query: "${message.trim().slice(0, 50)}"`,
          details: {
            conversationId: result.conversationId,
            intent: result.intent,
            queryLength: message.length,
            model: result.metadata?.model,
            cached: result.metadata?.cached || false,
            available: result.available
          }
        }).catch(auditErr => console.warn(`[AdminAnalystController] Audit log failed: ${auditErr.message}`));
      } catch (auditErr) {
        console.warn(`[AdminAnalystController] Audit log failed: ${auditErr.message}`);
      }

      try {
        if (typeof aiGovernanceService?.recordAuditLog === 'function') {
          await aiGovernanceService.recordAuditLog({
            actorId: req.user?._id?.toString() || 'unknown',
            actorRole: req.user?.role || 'admin',
            action: 'EXECUTE_ANALYST_QUERY',
            targetType: 'ANALYST_CONVERSATION',
            targetId: result.conversationId || 'new',
            details: {
              intent: result.intent,
              queryLength: message.length,
              model: result.metadata?.model,
              cached: result.metadata?.cached || false,
              available: result.available
            },
            ipAddress: req.ip || req.connection?.remoteAddress
          });
        }
      } catch (govErr) {
        console.warn(`[AdminAnalystController] Governance audit log failed: ${govErr.message}`);
      }
    }

    return res.status(200).json(result);

  } catch (err) {
    if (err.statusCode === 400 || err.code === 'GEMINI_INVALID_REQUEST') {
      return res.status(400).json({
        success: false,
        message: err.message
      });
    }

    if (err.message && err.message.includes('Access denied')) {
      return res.status(403).json({
        success: false,
        message: err.message
      });
    }

    console.error('[AdminAnalystController] Chat error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error processing AI analyst inquiry.',
      error: err.message
    });
  }
};

/**
 * GET /api/admin/ai-analyst/conversations
 * Lists recent conversations initiated by the requesting administrator.
 */
exports.getConversations = async (req, res) => {
  try {
    const userId = req.user?._id;
    const conversations = await AnalystConversation.find({ userId })
      .sort({ lastActiveAt: -1 })
      .limit(30)
      .select('conversationId title filters lastActiveAt createdAt messages')
      .lean();

    const formatted = conversations.map(c => ({
      conversationId: c.conversationId,
      title: c.title,
      filters: c.filters,
      lastActiveAt: c.lastActiveAt,
      createdAt: c.createdAt,
      messageCount: c.messages?.length || 0,
      lastMessage: c.messages?.[c.messages.length - 1]?.content || ''
    }));

    return res.status(200).json({
      success: true,
      conversations: formatted
    });
  } catch (err) {
    console.error('[AdminAnalystController] List conversations error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve conversation history.'
    });
  }
};

/**
 * GET /api/admin/ai-analyst/conversations/:conversationId
 * Retrieves full turn history for an administrator conversation.
 */
exports.getConversationById = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user?._id;

    const conversation = await AnalystConversation.findOne({ conversationId }).lean();
    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: `Conversation '${conversationId}' not found.`
      });
    }

    if (conversation.userId.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You do not own this conversation.'
      });
    }

    return res.status(200).json({
      success: true,
      conversation
    });
  } catch (err) {
    console.error('[AdminAnalystController] Get conversation error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve conversation details.'
    });
  }
};

/**
 * DELETE /api/admin/ai-analyst/conversations/:conversationId
 * Deletes or resets an active conversation.
 */
exports.deleteConversation = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user?._id;

    const conversation = await AnalystConversation.findOne({ conversationId });
    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: `Conversation '${conversationId}' not found.`
      });
    }

    if (conversation.userId.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You do not have permission to delete this conversation.'
      });
    }

    await AnalystConversation.deleteOne({ conversationId });

    return res.status(200).json({
      success: true,
      message: `Conversation '${conversationId}' successfully deleted.`
    });
  } catch (err) {
    console.error('[AdminAnalystController] Delete conversation error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete conversation.'
    });
  }
};

