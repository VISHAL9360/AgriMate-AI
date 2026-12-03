import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { recordAudit } from '../utils/audit.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sanitizeUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.role || 'farmer',
  farm: u.farm,
  location: u.location,
  preferredLang: u.preferredLang,
  notifications: u.notifications,
});

function signToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not set');
  }
  return jwt.sign(
    { id: user._id, email: user.email, role: user.role || 'farmer' },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

router.post('/signup', async (req, res) => {
  try {
    const { name, email, phone, password, state, district, village, lang } = req.body;
    if (!name?.trim() || !email?.trim() || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    if (await User.findOne({ email: normalizedEmail })) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: phone !== undefined ? String(phone).trim() : '',
      passwordHash,
      role: 'farmer',
      location: {
        state: state !== undefined ? String(state).trim() : 'Punjab',
        district: district !== undefined ? String(district).trim() : 'Ludhiana',
        village: village !== undefined ? String(village).trim() : '',
      },
      farm: {
        state: state !== undefined ? String(state).trim() : 'Punjab',
        area: 12,
        crops: ['Wheat', 'Cotton'],
        soilType: 'Loamy',
      },
      preferredLang: lang || 'en',
    });

    const token = signToken(user);
    await recordAudit(req, { userId: user._id, action: 'auth.signup', resource: 'User' });
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('Signup error:', err.message);
    if (err.code === 11000) return res.status(409).json({ error: 'An account with this email already exists' });
    res.status(500).json({ error: 'Signup failed. Please try again.' });
  }
});

router.post('/signin', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email?.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      await recordAudit(req, {
        userId: user?._id || null,
        action: 'auth.signin',
        resource: 'User',
        status: 'failure',
        meta: { email: normalizedEmail },
      });
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(user);
    await recordAudit(req, { userId: user._id, action: 'auth.signin', resource: 'User' });
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('Signin error:', err.message);
    res.status(500).json({ error: 'Signin failed. Please try again.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-passwordHash -analysisHistory');
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('Me error:', err.message);
    res.status(500).json({ error: 'Failed to fetch user.' });
  }
});

/* Update profile / location / preferences */
router.put('/profile', requireAuth, async (req, res) => {
  const { name, phone, state, district, village, soilType, crops, area, preferredLang, notifications } = req.body;
  const update = {};

  if (name !== undefined && String(name).trim()) update.name = String(name).trim();
  if (phone !== undefined) update.phone = String(phone).trim();
  if (preferredLang !== undefined && String(preferredLang).trim()) update.preferredLang = String(preferredLang).trim();

  if (state !== undefined) {
    const cleanState = String(state).trim();
    update['location.state'] = cleanState;
    update['farm.state'] = cleanState;
  }
  if (district !== undefined) update['location.district'] = String(district).trim();
  if (village !== undefined) update['location.village'] = String(village).trim();

  if (soilType !== undefined) update['farm.soilType'] = String(soilType).trim();
  if (Array.isArray(crops)) update['farm.crops'] = crops;
  if (area !== undefined && area !== '') {
    const parsedArea = Number(area);
    if (!Number.isFinite(parsedArea) || parsedArea < 0) {
      return res.status(400).json({ error: 'area must be a valid non-negative number' });
    }
    update['farm.area'] = parsedArea;
  }
  if (notifications !== undefined && typeof notifications === 'object') {
    update.notifications = notifications;
  }

  try {
    const user = await User.findByIdAndUpdate(req.user.id, { $set: update }, { new: true }).select('-passwordHash');
    if (!user) return res.status(404).json({ error: 'User not found' });
    await recordAudit(req, { userId: req.user.id, action: 'auth.profile_update', resource: 'User' });
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    console.error('Profile update error:', err.message);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

export default router;
