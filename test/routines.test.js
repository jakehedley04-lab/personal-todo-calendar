// Stage 3 tests: routines in the Today/Tomorrow views, ticking, flexible counters,
// and the "routines don't pile up" rule.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

let server, base, db, cookie;
const clock = { t: 0 };
// Set the clock to midday UK time on a date (handles BST automatically via a UTC 11:00/12:00 guess).
const setDay = (iso, hhmm = '12:00') => { clock.t = Date.parse(`${iso}T${hhmm}:00Z`); };

before(async () => {
  setDay('2026-12-03'); // Thursday
  db = openDb(':memory:');
  const app = createApp(db, { now: () => clock.t });
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  const res = await call('POST', '/api/setup', { username: 'jake', password: 'correct horse' });
  cookie = res.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); db.close(); });

function call(method, path, body) {
  return fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const json = async (method, path, body) => {
  const res = await call(method, path, body);
  return { status: res.status, body: await res.json() };
};
const view = async (name) => (await json('GET', `/api/views/${name}`)).body;
const titles = (list) => list.map((i) => i.title).sort();
const addRoutine = async (title, rule, extra = {}) => {
  const r = await json('POST', '/api/tasks', { type: 'routine', title, rule, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.task.id;
};
const tick = (id, date, done = true) => json('POST', `/api/tasks/${id}/done`, { date, done });

let walk, bins, gym, bday;

test('create routines of each kind', async () => {
  walk = await addRoutine('Walk', { mode: 'fixed', frequency: 'daily' });
  bins = await addRoutine('Bins', { mode: 'fixed', frequency: 'weekdays', weekdays: [3] }); // Thursdays
  gym = await addRoutine('Gym', { mode: 'flexible', times_per_week: 2 });
  bday = await addRoutine('Mum birthday', { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 4 });
  await addRoutine('Rent', { mode: 'fixed', frequency: 'monthly_dates', month_dates: [31] });
  await addRoutine('Bad', { mode: 'fixed', frequency: 'weekdays', weekdays: [] }).catch(() => {});
  const list = (await json('GET', '/api/routines')).body.routines;
  assert.deepEqual(list.map((r) => r.title), ['Walk', 'Bins', 'Gym', 'Mum birthday', 'Rent']);
});

test('yearly routines get a 7-day early reminder by default; others get none', async () => {
  assert.equal((await json('GET', `/api/tasks/${bday}`)).body.task.remind_days_before, 7);
  assert.equal((await json('GET', `/api/tasks/${walk}`)).body.task.remind_days_before, null);
  const custom = await addRoutine('Anniversary', { mode: 'fixed', frequency: 'yearly', year_month: 6, year_day: 1 }, { remind_days_before: 14 });
  assert.equal((await json('GET', `/api/tasks/${custom}`)).body.task.remind_days_before, 14);
  const none = await addRoutine('Holiday', { mode: 'fixed', frequency: 'yearly', year_month: 8, year_day: 1 }, { remind_days_before: null });
  assert.equal((await json('GET', `/api/tasks/${none}`)).body.task.remind_days_before, null);
});

test('Today shows the right routines with counters', async () => {
  const t = await view('today'); // Thu 3 Dec
  assert.deepEqual(titles(t.items), ['Bins', 'Gym', 'Walk']);
  const g = t.items.find((i) => i.title === 'Gym');
  assert.equal(g.week_count, 0);
  assert.equal(g.week_target, 2);
  assert.equal(t.items.find((i) => i.title === 'Bins').rule_text, 'Thu');
});

test('Tomorrow: the yearly birthday is there; early reminders are not shown in Today/Tomorrow', async () => {
  const tom = await view('tomorrow'); // Fri 4 Dec
  assert.deepEqual(titles(tom.items), ['Gym', 'Mum birthday', 'Walk']);
  assert.ok(tom.items.find((i) => i.title === 'Mum birthday').yearly);
});

test('ticking a fixed routine completes only that day', async () => {
  await tick(walk, '2026-12-03');
  let t = await view('today');
  assert.deepEqual(titles(t.done), ['Walk']);
  assert.ok(!t.items.some((i) => i.title === 'Walk'));
  // Tomorrow it is back, not done
  assert.ok((await view('tomorrow')).items.some((i) => i.title === 'Walk'));
  // Untick
  await tick(walk, '2026-12-03', false);
  t = await view('today');
  assert.ok(t.items.some((i) => i.title === 'Walk'));
});

test('cannot tick a fixed routine on a day it is not scheduled', async () => {
  const r = await tick(bins, '2026-12-04');
  assert.equal(r.status, 400);
});

test('routines don\'t pile up: missed days are not carried over', async () => {
  // Walk and Bins left unticked on Thu 3 Dec. On Fri: one Walk, no Bins.
  setDay('2026-12-04');
  const t = await view('today');
  assert.equal(t.items.filter((i) => i.title === 'Walk').length, 1);
  assert.ok(!t.items.some((i) => i.title === 'Bins'));
  assert.equal(t.items.find((i) => i.title === 'Walk').date, '2026-12-04');
  // A week later, still exactly one Bins on Thursday
  setDay('2026-12-10');
  assert.equal((await view('today')).items.filter((i) => i.title === 'Bins').length, 1);
  setDay('2026-12-04');
});

test('flexible: counter goes up, hides once the weekly target is reached', async () => {
  // Fri 4 Dec: tick gym
  await tick(gym, '2026-12-04');
  let t = await view('today');
  const g = t.done.find((i) => i.title === 'Gym');
  assert.equal(g.week_count, 1);
  // At most one per day: ticking again does nothing
  await tick(gym, '2026-12-04');
  t = await view('today');
  assert.equal(t.done.find((i) => i.title === 'Gym').week_count, 1);

  // Sat 5 Dec: shows 1/2, tick -> 2/2
  setDay('2026-12-05');
  t = await view('today');
  assert.equal(t.items.find((i) => i.title === 'Gym').week_count, 1);
  await tick(gym, '2026-12-05');
  t = await view('today');
  assert.equal(t.done.find((i) => i.title === 'Gym').week_count, 2);

  // Sun 6 Dec: target reached, hidden; can't tick
  setDay('2026-12-06');
  t = await view('today');
  assert.ok(![...t.items, ...t.done].some((i) => i.title === 'Gym'));
  assert.equal((await tick(gym, '2026-12-06')).status, 400);
});

test('flexible counter resets on Monday 00:00 UK time', async () => {
  setDay('2026-12-06', '23:59'); // Sunday 23:59 GMT
  assert.ok(!(await view('today')).items.some((i) => i.title === 'Gym'));
  setDay('2026-12-07', '00:00'); // Monday 00:00 GMT
  const g = (await view('today')).items.find((i) => i.title === 'Gym');
  assert.equal(g.week_count, 0);
});

test('flexible counter resets on Monday 00:00 in summer time (BST)', async () => {
  const id = await addRoutine('Swim', { mode: 'flexible', times_per_week: 1, start_date: '2026-12-01' });
  // Sunday 5 July 2026: tick once -> target reached
  clock.t = Date.parse('2027-07-04T10:00:00Z'); // Sun 4 Jul 2027, 11:00 BST
  // login session may have expired after this jump; log in again
  const res = await call('POST', '/api/login', { username: 'jake', password: 'correct horse' });
  cookie = res.headers.get('set-cookie').split(';')[0];
  await tick(id, '2027-07-04');
  clock.t = Date.parse('2027-07-04T22:59:00Z'); // 23:59 BST Sunday
  assert.ok(!(await view('today')).items.some((i) => i.title === 'Swim'));
  clock.t = Date.parse('2027-07-04T23:00:00Z'); // 00:00 BST Monday 5 July
  const t = await view('today');
  assert.equal(t.date, '2027-07-05');
  assert.equal(t.items.find((i) => i.title === 'Swim').week_count, 0);
});

test('monthly 31st shows on the last day of a short month', async () => {
  clock.t = Date.parse('2027-04-30T11:00:00Z');
  assert.ok((await view('today')).items.some((i) => i.title === 'Rent'));
  clock.t = Date.parse('2027-04-29T11:00:00Z');
  assert.ok(!(await view('today')).items.some((i) => i.title === 'Rent'));
});

test('edit a routine: change its rule and title; completions stay', async () => {
  setDay('2026-12-04');
  const r = await json('PATCH', `/api/tasks/${bins}`, {
    title: 'Bins out', rule: { mode: 'fixed', frequency: 'weekdays', weekdays: [4], start_date: '2026-12-03' },
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.rule_text, 'Fri');
  assert.ok((await view('today')).items.some((i) => i.title === 'Bins out'));
  // Switch a routine to yearly: remind setting can be set
  const y = await json('PATCH', `/api/tasks/${walk}`, {
    rule: { mode: 'fixed', frequency: 'yearly', year_month: 1, year_day: 1 }, remind_days_before: 3,
  });
  assert.equal(y.body.task.remind_days_before, 3);
  // Back to daily: reminder cleared
  const d = await json('PATCH', `/api/tasks/${walk}`, { rule: { mode: 'fixed', frequency: 'daily', start_date: '2026-12-01' } });
  assert.equal(d.body.task.remind_days_before, null);
  // Routines have no due date
  assert.equal((await json('PATCH', `/api/tasks/${walk}`, { due_date: '2026-12-05' })).status, 400);
});

test('deleting a routine removes it and its ticks', async () => {
  await tick(walk, '2026-12-04');
  assert.equal((await json('DELETE', `/api/tasks/${walk}`, {})).status, 200);
  assert.ok(!(await view('today')).items.some((i) => i.title === 'Walk'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM routine_completions WHERE task_id = ?').get(walk).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM routine_rules WHERE task_id = ?').get(walk).n, 0);
});
