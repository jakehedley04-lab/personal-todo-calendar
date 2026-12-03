// Stage 4 tests: Coming Up, This Week and This Month (spec sections 6.4, 7, 12, 15).
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createTaskStore } = require('../src/tasks');
const { createSettings } = require('../src/settings');
const { comingUpView, weekView, monthView, countdownLabel } = require('../src/views');

let store;
beforeEach(() => {
  const db = openDb(':memory:');
  store = createTaskStore(db, { settings: createSettings(db) });
});
const TODAY = '2026-12-03'; // Thursday
const task = (title, due, remind) => store.createSpecific({ title, due_date: due, remind_days_before: remind });
const routine = (title, rule, remind) => store.createRoutine({ title, rule, remind_days_before: remind }, '2026-01-01');
const titles = (items) => items.map((i) => i.title);

test('countdown labels', () => {
  assert.equal(countdownLabel(TODAY, '2026-12-04'), 'Tomorrow');
  assert.equal(countdownLabel(TODAY, '2026-12-06'), 'In 3 days');
  assert.equal(countdownLabel(TODAY, '2026-12-09'), 'In 6 days');
  assert.equal(countdownLabel(TODAY, '2026-12-10'), 'Thu 10 Dec');
  assert.equal(countdownLabel(TODAY, '2026-12-12'), 'Sat 12 Dec');
});

test('Coming Up: tomorrow to 7 days ahead, soonest first; today and day 8 left out', () => {
  task('Today task', '2026-12-03');
  task('Day 8', '2026-12-11');
  task('In 7', '2026-12-10');
  task('Tomorrow', '2026-12-04');
  task('In 3', '2026-12-06');
  const { items } = comingUpView(store, TODAY);
  assert.deepEqual(titles(items), ['Tomorrow', 'In 3', 'In 7']);
  assert.deepEqual(items.map((i) => i.label), ['Tomorrow', 'In 3 days', 'Thu 10 Dec']);
});

test('Coming Up: includes non-daily routines and yearly items, excludes daily and flexible', () => {
  routine('Walk', { mode: 'fixed', frequency: 'daily' });
  routine('Every day via weekdays', { mode: 'fixed', frequency: 'weekdays', weekdays: [0, 1, 2, 3, 4, 5, 6] });
  routine('Gym', { mode: 'flexible', times_per_week: 3 });
  routine('Bins', { mode: 'fixed', frequency: 'weekdays', weekdays: [1, 5] }); // Tue, Sat
  routine('Rent', { mode: 'fixed', frequency: 'monthly_dates', month_dates: [5] });
  routine('Mum', { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 8 });
  const { items } = comingUpView(store, TODAY);
  assert.deepEqual(items.map((i) => `${i.date} ${i.title}`), [
    '2026-12-05 Bins', '2026-12-05 Rent', '2026-12-08 Bins', '2026-12-08 Mum',
  ]);
  assert.ok(items.find((i) => i.title === 'Mum').yearly);
});

test('Coming Up: done items are left out', () => {
  const t = task('Done already', '2026-12-05');
  store.setDone(t.id, true);
  const bins = routine('Bins', { mode: 'fixed', frequency: 'weekdays', weekdays: [5] });
  store.setDone(bins, true, '2026-12-05');
  assert.deepEqual(comingUpView(store, TODAY).items, []);
});

test('Early reminders: further than 7 days, shown once the reminder window starts', () => {
  routine('Birthday in 12 days, 14-day reminder', { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 15 }, 14);
  routine('Birthday in 12 days, 7-day reminder', { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 15 }, 7);
  routine('Birthday in 12 days, no reminder', { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 15 }, null);
  task('Exam in 10 days, 14-day reminder', '2026-12-13', 14);
  task('Exam in 10 days, 3-day reminder', '2026-12-13', 3);
  task('Exactly 14 days away, 14-day reminder', '2026-12-17', 14);
  task('15 days away, 14-day reminder', '2026-12-18', 14);
  task('Tomorrow', '2026-12-04');
  const { items } = comingUpView(store, TODAY);
  // Sorted by date: the 7-day items first, then the early ones.
  assert.deepEqual(titles(items), [
    'Tomorrow',
    'Exam in 10 days, 14-day reminder',
    'Birthday in 12 days, 14-day reminder',
    'Exactly 14 days away, 14-day reminder',
  ]);
  assert.ok(!items[0].early);
  assert.ok(items[1].early && items[2].early);
  assert.equal(items[2].label, 'Tue 15 Dec');
});

