'use strict';
// API tests that do not need a database: routing, auth guards, validation, metrics.
process.env.DB_HOST = '127.0.0.1';
process.env.DB_PORT = '1'; // nothing listens here, so DB calls fail fast

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { signToken } = require('../src/auth');
const { validateRegistration, validateHours } = require('../src/validate');
const db = require('../src/db');

const quietLog = { error() {}, warn() {}, info() {} };
let server;
let base;

test.before(async () => {
  server = createApp({ log: quietLog }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((r) => server.close(r));
  await db.close();
});

test('GET /health is always ok', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('GET /ready reports 503 when the database is down', async () => {
  const res = await fetch(`${base}/ready`);
  assert.equal(res.status, 503);
});

test('GET /metrics exposes Prometheus metrics', async () => {
  await fetch(`${base}/health`);
  const res = await fetch(`${base}/metrics`);
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.match(text, /http_requests_total/);
  assert.match(text, /clinicflow_db_up\{[^}]*\} 0/);
});

test('protected routes need a token', async () => {
  const res = await fetch(`${base}/api/appointments/mine`);
  assert.equal(res.status, 401);
});

test('a bad token is rejected', async () => {
  const res = await fetch(`${base}/api/appointments/mine`, { headers: { Authorization: 'Bearer nope' } });
  assert.equal(res.status, 401);
});

test('a patient cannot open admin routes', async () => {
  const token = signToken({ id: 1, role: 'patient', name: 'P' });
  const res = await fetch(`${base}/api/admin/stats`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(res.status, 403);
});

test('booking validates input before touching the database', async () => {
  const token = signToken({ id: 1, role: 'patient', name: 'P' });
  const res = await fetch(`${base}/api/appointments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctorId: 'x', startAt: 'tomorrow' }),
  });
  assert.equal(res.status, 400);
});

test('register rejects a weak password', async () => {
  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Ali', email: 'ali@example.com', password: 'short' }),
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Password/);
});

test('invalid JSON gives 400, not 500', async () => {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad',
  });
  assert.equal(res.status, 400);
});

test('validateRegistration normalises input', () => {
  const { errors, value } = validateRegistration({
    name: '  Fatima  ', email: 'Fatima@Example.COM ', password: 'secret123', phone: '+92 300 1112223',
  });
  assert.deepEqual(errors, []);
  assert.equal(value.name, 'Fatima');
  assert.equal(value.email, 'fatima@example.com');
});

test('validateHours checks weekday and time order', () => {
  assert.deepEqual(validateHours([{ weekday: 1, start: '09:00', end: '12:00' }]).errors, []);
  assert.equal(validateHours([{ weekday: 9, start: '09:00', end: '12:00' }]).errors.length, 1);
  assert.equal(validateHours([{ weekday: 1, start: '12:00', end: '09:00' }]).errors.length, 1);
  assert.equal(validateHours([]).errors.length, 1);
});
