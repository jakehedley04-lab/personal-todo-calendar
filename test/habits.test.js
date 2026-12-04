// Habit tracker tests.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createHabitStore } = require('../src/habits');

let h;
beforeEach(() => { h = createHabitStore(openDb(':memory:')); });
const T = '2026-12-04'; // Friday

test('create habits; names unique; emojis from the list', () => {
  h.create({ name: 'Read 10 pages', emoji: '📚' }, T);
  h.create({ name: 'Floss' }, T);
  assert.deepEqual(h.list(T).map((x) => `${x.emoji} ${x.name}`), ['📚 Read 10 pages', '✅ Floss']);
  assert.throws(() => h.create({ name: 'floss' }, T), /already have/);
  assert.throws(() => h.create({ name: 'X', emoji: '🍕' }, T), /emojis/);
  assert.throws(() => h.create({ name: '  ' }, T), /name/);
});

test('ticking, streaks (today counts once done) and best streak', () => {
  const id = h.create({ name: 'Read' }, '2026-11-20');
  for (const d of ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-12-02', '2026-12-03']) h.setDone(id, d, true, T);
  let x = h.list(T)[0];
  assert.equal(x.done_today, false);
  assert.equal(x.streak, 2); // Wed + Thu, today not done yet
  assert.equal(x.best, 4);
  h.setDone(id, T, true, T);
  x = h.list(T)[0];
  assert.equal(x.done_today, true);
  assert.equal(x.streak, 3);
  h.setDone(id, '2026-12-03', false, T);
  assert.equal(h.list(T)[0].streak, 1);
  assert.throws(() => h.setDone(id, '2026-12-05', true, T), /hasn't happened/);
});

test('5-week Monday-first grid and 30-day rate (from when the habit started)', () => {
  const id = h.create({ name: 'Walk' }, '2026-11-25');
  for (const d of ['2026-11-25', '2026-11-26', '2026-12-01', T]) h.setDone(id, d, true, T);
  const x = h.list(T)[0];
  assert.equal(x.grid.length, 35);
  assert.equal(x.grid[0].date, '2026-11-02'); // Monday four weeks before this week's Monday
  assert.equal(x.grid[34].date, '2026-12-06'); // this Sunday
  assert.ok(x.grid[34].future);
  assert.equal(x.grid.filter((c) => c.done).length, 4);
  assert.equal(x.rate30, 40); // 4 of the 10 days since 25 Nov
});

test('rename, change emoji, delete', () => {
  const id = h.create({ name: 'Read' }, T);
  h.update(id, { name: 'Read 20 pages', emoji: '📚' });
  assert.equal(h.list(T)[0].name, 'Read 20 pages');
  assert.equal(h.remove(id), true);
  assert.deepEqual(h.list(T), []);
});
