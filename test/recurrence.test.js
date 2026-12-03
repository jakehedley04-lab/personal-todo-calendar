// Recurrence rule tests (spec sections 6.2, 12 and 15).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/recurrence');

const TODAY = '2026-12-03'; // Thursday
const rule = (r) => R.normalizeRule(r, TODAY);
const between = (r, a, b) => R.occurrencesBetween(r, a, b);

test('every day, from the start date', () => {
  const r = rule({ mode: 'fixed', frequency: 'daily' });
  assert.equal(r.start_date, TODAY);
  assert.ok(!R.occursOn(r, '2026-12-02'));
  assert.ok(R.occursOn(r, '2026-12-03'));
  assert.equal(between(r, '2026-12-01', '2026-12-10').length, 8);
});

test('selected weekdays (Tue + Sat)', () => {
  const r = rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [5, 1], start_date: '2026-12-01' });
  assert.deepEqual(r.weekdays, [1, 5]);
  assert.deepEqual(between(r, '2026-12-01', '2026-12-14'),
    ['2026-12-01', '2026-12-05', '2026-12-08', '2026-12-12']);
});

test('every N weeks is anchored to the week of the start date', () => {
  // Start Wed 2 Dec 2026, every 2 weeks on Mon + Fri.
  const r = rule({ mode: 'fixed', frequency: 'every_n_weeks', interval_weeks: 2, weekdays: [0, 4], start_date: '2026-12-02' });
  assert.deepEqual(between(r, '2026-11-30', '2027-01-03'), [
    // Mon 30 Nov is before the start date, so not included; Fri 4 Dec is.
    '2026-12-04',
    '2026-12-14', '2026-12-18',
    '2026-12-28', '2027-01-01', // across the new year, still every 2nd week
  ]);
  // Every 3 weeks
  const r3 = rule({ mode: 'fixed', frequency: 'every_n_weeks', interval_weeks: 3, weekdays: [6], start_date: '2026-12-06' });
  assert.deepEqual(between(r3, '2026-12-01', '2027-01-20'), ['2026-12-06', '2026-12-27', '2027-01-17']);
});

test('every N weeks keeps its rhythm across the clock change', () => {
  const r = rule({ mode: 'fixed', frequency: 'every_n_weeks', interval_weeks: 2, weekdays: [6], start_date: '2027-03-21' });
  // BST starts Sun 28 Mar 2027
  assert.deepEqual(between(r, '2027-03-21', '2027-04-18'), ['2027-03-21', '2027-04-04', '2027-04-18']);
});

