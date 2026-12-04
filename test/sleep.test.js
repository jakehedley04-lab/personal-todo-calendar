// Sleep tracker tests.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createSleepStore, sleepMinutes } = require('../src/sleep');

let s;
beforeEach(() => { s = createSleepStore(openDb(':memory:')); });
const T = '2026-12-04';

test('hours slept, including going to bed before or after midnight', () => {
  assert.equal(sleepMinutes('23:15', '07:00'), 465);
  assert.equal(sleepMinutes('00:30', '08:00'), 450);
  assert.equal(sleepMinutes('22:00', '22:00'), 1440);
  assert.equal(sleepMinutes(null, '07:00'), null);
});

test('save an entry with feeling and dream; re-saving replaces it', () => {
  const e = s.save(T, { bedtime: '23:00', wake_time: '06:45', feeling: 4, dream: '  Flying over the sea  ' });
  assert.equal(e.minutes, 465);
  assert.equal(e.feeling_label, 'Good');
  assert.equal(e.dream, 'Flying over the sea');
  assert.equal(s.save(T, { bedtime: '23:30', wake_time: '07:30' }).minutes, 480);
  assert.equal(s.get(T).dream, '');
  assert.equal(s.remove(T), true);
  assert.equal(s.get(T), null);
});

test('validation', () => {
  assert.throws(() => s.save(T, {}), /at least one/);
  assert.throws(() => s.save(T, { bedtime: '25:00' }), /bedtime/);
  assert.throws(() => s.save(T, { wake_time: '7am' }), /wake-up/);
  assert.throws(() => s.save(T, { feeling: 6 }), /1 to 5/);
  assert.throws(() => s.save('yesterday', { feeling: 3 }), /date/);
  assert.ok(s.save(T, { dream: 'Just a dream' })); // a dream on its own is fine
});

test('recent nights, 7-day averages, dream list and month summary', () => {
  s.save('2026-12-02', { bedtime: '23:00', wake_time: '07:00', feeling: 5, dream: 'Lost in a library' });
  s.save('2026-12-03', { bedtime: '00:00', wake_time: '06:00', feeling: 2 });
  s.save(T, { bedtime: '22:30', wake_time: '06:30', feeling: 4 });
  const r = s.recent(T, 3);
  assert.deepEqual(r.map((x) => x.date), ['2026-12-02', '2026-12-03', T]);
  assert.equal(r[1].entry.minutes, 360);
  assert.deepEqual(s.stats(T), { nights: 3, avg_minutes: 440, avg_feeling: 3.7 });
  assert.deepEqual(s.dreams().map((d) => d.dream), ['Lost in a library']);
  assert.deepEqual(s.month('2026-12-01', '2026-12-31')['2026-12-02'], { minutes: 480, feeling: 5, dream: true });
});
