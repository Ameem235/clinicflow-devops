'use strict';
const client = require('prom-client');

const register = new client.Registry();
register.setDefaultLabels({ app: 'clinicflow-backend' });
client.collectDefaultMetrics({ register });

const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

const appointmentsBooked = new client.Counter({
  name: 'clinicflow_appointments_booked_total',
  help: 'Appointments booked',
  labelNames: ['specialty'],
  registers: [register],
});

const appointmentsCancelled = new client.Counter({
  name: 'clinicflow_appointments_cancelled_total',
  help: 'Appointments cancelled',
  registers: [register],
});

const bookingConflicts = new client.Counter({
  name: 'clinicflow_booking_conflicts_total',
  help: 'Booking attempts rejected because the slot was already taken',
  registers: [register],
});

const loginFailures = new client.Counter({
  name: 'clinicflow_login_failures_total',
  help: 'Failed login attempts',
  registers: [register],
});

const dbUp = new client.Gauge({
  name: 'clinicflow_db_up',
  help: '1 if the database answered the last check',
  registers: [register],
});

function httpMetricsMiddleware(req, res, next) {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    // use the matched route pattern, not the raw URL, to keep label cardinality low
    const route = req.route ? `${req.baseUrl}${req.route.path}` : 'unmatched';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequests.inc(labels);
    end(labels);
  });
  next();
}

module.exports = {
  register,
  httpMetricsMiddleware,
  appointmentsBooked,
  appointmentsCancelled,
  bookingConflicts,
  loginFailures,
  dbUp,
};
