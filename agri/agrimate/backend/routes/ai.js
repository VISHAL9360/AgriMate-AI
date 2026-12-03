import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { isDbConnected } from '../middleware/dbGuard.js';
import User from '../models/User.js';
import { generateAgriReply } from '../utils/aiResponder.js';

const router = Router();

router.post('/chat', requireAuth, async (req, res) => {
  const { message, lang = 'en' } = req.body;
  if (!message?.trim()) return res.status(400).json({ error: 'Message is required' });

  const user = isDbConnected() ? await User.findById(req.user.id).select('farm location preferredLang').lean() : null;
  const reply = await generateAgriReply({ message, user, lang });
  res.json(reply);
});

export default router;