test('dates of the month, with 29-31 in short months using the last day', () => {
  const r = rule({ mode: 'fixed', frequency: 'monthly_dates', month_dates: [15, 1], start_date: '2026-01-01' });
  assert.deepEqual(between(r, '2026-12-01', '2027-01-31'), ['2026-12-01', '2026-12-15', '2027-01-01', '2027-01-15']);

  const r31 = rule({ mode: 'fixed', frequency: 'monthly_dates', month_dates: [31], start_date: '2026-01-01' });
  assert.deepEqual(between(r31, '2027-01-01', '2027-06-30'),
    ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']);

  const r29 = rule({ mode: 'fixed', frequency: 'monthly_dates', month_dates: [29], start_date: '2026-01-01' });
  assert.deepEqual(between(r29, '2027-02-01', '2027-03-01'), ['2027-02-28']); // non-leap
  assert.deepEqual(between(r29, '2028-02-01', '2028-03-01'), ['2028-02-29']); // leap

  // 30th and 31st both picked: only once in a 30-day month
  const both = rule({ mode: 'fixed', frequency: 'monthly_dates', month_dates: [30, 31], start_date: '2026-01-01' });
  assert.deepEqual(between(both, '2027-04-01', '2027-04-30'), ['2027-04-30']);
  assert.deepEqual(between(both, '2027-02-01', '2027-02-28'), ['2027-02-28']);
});

test('once a year, e.g. a birthday', () => {
  const r = rule({ mode: 'fixed', frequency: 'yearly', year_month: 2, year_day: 14 });
  assert.ok(R.occursOn(r, '2027-02-14'));
  assert.ok(R.occursOn(r, '2028-02-14'));
  assert.ok(!R.occursOn(r, '2027-02-15'));
  assert.equal(R.nextYearlyOccurrence(r, TODAY), '2027-02-14');
  assert.equal(R.describeRule(r), 'Every year on 14 Feb');
});

test('yearly on 29 Feb uses 28 Feb in non-leap years', () => {
  const r = rule({ mode: 'fixed', frequency: 'yearly', year_month: 2, year_day: 29, start_date: '2026-01-01' });
  assert.ok(R.occursOn(r, '2026-02-28'));
  assert.ok(R.occursOn(r, '2027-02-28'));
  assert.ok(!R.occursOn(r, '2028-02-28'));
  assert.ok(R.occursOn(r, '2028-02-29'));
  assert.deepEqual(between(r, '2027-01-01', '2028-12-31'), ['2027-02-28', '2028-02-29']);
  assert.equal(R.nextYearlyOccurrence(r, '2027-03-01'), '2028-02-29');
});

test('yearly date validation', () => {
  assert.throws(() => rule({ mode: 'fixed', frequency: 'yearly', year_month: 4, year_day: 31 }), /doesn't exist/);
  assert.throws(() => rule({ mode: 'fixed', frequency: 'yearly', year_month: 2, year_day: 30 }), /doesn't exist/);
  assert.throws(() => rule({ mode: 'fixed', frequency: 'yearly', year_month: 13, year_day: 1 }));
});

test('end date stops occurrences', () => {
  const r = rule({ mode: 'fixed', frequency: 'daily', start_date: '2026-12-01', end_date: '2026-12-03' });
  assert.deepEqual(between(r, '2026-11-25', '2026-12-10'), ['2026-12-01', '2026-12-02', '2026-12-03']);
  const y = rule({ mode: 'fixed', frequency: 'yearly', year_month: 1, year_day: 5, start_date: '2026-01-01', end_date: '2027-06-01' });
  assert.equal(R.nextYearlyOccurrence(y, '2027-02-01'), null);
});

test('invalid rules are rejected with a helpful message', () => {
  assert.throws(() => rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [] }), /at least one day/);
  assert.throws(() => rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [7] }));
  assert.throws(() => rule({ mode: 'fixed', frequency: 'monthly_dates', month_dates: [0] }));
  assert.throws(() => rule({ mode: 'fixed', frequency: 'every_n_weeks', weekdays: [1], interval_weeks: 0 }));
  assert.throws(() => rule({ mode: 'fixed', frequency: 'hourly' }));
  assert.throws(() => rule({ mode: 'flexible', times_per_week: 8 }));
  assert.throws(() => rule({ mode: 'fixed', frequency: 'daily', start_date: '2026-12-05', end_date: '2026-12-01' }), /end date/);
});

test('descriptions', () => {
  assert.equal(R.describeRule(rule({ mode: 'fixed', frequency: 'daily' })), 'Every day');
  assert.equal(R.describeRule(rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [1, 5] })), 'Tue & Sat');
  assert.equal(R.describeRule(rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [0, 2, 4] })), 'Mon, Wed & Fri');
  assert.equal(R.describeRule(rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [0, 1, 2, 3, 4] })), 'Weekdays');
  assert.equal(R.describeRule(rule({ mode: 'fixed', frequency: 'every_n_weeks', interval_weeks: 2, weekdays: [0] })), 'Every 2 weeks on Mon');
  assert.equal(R.describeRule(rule({ mode: 'fixed', frequency: 'monthly_dates', month_dates: [1, 15] })), '1st & 15th of each month');
  assert.equal(R.describeRule(rule({ mode: 'fixed', frequency: 'monthly_dates', month_dates: [2, 3, 11, 22] })), '2nd, 3rd, 11th & 22nd of each month');
  assert.equal(R.describeRule(rule({ mode: 'flexible', times_per_week: 4 })), '4× a week');
});

test('daily detection (for leaving daily routines out of week/month views later)', () => {
  assert.ok(R.isDaily(rule({ mode: 'fixed', frequency: 'daily' })));
  assert.ok(R.isDaily(rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [0, 1, 2, 3, 4, 5, 6] })));
  assert.ok(!R.isDaily(rule({ mode: 'fixed', frequency: 'weekdays', weekdays: [0, 1, 2, 3, 4] })));
  assert.ok(!R.isDaily(rule({ mode: 'flexible', times_per_week: 7 })));
});