test('Early reminder windows crossing into a new year (2 Jan birthday, 14 days -> from 19 Dec)', () => {
  routine('New Year birthday', { mode: 'fixed', frequency: 'yearly', year_month: 1, year_day: 2 }, 14);
  assert.deepEqual(titles(comingUpView(store, '2026-12-18').items), []);
  assert.deepEqual(titles(comingUpView(store, '2026-12-19').items), ['New Year birthday']);
  const it = comingUpView(store, '2026-12-19').items[0];
  assert.equal(it.date, '2027-01-02');
  assert.equal(it.days_away, 14);
  // Window crossing into a new month too
  routine('1 March thing', { mode: 'fixed', frequency: 'yearly', year_month: 3, year_day: 1 }, 7);
  assert.ok(titles(comingUpView(store, '2027-02-22').items).includes('1 March thing'));
  assert.ok(!titles(comingUpView(store, '2027-02-21').items).includes('1 March thing'));
});

test('Early reminder for 29 Feb birthday in a non-leap year uses 28 Feb', () => {
  routine('Leap birthday', { mode: 'fixed', frequency: 'yearly', year_month: 2, year_day: 29 }, 14);
  const items = comingUpView(store, '2027-02-14').items;
  assert.equal(items.length, 1);
  assert.equal(items[0].date, '2027-02-28');
});

test('Early reminders do not show in Today (only things actually due today)', () => {
  const { dayView } = require('../src/views');
  routine('Birthday', { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 10 }, 14);
  task('Exam', '2026-12-10', 14);
  const today = dayView(store, TODAY);
  assert.deepEqual(today.items, []);
});

test('This Week: 7 days from today grouped by day; daily routines out; flexible once at the top', () => {
  routine('Walk', { mode: 'fixed', frequency: 'daily' });
  const gym = routine('Gym', { mode: 'flexible', times_per_week: 3 });
  routine('Bins', { mode: 'fixed', frequency: 'weekdays', weekdays: [3, 5] }); // Thu, Sat
  task('Before week', '2026-12-02');
  task('Friday task', '2026-12-04');
  task('Next Monday', '2026-12-07');
  task('Day 8, too far', '2026-12-10');
  store.setDone(gym, true, '2026-12-01'); // done Tuesday

  const w = weekView(store, TODAY);
  assert.deepEqual(w.days.map((d) => d.date),
    ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(w.days.map((d) => titles(d.items)), [['Bins'], ['Friday task'], ['Bins'], [], ['Next Monday'], [], []]);
  assert.equal(w.flexible.length, 1);
  assert.equal(w.flexible[0].title, 'Gym');
  assert.equal(w.flexible[0].week_count, 1);
  assert.equal(w.flexible[0].week_target, 3);
  // Always 7 days, even from a Sunday
  const sun = weekView(store, '2026-12-06').days.map((d) => d.date);
  assert.equal(sun.length, 7);
  assert.equal(sun[6], '2026-12-12');
});

test('This Week: done items stay in their day, marked done', () => {
  const t = task('Friday task', '2026-12-04');
  store.setDone(t.id, true);
  const w = weekView(store, TODAY);
  assert.ok(w.days[1].items[0].done);
});

test('This Month: every date in the month with items; daily routines out; yearly in', () => {
  routine('Walk', { mode: 'fixed', frequency: 'daily' });
  routine('Rent', { mode: 'fixed', frequency: 'monthly_dates', month_dates: [1, 31] });
  routine('Mum', { mode: 'fixed', frequency: 'yearly', year_month: 2, year_day: 29 });
  task('Feb task', '2027-02-10');
  task('March task', '2027-03-01');
  const m = monthView(store, '2027-02');
  assert.equal(m.days.length, 28);
  assert.equal(m.first, '2027-02-01');
  assert.equal(m.last, '2027-02-28');
  const withItems = m.days.filter((d) => d.items.length).map((d) => `${d.date}: ${titles(d.items).join(', ')}`);
  assert.deepEqual(withItems, [
    '2027-02-01: Rent',
    '2027-02-10: Feb task',
    '2027-02-28: Rent, Mum', // 31st -> last day; 29 Feb -> 28 Feb
  ]);
  assert.equal(monthView(store, '2028-02').days.length, 29);
});
