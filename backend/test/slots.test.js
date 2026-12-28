'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  generateSlots, isValidDate, normalizeDateTime, weekdayOf, addDays, nowLocal,
} = require('../src/slots');

// 2027-01-04 is a Monday
const MONDAY = '2027-01-04';
const hours = [
  { weekday: 1, start_time: '09:00:00', end_time: '10:00:00' },
  { weekday: 1, start_time: '14:00:00', end_time: '14:45:00' },
  { weekday: 3, start_time: '09:00:00', end_time: '17:00:00' },
];

test('weekdayOf returns 0-6 starting Sunday', () => {
  assert.equal(weekdayOf(MONDAY), 1);
  assert.equal(weekdayOf('2027-01-03'), 0);
});

test('generates slots only inside working hours for that weekday', () => {
  const slots = generateSlots({ date: MONDAY, hours, slotMinutes: 15 });
  assert.deepEqual(slots.map((s) => s.start.slice(11, 16)), [
    '09:00', '09:15', '09:30', '09:45', '14:00', '14:15', '14:30',
  ]);
  assert.equal(slots[0].end, `${MONDAY} 09:15:00`);
});

test('a slot that does not fully fit before closing is dropped', () => {
  const slots = generateSlots({ date: MONDAY, hours, slotMinutes: 30 });
  // 14:00-14:30 fits, 14:30-15:00 would run past 14:45
  assert.deepEqual(slots.map((s) => s.start.slice(11, 16)), ['09:00', '09:30', '14:00']);
});

test('no slots on a day the doctor does not work', () => {
  assert.equal(generateSlots({ date: '2027-01-05', hours, slotMinutes: 15 }).length, 0);
});

test('taken and past slots are marked unavailable', () => {
  const slots = generateSlots({
    date: MONDAY,
    hours,
    slotMinutes: 30,
    taken: [`${MONDAY} 14:00:00`],
    now: `${MONDAY} 09:10:00`,
  });
  const byTime = Object.fromEntries(slots.map((s) => [s.start.slice(11, 16), s.available]));
  assert.deepEqual(byTime, { '09:00': false, '09:30': true, '14:00': false });
});

test('rejects invalid input', () => {
  assert.throws(() => generateSlots({ date: '2027-02-30', hours, slotMinutes: 15 }));
  assert.throws(() => generateSlots({ date: MONDAY, hours, slotMinutes: 0 }));
});

test('date helpers', () => {
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2027-02-29'), false);
  assert.equal(isValidDate('27-1-1'), false);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(normalizeDateTime('2027-01-04 9:00'), null);
  assert.equal(normalizeDateTime('2027-01-04 09:00'), '2027-01-04 09:00:00');
  assert.equal(normalizeDateTime('2027-01-04 25:00'), null);
  assert.equal(normalizeDateTime(42), null);
  assert.match(nowLocal(new Date(2027, 0, 4, 8, 5, 9)), /^2027-01-04 08:05:09$/);
});
