'use strict';
const express = require('express');
const db = require('../db');
const config = require('../config');
const { requireAuth, requireRole } = require('../auth');
const { normalizeDateTime, nowLocal, addDays, isValidDate } = require('../slots');
const { str } = require('../validate');
const { loadSlots } = require('./doctors');
const { appointmentsBooked, appointmentsCancelled, bookingConflicts } = require('../metrics');

const router = express.Router();
router.use(requireAuth);

function minutesUntil(start, now) {
  const toDate = (s) => new Date(`${s.replace(' ', 'T')}Z`);
  return (toDate(start) - toDate(now)) / 60000;
}

// ---- patient -------------------------------------------------------------

router.post('/appointments', requireRole('patient'), async (req, res, next) => {
  try {
    const doctorId = Number(req.body && req.body.doctorId);
    const startAt = normalizeDateTime(req.body && req.body.startAt);
    const reason = str(req.body && req.body.reason, 300) || null;
    if (!Number.isInteger(doctorId) || !startAt) {
      return res.status(400).json({ error: 'Choose a doctor and a time slot' });
    }
    const date = startAt.slice(0, 10);
    const today = nowLocal().slice(0, 10);
    if (date > addDays(today, config.bookingWindowDays)) {
      return res.status(400).json({ error: `You can book up to ${config.bookingWindowDays} days ahead` });
    }
    const result = await loadSlots(doctorId, date);
    if (!result) return res.status(404).json({ error: 'Doctor not found' });
    const slot = result.slots.find((s) => s.start === startAt);
    if (!slot) return res.status(400).json({ error: 'That time is outside the doctor\'s working hours' });
    if (!slot.available) {
      bookingConflicts.inc();
      return res.status(409).json({ error: 'That slot is no longer available, please pick another' });
    }
    const clash = await db.query(
      "SELECT id FROM appointments WHERE patient_id = ? AND status = 'booked' AND start_at < ? AND end_at > ?",
      [req.user.id, slot.end, slot.start],
    );
    if (clash.length) {
      return res.status(409).json({ error: 'You already have another appointment at this time' });
    }
    let insert;
    try {
      insert = await db.query(
        'INSERT INTO appointments (patient_id, doctor_id, start_at, end_at, reason) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, doctorId, slot.start, slot.end, reason],
      );
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        bookingConflicts.inc();
        return res.status(409).json({ error: 'Someone just booked that slot, please pick another' });
      }
      throw err;
    }
    const [doc] = await db.query('SELECT specialty FROM doctors WHERE id = ?', [doctorId]);
    appointmentsBooked.inc({ specialty: doc ? doc.specialty : 'unknown' });
    return res.status(201).json({
      appointment: { id: insert.insertId, doctorId, startAt: slot.start, endAt: slot.end, reason, status: 'booked' },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/appointments/mine', requireRole('patient'), async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT a.id, a.start_at, a.end_at, a.reason, a.status, a.doctor_notes,
              d.id AS doctor_id, u.name AS doctor_name, d.specialty, d.room, d.fee
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users u ON u.id = d.user_id
        WHERE a.patient_id = ?
        ORDER BY a.start_at DESC LIMIT 200`,
      [req.user.id],
    );
    const now = nowLocal();
    const upcoming = rows.filter((r) => r.status === 'booked' && r.start_at > now).reverse();
    const past = rows.filter((r) => !(r.status === 'booked' && r.start_at > now));
    res.json({ upcoming, past });
  } catch (err) {
    next(err);
  }
});

router.patch('/appointments/:id/cancel', requireRole('patient', 'admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const rows = await db.query('SELECT * FROM appointments WHERE id = ?', [id]);
    const appt = rows[0];
    if (!appt || (req.user.role === 'patient' && appt.patient_id !== req.user.id)) {
      return res.status(404).json({ error: 'Appointment not found' });
    }
    if (appt.status !== 'booked') return res.status(400).json({ error: `Appointment is already ${appt.status}` });
    if (req.user.role === 'patient' && minutesUntil(appt.start_at, nowLocal()) < config.cancelCutoffMinutes) {
      return res.status(400).json({
        error: `Appointments can only be cancelled at least ${config.cancelCutoffMinutes} minutes before they start`,
      });
    }
    await db.query("UPDATE appointments SET status = 'cancelled' WHERE id = ?", [id]);
    appointmentsCancelled.inc();
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ---- doctor --------------------------------------------------------------

async function doctorIdFor(userId) {
  const rows = await db.query('SELECT id FROM doctors WHERE user_id = ?', [userId]);
  return rows.length ? rows[0].id : null;
}

router.get('/doctor/schedule', requireRole('doctor'), async (req, res, next) => {
  try {
    const date = String(req.query.date || nowLocal().slice(0, 10));
    if (!isValidDate(date)) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
    const doctorId = await doctorIdFor(req.user.id);
    if (!doctorId) return res.status(404).json({ error: 'Doctor profile not found' });
    const rows = await db.query(
      `SELECT a.id, a.start_at, a.end_at, a.reason, a.status, a.doctor_notes,
              p.name AS patient_name, p.phone AS patient_phone, p.email AS patient_email
         FROM appointments a JOIN users p ON p.id = a.patient_id
        WHERE a.doctor_id = ? AND a.start_at >= ? AND a.start_at < ? AND a.status <> 'cancelled'
        ORDER BY a.start_at`,
      [doctorId, `${date} 00:00:00`, `${addDays(date, 1)} 00:00:00`],
    );
    const summary = { total: rows.length, booked: 0, completed: 0, no_show: 0 };
    rows.forEach((r) => { summary[r.status] += 1; });
    res.json({ date, summary, appointments: rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/appointments/:id/status', requireRole('doctor'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = String((req.body && req.body.status) || '');
    const notes = str(req.body && req.body.notes, 1000) || null;
    if (!['completed', 'no_show'].includes(status)) {
      return res.status(400).json({ error: 'status must be completed or no_show' });
    }
    const doctorId = await doctorIdFor(req.user.id);
    const rows = await db.query('SELECT * FROM appointments WHERE id = ? AND doctor_id = ?', [id, doctorId]);
    const appt = rows[0];
    if (!appt) return res.status(404).json({ error: 'Appointment not found' });
    if (appt.status === 'cancelled') return res.status(400).json({ error: 'Appointment was cancelled' });
    if (appt.start_at.slice(0, 10) > nowLocal().slice(0, 10)) {
      return res.status(400).json({ error: 'You can only close appointments on or after their day' });
    }
    await db.query('UPDATE appointments SET status = ?, doctor_notes = ? WHERE id = ?', [status, notes, id]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
