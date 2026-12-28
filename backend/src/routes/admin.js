'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../auth');
const { validateRegistration, validateHours, str } = require('../validate');
const { createUser, createDoctor } = require('../migrate');
const { generateSlots, nowLocal, addDays } = require('../slots');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

router.get('/stats', async (req, res, next) => {
  try {
    const now = nowLocal();
    const today = now.slice(0, 10);
    const weekEnd = addDays(today, 7);

    const [totals] = await db.query(
      `SELECT
         (SELECT COUNT(*) FROM users WHERE role = 'patient') AS patients,
         (SELECT COUNT(*) FROM doctors WHERE active = 1) AS doctors,
         (SELECT COUNT(*) FROM appointments WHERE status = 'booked' AND start_at >= ?) AS upcoming,
         (SELECT COUNT(*) FROM appointments WHERE status <> 'cancelled' AND start_at >= ? AND start_at < ?) AS today`,
      [now, `${today} 00:00:00`, `${addDays(today, 1)} 00:00:00`],
    );

    const doctors = await db.query(
      `SELECT d.id, u.name, d.specialty, d.slot_minutes FROM doctors d JOIN users u ON u.id = d.user_id
        WHERE d.active = 1 ORDER BY u.name`,
    );
    const hours = await db.query('SELECT doctor_id, weekday, start_time, end_time FROM doctor_hours');
    const week = await db.query(
      `SELECT doctor_id, start_at FROM appointments
        WHERE status <> 'cancelled' AND start_at >= ? AND start_at < ?`,
      [`${today} 00:00:00`, `${weekEnd} 00:00:00`],
    );
    const outcomes = await db.query(
      `SELECT doctor_id,
              SUM(status = 'completed') AS completed,
              SUM(status = 'no_show') AS no_show,
              SUM(status = 'cancelled') AS cancelled
         FROM appointments GROUP BY doctor_id`,
    );

    const perDoctor = doctors.map((d) => {
      const dh = hours.filter((h) => h.doctor_id === d.id);
      let capacity = 0;
      for (let i = 0; i < 7; i += 1) {
        capacity += generateSlots({ date: addDays(today, i), hours: dh, slotMinutes: d.slot_minutes }).length;
      }
      const booked = week.filter((a) => a.doctor_id === d.id).length;
      const o = outcomes.find((x) => x.doctor_id === d.id) || {};
      const completed = Number(o.completed || 0);
      const noShow = Number(o.no_show || 0);
      return {
        id: d.id,
        name: d.name,
        specialty: d.specialty,
        bookedNext7Days: booked,
        capacityNext7Days: capacity,
        utilization: capacity ? Math.round((booked / capacity) * 100) : 0,
        completed,
        noShow,
        cancelled: Number(o.cancelled || 0),
        noShowRate: completed + noShow ? Math.round((noShow / (completed + noShow)) * 100) : 0,
      };
    });

    res.json({
      totals: {
        patients: Number(totals.patients),
        doctors: Number(totals.doctors),
        upcoming: Number(totals.upcoming),
        today: Number(totals.today),
      },
      doctors: perDoctor,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/appointments', async (req, res, next) => {
  try {
    const date = String(req.query.date || nowLocal().slice(0, 10));
    const rows = await db.query(
      `SELECT a.id, a.start_at, a.status, a.reason, p.name AS patient_name, u.name AS doctor_name, d.specialty
         FROM appointments a
         JOIN users p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN users u ON u.id = d.user_id
        WHERE a.start_at >= ? AND a.start_at < ?
        ORDER BY a.start_at`,
      [`${date} 00:00:00`, `${addDays(date, 1)} 00:00:00`],
    );
    res.json({ date, appointments: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/doctors', async (req, res, next) => {
  try {
    const body = req.body || {};
    const reg = validateRegistration(body);
    const hrs = validateHours(body.hours);
    const specialty = str(body.specialty, 60);
    const slotMinutes = Number(body.slotMinutes || 20);
    const fee = Number(body.fee || 0);
    const errors = [...reg.errors, ...hrs.errors];
    if (specialty.length < 3) errors.push('Specialty is required');
    if (!Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 120) errors.push('Slot length must be 5-120 minutes');
    if (!Number.isFinite(fee) || fee < 0) errors.push('Fee must be a positive number');
    if (errors.length) return res.status(400).json({ error: errors[0], errors });

    const existing = await db.query('SELECT id FROM users WHERE email = ?', [reg.value.email]);
    if (existing.length) return res.status(409).json({ error: 'An account with this email already exists' });

    const userId = await createUser({ ...reg.value, role: 'doctor' });
    const doctorId = await createDoctor({
      userId, specialty, bio: str(body.bio, 500), room: str(body.room, 20), slotMinutes, fee: Math.round(fee), hours: hrs.value,
    });
    return res.status(201).json({ doctor: { id: doctorId, name: reg.value.name, specialty } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
