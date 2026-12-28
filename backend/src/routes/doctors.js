'use strict';
const express = require('express');
const db = require('../db');
const config = require('../config');
const { generateSlots, isValidDate, nowLocal, addDays } = require('../slots');

const router = express.Router();

router.get('/specialties', async (req, res, next) => {
  try {
    const rows = await db.query(
      'SELECT specialty, COUNT(*) AS doctors FROM doctors WHERE active = 1 GROUP BY specialty ORDER BY specialty',
    );
    res.json({ specialties: rows.map((r) => ({ name: r.specialty, doctors: Number(r.doctors) })) });
  } catch (err) {
    next(err);
  }
});

router.get('/doctors', async (req, res, next) => {
  try {
    const params = [];
    let where = 'd.active = 1';
    if (req.query.specialty) {
      where += ' AND d.specialty = ?';
      params.push(String(req.query.specialty));
    }
    const doctors = await db.query(
      `SELECT d.id, u.name, d.specialty, d.bio, d.room, d.slot_minutes, d.fee
         FROM doctors d JOIN users u ON u.id = d.user_id
        WHERE ${where} ORDER BY d.specialty, u.name`,
      params,
    );
    const hours = await db.query('SELECT doctor_id, weekday, start_time, end_time FROM doctor_hours ORDER BY weekday, start_time');
    for (const d of doctors) {
      d.hours = hours.filter((h) => h.doctor_id === d.id).map(({ weekday, start_time, end_time }) => ({
        weekday, start: start_time.slice(0, 5), end: end_time.slice(0, 5),
      }));
      d.days = [...new Set(d.hours.map((h) => h.weekday))];
    }
    res.json({ doctors });
  } catch (err) {
    next(err);
  }
});

async function loadSlots(doctorId, date) {
  const doc = await db.query('SELECT id, slot_minutes FROM doctors WHERE id = ? AND active = 1', [doctorId]);
  if (!doc.length) return null;
  const hours = await db.query('SELECT weekday, start_time, end_time FROM doctor_hours WHERE doctor_id = ?', [doctorId]);
  const taken = await db.query(
    `SELECT start_at FROM appointments
      WHERE doctor_id = ? AND status <> 'cancelled' AND start_at >= ? AND start_at < ?`,
    [doctorId, `${date} 00:00:00`, `${addDays(date, 1)} 00:00:00`],
  );
  return {
    doctor: doc[0],
    slots: generateSlots({
      date, hours, slotMinutes: doc[0].slot_minutes, taken: taken.map((t) => t.start_at), now: nowLocal(),
    }),
  };
}

router.get('/doctors/:id/slots', async (req, res, next) => {
  try {
    const date = String(req.query.date || '');
    if (!isValidDate(date)) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
    const today = nowLocal().slice(0, 10);
    if (date < today || date > addDays(today, config.bookingWindowDays)) {
      return res.json({ date, slots: [] });
    }
    const result = await loadSlots(Number(req.params.id), date);
    if (!result) return res.status(404).json({ error: 'Doctor not found' });
    return res.json({ date, slots: result.slots });
  } catch (err) {
    return next(err);
  }
});

module.exports = { router, loadSlots };
