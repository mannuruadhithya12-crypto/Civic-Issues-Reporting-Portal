// server/routes/citizenAssistant.js
'use strict';

const express = require('express');
const router = express.Router();
const citizenAssistantController = require('../controllers/citizenAssistantController');
const { auth } = require('../middleware/auth');

/**
 * Middleware ensuring authenticated user has the citizen role.
 */
const citizenOnly = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (req.user.role !== 'citizen') {
    return res.status(403).json({ success: false, message: 'Citizen authorization required: Access restricted to citizen accounts.' });
  }
  next();
};

// All citizen assistant routes require authentication and citizen role
router.use(auth, citizenOnly);

router.post('/chat', citizenAssistantController.chat);
router.post('/improve-report', citizenAssistantController.improveReport);
router.get('/conversations', citizenAssistantController.getConversations);
router.get('/conversations/:conversationId', citizenAssistantController.getConversationById);
router.delete('/conversations/:conversationId', citizenAssistantController.deleteConversation);

module.exports = router;

