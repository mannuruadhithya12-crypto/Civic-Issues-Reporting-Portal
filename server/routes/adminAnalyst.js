// server/routes/adminAnalyst.js
'use strict';

const express = require('express');
const router = express.Router();
const adminAnalystController = require('../controllers/adminAnalystController');
const { auth, admin } = require('../middleware/auth');

// All AI Analyst routes require strict administrator authentication and authorization
router.use(auth, admin);

router.post('/chat', adminAnalystController.chat);
router.get('/conversations', adminAnalystController.getConversations);
router.get('/conversations/:conversationId', adminAnalystController.getConversationById);
router.delete('/conversations/:conversationId', adminAnalystController.deleteConversation);

module.exports = router;

