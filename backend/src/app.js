'use strict';
const express = require('express');
const db = require('./db');
const { register, httpMetricsMiddleware } = require('./metrics');
const authRoutes = require('./routes/auth');
const { router: doctorRoutes } = require('./routes/doctors');
const appointmentRoutes = require('./routes/appointments');
const adminRoutes = require('./routes/admin');

function createApp({ log = console } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50kb' }));
  app.use(httpMetricsMiddleware);
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    next();
  });

  // liveness: the process is up
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  // readiness: the process can serve traffic (database reachable)
  app.get('/ready', async (req, res) => {
    const ok = await db.ping();
    res.status(ok ? 200 : 503).json({ status: ok ? 'ready' : 'database unavailable' });
  });
  app.get('/metrics', async (req, res) => {
    await db.ping();
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', doctorRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', appointmentRoutes);

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    log.error(err);
    return res.status(500).json({ error: 'Something went wrong, please try again' });
  });

  return app;
}

module.exports = { createApp };
