/**
 * server/routes/workerAssistant.js
 * Express routes for CivicConnect Field Worker AI Assistant.
 * Strictly enforces JWT authentication and worker role authorization.
 */

'use strict';

const express = require('express');
const router = express.Router();
const workerAssistantController = require('../controllers/workerAssistantController');
const { auth } = require('../middleware/auth');

/**
 * Middleware ensuring authenticated user has the worker role.
 */
const workerOnly = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (req.user.role !== 'worker') {
    return res.status(403).json({
      success: false,
      message: 'Worker authorization required: Access restricted to field worker accounts.'
    });
  }
  next();
};

// All worker assistant routes require authentication and worker role
router.use(auth, workerOnly);

router.post('/chat', workerAssistantController.chat);
router.get('/tasks', workerAssistantController.getTasks);
router.get('/conversations', workerAssistantController.getConversations);
router.get('/conversations/:conversationId', workerAssistantController.getConversationById);
router.delete('/conversations/:conversationId', workerAssistantController.deleteConversation);
router.post('/completion-draft', workerAssistantController.createCompletionDraft);
router.post('/escalation-draft', workerAssistantController.createEscalationDraft);

module.exports = router;

