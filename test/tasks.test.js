// Stage 2 tests: adding, viewing, ticking, editing and deleting specific tasks.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

let server, base, db, cookie;
const clock = { t: Date.parse('2026-12-03T10:00:00Z') }; // Thursday 3 Dec 2026

before(async () => {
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

test('task routes require login', async () => {
  const res = await fetch(base + '/api/views/today');
  assert.equal(res.status, 401);
  const res2 = await fetch(base + '/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"title":"x","due_date":"today"}' });
  assert.equal(res2.status, 401);
});

test('Today and Tomorrow start empty and know their dates', async () => {
  const t = await view('today');
  assert.equal(t.date, '2026-12-03');
  assert.equal(t.tomorrow, '2026-12-04');
  assert.deepEqual(t.items, []);
  assert.equal((await view('tomorrow')).date, '2026-12-04');
});

let milkId;
test('add a task for today, tomorrow and a picked date', async () => {
  const a = await json('POST', '/api/tasks', { type: 'specific', title: '  Buy   milk ', due_date: 'today' });
  assert.equal(a.status, 201);
  assert.equal(a.body.task.title, 'Buy milk');
  assert.equal(a.body.task.due_date, '2026-12-03');
  milkId = a.body.task.id;
  await json('POST', '/api/tasks', { title: 'Call mum', due_date: 'tomorrow', remind_days_before: 3 });
  await json('POST', '/api/tasks', { title: 'Dentist', due_date: '2026-12-20' });

  assert.deepEqual((await view('today')).items.map((i) => i.title), ['Buy milk']);
  const tom = (await view('tomorrow')).items;
  assert.deepEqual(tom.map((i) => i.title), ['Call mum']);
  assert.equal(tom[0].remind_days_before, 3);
});

test('bad input is rejected', async () => {
  assert.equal((await json('POST', '/api/tasks', { title: '', due_date: 'today' })).status, 400);
  assert.equal((await json('POST', '/api/tasks', { title: 'x', due_date: '2026-02-30' })).status, 400);
  assert.equal((await json('POST', '/api/tasks', { title: 'x', due_date: 'today', remind_days_before: 5 })).status, 400);
  assert.equal((await json('POST', '/api/tasks', { title: 'x'.repeat(201), due_date: 'today' })).status, 400);
  assert.equal((await json('POST', '/api/tasks', { type: 'routine', title: 'x' })).status, 400);
});

test('tick moves a task to Done, untick moves it back', async () => {
  await json('POST', `/api/tasks/${milkId}/done`, { done: true });
  let t = await view('today');
  assert.equal(t.items.length, 0);
  assert.equal(t.done.length, 1);
  assert.ok(t.done[0].done);
  await json('POST', `/api/tasks/${milkId}/done`, { done: false });
  t = await view('today');
  assert.equal(t.items.length, 1);
  assert.equal(t.done.length, 0);
});

test('edit title, notes, reminder and move date', async () => {
  const r = await json('PATCH', `/api/tasks/${milkId}`, {
    title: 'Buy oat milk', notes: 'Tesco', remind_days_before: '', due_date: 'tomorrow',
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.task.title, 'Buy oat milk');
  assert.equal(r.body.task.notes, 'Tesco');
  assert.equal(r.body.task.remind_days_before, null);
  assert.equal((await view('today')).items.length, 0);
  // Oldest-added first, so the moved task keeps its place.
  assert.deepEqual((await view('tomorrow')).items.map((i) => i.title), ['Buy oat milk', 'Call mum']);
  assert.equal((await json('PATCH', `/api/tasks/${milkId}`, { title: ' ' })).status, 400);
});

test('delete removes the task', async () => {
  assert.equal((await json('DELETE', `/api/tasks/${milkId}`, {})).status, 200);
  assert.equal((await json('GET', `/api/tasks/${milkId}`)).status, 404);
  assert.equal((await json('DELETE', `/api/tasks/${milkId}`, {})).status, 404);
  assert.deepEqual((await view('tomorrow')).items.map((i) => i.title), ['Call mum']);
});

test('after midnight UK time, Tomorrow\'s tasks show in Today', async () => {
  clock.t = Date.parse('2026-12-04T00:05:00Z');
  assert.deepEqual((await view('today')).items.map((i) => i.title), ['Call mum']);
});

test('in summer, 23:30 UTC already counts as the next UK day', async () => {
  clock.t = Date.parse('2027-06-30T12:00:00Z');
  // Months later the 90-day login has expired, so log in again.
  assert.equal((await call('GET', '/api/views/today')).status, 401);
  const res = await call('POST', '/api/login', { username: 'jake', password: 'correct horse' });
  cookie = res.headers.get('set-cookie').split(';')[0];
  await json('POST', '/api/tasks', { title: 'Summer task', due_date: 'tomorrow' });
  clock.t = Date.parse('2027-06-30T23:30:00Z'); // 00:30 BST on 1 July
  assert.deepEqual((await view('today')).items.map((i) => i.title), ['Summer task']);
});

test('settings: save and reset emoji choices', async () => {
  let r = await json('PATCH', '/api/settings', { category_emojis: { holiday: '🌴' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.settings.category_emojis, { holiday: '🌴' });
  r = await json('GET', '/api/settings');
  assert.equal(r.body.settings.category_emojis.holiday, '🌴');
  assert.equal((await json('PATCH', '/api/settings', { category_emojis: { holiday: 'palm' } })).status, 400);
  r = await json('PATCH', '/api/settings', { category_emojis: {} });
  assert.deepEqual(r.body.settings.category_emojis, {});
});
