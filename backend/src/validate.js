'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s-]{6,19}$/;

function str(v, max) {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, max);
}

function validateRegistration(body = {}) {
  const errors = [];
  const name = str(body.name, 100);
  const email = str(body.email, 190).toLowerCase();
  const phone = str(body.phone, 30);
  const password = typeof body.password === 'string' ? body.password : '';

  if (name.length < 2) errors.push('Name must be at least 2 characters');
  if (!EMAIL_RE.test(email)) errors.push('Enter a valid email address');
  if (phone && !PHONE_RE.test(phone)) errors.push('Enter a valid phone number');
  if (password.length < 8 || !/\d/.test(password) || !/[A-Za-z]/.test(password)) {
    errors.push('Password must be at least 8 characters and contain letters and numbers');
  }
  return { errors, value: { name, email, phone: phone || null, password } };
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function validateHours(hours) {
  const errors = [];
  if (!Array.isArray(hours) || hours.length === 0) {
    return { errors: ['Add at least one working-hours block'], value: [] };
  }
  const value = [];
  for (const h of hours) {
    const weekday = Number(h && h.weekday);
    const start = str(h && h.start, 5);
    const end = str(h && h.end, 5);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      errors.push('Weekday must be 0 (Sunday) to 6 (Saturday)');
    } else if (!TIME_RE.test(start) || !TIME_RE.test(end) || start >= end) {
      errors.push(`Invalid hours ${start}-${end}`);
    } else {
      value.push({ weekday, start_time: `${start}:00`, end_time: `${end}:00` });
    }
  }
  return { errors, value };
}

module.exports = { str, validateRegistration, validateHours, EMAIL_RE };
