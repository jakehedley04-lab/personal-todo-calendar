// Date helper tests: "today" in UK time, and date maths across clock changes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../src/dates');

const at = (s) => Date.parse(s);

test('today is worked out in UK time, not the computer\'s timezone', () => {
  // Winter (GMT = UTC)
  assert.equal(d.todayISO(at('2026-12-03T23:59:00Z')), '2026-12-03');
  assert.equal(d.todayISO(at('2026-12-04T00:00:00Z')), '2026-12-04');
  // Summer (BST = UTC+1): 23:30 UTC is already 00:30 the next day in London
  assert.equal(d.todayISO(at('2026-07-10T22:59:00Z')), '2026-07-10');
  assert.equal(d.todayISO(at('2026-07-10T23:30:00Z')), '2026-07-11');
});

test('UK clock change days do not skip or repeat dates', () => {
  // Clocks go forward 29 Mar 2026 01:00 UTC; back 25 Oct 2026 01:00 UTC
  assert.equal(d.todayISO(at('2026-03-29T00:30:00Z')), '2026-03-29');
  assert.equal(d.todayISO(at('2026-03-29T23:30:00Z')), '2026-03-30');
  assert.equal(d.todayISO(at('2026-10-24T23:30:00Z')), '2026-10-25');
  assert.equal(d.todayISO(at('2026-10-25T23:30:00Z')), '2026-10-25');
  assert.equal(d.addDays('2026-03-28', 1), '2026-03-29');
  assert.equal(d.addDays('2026-03-29', 1), '2026-03-30');
  assert.equal(d.addDays('2026-10-25', 1), '2026-10-26');
  assert.equal(d.daysBetween('2026-03-01', '2026-04-01'), 31);
  assert.equal(d.daysBetween('2026-10-01', '2026-11-01'), 31);
});

test('London clock time', () => {
  assert.equal(d.londonTimeHHMM(at('2026-12-03T21:05:00Z')), '21:05');
  assert.equal(d.londonTimeHHMM(at('2026-07-03T20:05:00Z')), '21:05');
});

test('addDays crosses months, years and leap days', () => {
  assert.equal(d.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(d.addDays('2027-01-02', -14), '2026-12-19');
  assert.equal(d.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(d.addDays('2027-02-28', 1), '2027-03-01');
});

test('weeks run Monday to Sunday', () => {
  assert.equal(d.weekdayMon0('2026-12-07'), 0); // Monday
  assert.equal(d.weekdayMon0('2026-12-13'), 6); // Sunday
  assert.equal(d.startOfWeek('2026-12-13'), '2026-12-07');
  assert.equal(d.startOfWeek('2026-12-07'), '2026-12-07');
  assert.equal(d.startOfWeek('2027-01-01'), '2026-12-28'); // across a year
});

test('valid dates', () => {
  assert.ok(d.isValidISO('2028-02-29'));
  assert.ok(!d.isValidISO('2027-02-29'));
  assert.ok(!d.isValidISO('2026-13-01'));
  assert.ok(!d.isValidISO('3/12/2026'));
  assert.ok(!d.isValidISO(null));
  assert.equal(d.daysInMonth(2027, 2), 28);
  assert.equal(d.daysInMonth(2028, 2), 29);
  assert.equal(d.daysInMonth(2026, 4), 30);
});
