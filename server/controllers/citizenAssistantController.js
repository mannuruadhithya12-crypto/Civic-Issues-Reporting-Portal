/**
 * server/controllers/citizenAssistantController.js
 * Controller handling citizen conversational AI assistant interactions.
 * Strictly enforces citizen authentication, user data isolation, and input validation.
 */

'use strict';

const { consultCitizenAssistant, improveReportDetails } = require('../services/gemini/citizenAssistant');
const CitizenAIConversation = require('../models/CitizenAIConversation');

/**
 * POST /api/citizen/ai-assistant/chat
 * Primary conversational endpoint for authenticated citizens.
 */
exports.chat = async (req, res) => {
  try {
    const { message, conversationId, currentDraft = null, forceRefresh = false } = req.body || {};

    // 1. Validate Input
    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Citizen message is required and cannot be empty.'
      });
    }

    if (message.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Message length exceeds maximum allowed limit of 1000 characters.'
      });
    }

    // 2. Validate currentDraft if present
    let safeDraft = null;
    if (currentDraft && typeof currentDraft === 'object') {
      safeDraft = {
        title: typeof currentDraft.title === 'string' ? currentDraft.title.slice(0, 200) : '',
        description: typeof currentDraft.description === 'string' ? currentDraft.description.slice(0, 2000) : '',
        category: typeof currentDraft.category === 'string' ? currentDraft.category.slice(0, 100) : '',
        latitude: typeof currentDraft.latitude === 'number' ? currentDraft.latitude : null,
        longitude: typeof currentDraft.longitude === 'number' ? currentDraft.longitude : null
      };
    }

    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.'
      });
    }

    // 3. Consult Citizen Assistant
    const result = await consultCitizenAssistant({
      message: message.trim(),
      conversationId,
      userId,
      currentDraft: safeDraft,
      forceRefresh: Boolean(forceRefresh),
      geminiClient: req.geminiClient || null
    });

    return res.status(200).json(result);

  } catch (err) {
    if (err.statusCode === 400 || err.code === 'GEMINI_INVALID_REQUEST') {
      return res.status(400).json({
        success: false,
        message: err.message
      });
    }

    if (err.message && err.message.includes('Access denied')) {
      try {
        const { aiGovernanceService } = require('../services/aiGovernance');
        aiGovernanceService.recordSecurityEvent({
          threatType: 'CROSS_USER_VIOLATION',
          severity: 'HIGH',
          sanitizedVector: err.message,
          actorId: req.user?._id?.toString() || 'unknown',
          actorRole: req.user?.role || 'citizen',
          mitigationAction: 'REJECTED_WITH_403'
        });
      } catch (secErr) {}
      return res.status(403).json({
        success: false,
        message: err.message
      });
    }

    console.error('[CitizenAssistantController] Error in chat:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to process citizen assistant request.',
      error: err.message
    });
  }
};

/**
 * POST /api/citizen/ai-assistant/improve-report
 * Dedicated smart reporting text enhancement endpoint.
 */
exports.improveReport = async (req, res) => {
  try {
    const { title = '', description = '', category = '', latitude = null, longitude = null } = req.body || {};

    if (!title && !description) {
      return res.status(400).json({
        success: false,
        message: 'At least a title or description is required to generate improvements.'
      });
    }

    const result = await improveReportDetails({
      title: String(title).slice(0, 300),
      description: String(description).slice(0, 3000),
      category: String(category).slice(0, 100),
      latitude: typeof latitude === 'number' ? latitude : null,
      longitude: typeof longitude === 'number' ? longitude : null
    });

    return res.status(200).json(result);
  } catch (err) {
    console.error('[CitizenAssistantController] Error in improveReport:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to improve report details.',
      error: err.message
    });
  }
};

/**
 * GET /api/citizen/ai-assistant/conversations
 * Lists the authenticated citizen's conversations.
 */
exports.getConversations = async (req, res) => {
  try {
    const userId = req.user?._id;
    const conversations = await CitizenAIConversation.find({
      userId,
      isArchived: { $ne: true }
    })
      .sort({ lastActiveAt: -1 })
      .select('conversationId title lastActiveAt messages createdAt')
      .lean();

    const formatted = conversations.map(c => ({
      conversationId: c.conversationId,
      title: c.title,
      messageCount: c.messages?.length || 0,
      lastActiveAt: c.lastActiveAt,
      createdAt: c.createdAt
    }));

    return res.status(200).json({
      success: true,
      conversations: formatted
    });
  } catch (err) {
    console.error('[CitizenAssistantController] Error in getConversations:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve conversations.'
    });
  }
};

/**
 * GET /api/citizen/ai-assistant/conversations/:conversationId
 * Retrieves full turn history for a specific citizen conversation.
 */
exports.getConversationById = async (req, res) => {
  try {
    const userId = req.user?._id;
    const { conversationId } = req.params;

    const conversation = await CitizenAIConversation.findOne({
      conversationId,
      userId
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
      messages: conversation.messages,
      lastActiveAt: conversation.lastActiveAt,
      createdAt: conversation.createdAt
    });
  } catch (err) {
    console.error('[CitizenAssistantController] Error in getConversationById:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load conversation details.'
    });
  }
};

/**
 * DELETE /api/citizen/ai-assistant/conversations/:conversationId
 * Clears or deletes a citizen conversation.
 */
exports.deleteConversation = async (req, res) => {
  try {
    const userId = req.user?._id;
    const { conversationId } = req.params;

    const deleted = await CitizenAIConversation.findOneAndDelete({
      conversationId,
      userId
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
    console.error('[CitizenAssistantController] Error in deleteConversation:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete conversation.'
    });
  }
};

