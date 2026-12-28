'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken, requireAuth } = require('../auth');
const { validateRegistration, str } = require('../validate');
const { loginFailures } = require('../metrics');
const { createUser } = require('../migrate');

const router = express.Router();

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role };
}

router.post('/register', async (req, res, next) => {
  try {
    const { errors, value } = validateRegistration(req.body);
    if (errors.length) return res.status(400).json({ error: errors[0], errors });
    const existing = await db.query('SELECT id FROM users WHERE email = ?', [value.email]);
    if (existing.length) return res.status(409).json({ error: 'An account with this email already exists' });
    const id = await createUser({ ...value, role: 'patient' });
    const user = { id, ...value, role: 'patient' };
    return res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = str(req.body && req.body.email, 190).toLowerCase();
    const password = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';
    const rows = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      loginFailures.inc();
      return res.status(401).json({ error: 'Wrong email or password' });
    }
    return res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!rows.length) return res.status(401).json({ error: 'Account no longer exists' });
    const user = publicUser(rows[0]);
    if (user.role === 'doctor') {
      const d = await db.query('SELECT id, specialty, room FROM doctors WHERE user_id = ?', [user.id]);
      user.doctor = d[0] || null;
    }
    return res.json({ user });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
