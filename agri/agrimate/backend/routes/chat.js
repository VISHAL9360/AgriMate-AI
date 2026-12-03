import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import ChatHistory from '../models/ChatHistory.js';
import User from '../models/User.js';
import { v4 as uuidv4 } from 'uuid';
import { generateAgriReply } from '../utils/aiResponder.js';

const router = Router();

/* POST /api/chat/message — send message, get AI reply, save to DB */
router.post('/message', requireAuth, async (req, res) => {
  const { message, sessionId, lang = 'en' } = req.body;
  if (!message?.trim()) return res.status(400).json({ error: 'Message is required' });

  const user = await User.findById(req.user.id);
  const location = user?.location || { state: 'Punjab', district: 'Ludhiana' };
  const sid = sessionId || uuidv4();
  const reply = await generateAgriReply({ message, user, lang });

  /* Upsert chat session */
  const userMsg = { role: 'user', text: message.trim(), timestamp: new Date() };
  const aiMsg   = { role: 'ai', text: reply.text, chips: reply.chips, topic: reply.topic, timestamp: new Date() };

  let session = await ChatHistory.findOne({ user: req.user.id, sessionId: sid });
  if (!session) {
    session = await ChatHistory.create({
      user: req.user.id,
      sessionId: sid,
      title: message.trim().slice(0, 50),
      lang: reply.lang,
      topic: reply.topic,
      location: { state: location.state, district: location.district },
      messages: [userMsg, aiMsg],
      messageCount: 2,
      lastMessage: reply.text.slice(0, 100),
    });
  } else {
    session.messages.push(userMsg, aiMsg);
    session.messageCount = session.messages.length;
    session.lastMessage  = reply.text.slice(0, 100);
    await session.save();
  }

  res.json({ ...reply, sessionId: sid });
});

/* GET /api/chat/sessions — list all sessions */
router.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await ChatHistory.find({ user: req.user.id })
    .sort({ updatedAt: -1 }).limit(20)
    .select('sessionId title lang topic lastMessage messageCount updatedAt').lean();
  res.json({ sessions });
});

/* GET /api/chat/session/:sessionId — get full session */
router.get('/session/:sessionId', requireAuth, async (req, res) => {
  const session = await ChatHistory.findOne({ user: req.user.id, sessionId: req.params.sessionId });
  if (!session) return res.status(404).json({ error: 'Session not found' });
  res.json(session);
});

/* DELETE /api/chat/session/:sessionId */
router.delete('/session/:sessionId', requireAuth, async (req, res) => {
  await ChatHistory.findOneAndDelete({ user: req.user.id, sessionId: req.params.sessionId });
  res.json({ success: true });
});

/* DELETE /api/chat/all */
router.delete('/all', requireAuth, async (req, res) => {
  await ChatHistory.deleteMany({ user: req.user.id });
  res.json({ success: true });
});

export default router;
