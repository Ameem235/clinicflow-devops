'use strict';
// Pure scheduling helpers. All times are clinic-local "naive" strings
// ('YYYY-MM-DD HH:MM:SS') so no timezone conversion ever happens.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/;

function pad(n) {
  return String(n).padStart(2, '0');
}

function isValidDate(date) {
  if (typeof date !== 'string' || !DATE_RE.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeDateTime(value) {
  if (typeof value !== 'string' || !DATETIME_RE.test(value)) return null;
  const date = value.slice(0, 10);
  if (!isValidDate(date)) return null;
  const [hh, mm] = value.slice(11, 16).split(':').map(Number);
  if (hh > 23 || mm > 59) return null;
  return `${date} ${pad(hh)}:${pad(mm)}:00`;
}

// 0 = Sunday ... 6 = Saturday
function weekdayOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function toMinutes(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function fromMinutes(total) {
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}:00`;
}

// Current clinic-local time as 'YYYY-MM-DD HH:MM:SS' (uses the TZ env of the process).
function nowLocal(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Build the list of slots for one doctor on one date.
 * @param {object} p
 * @param {string} p.date        'YYYY-MM-DD'
 * @param {Array}  p.hours       [{weekday, start_time:'09:00:00', end_time:'13:00:00'}]
 * @param {number} p.slotMinutes length of one appointment
 * @param {Iterable<string>} p.taken start times already booked ('YYYY-MM-DD HH:MM:SS')
 * @param {string} p.now         current clinic-local datetime
 * @returns {Array<{start:string,end:string,available:boolean}>}
 */
function generateSlots({ date, hours, slotMinutes, taken = [], now }) {
  if (!isValidDate(date)) throw new Error('invalid date');
  if (!Number.isInteger(slotMinutes) || slotMinutes < 5) throw new Error('invalid slot length');
  const takenSet = new Set(taken);
  const weekday = weekdayOf(date);
  const slots = [];
  const blocks = hours
    .filter((h) => Number(h.weekday) === weekday)
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));

  for (const block of blocks) {
    const end = toMinutes(block.end_time);
    for (let t = toMinutes(block.start_time); t + slotMinutes <= end; t += slotMinutes) {
      const start = `${date} ${fromMinutes(t)}`;
      slots.push({
        start,
        end: `${date} ${fromMinutes(t + slotMinutes)}`,
        available: !takenSet.has(start) && (!now || start > now),
      });
    }
  }
  return slots;
}

module.exports = {
  isValidDate,
  normalizeDateTime,
  weekdayOf,
  addDays,
  toMinutes,
  fromMinutes,
  nowLocal,
  generateSlots,
};
