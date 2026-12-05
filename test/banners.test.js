// Banners at the top of Today: sleep nudge, moving a day's tasks on, older unfinished tasks; and the Yesterday view.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

let server, base, db, cookie;
const clock = { t: Date.parse('2026-12-04T12:00:00Z') }; // Friday 4 Dec (GMT, so UK time = UTC)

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
const at = (iso) => { clock.t = Date.parse(iso); };
const banners = async () => (await json('GET', '/api/views/today')).body.banners;
const kinds = (b) => b.map((x) => x.kind);
const find = (b, kind) => b.find((x) => x.kind === kind);
const add = (title, due) => json('POST', '/api/tasks', { title, due_date: due });

test('setup: a task left from Wednesday, one for Thursday and one for Friday', async () => {
  await add('Old task', '2026-12-02');
  await add('Thursday task', '2026-12-03');
  await add('Friday task', '2026-12-04');
});

test('sleep banner shows 5:30am-11am only, until sleep is logged', async () => {
  at('2026-12-04T05:29:00Z');
  assert.ok(!kinds(await banners()).includes('sleep'));
  at('2026-12-04T05:30:00Z');
  assert.ok(kinds(await banners()).includes('sleep'));
  at('2026-12-04T10:59:00Z');
  assert.ok(kinds(await banners()).includes('sleep'));
  at('2026-12-04T11:00:00Z');
  assert.ok(!kinds(await banners()).includes('sleep'));
  at('2026-12-04T07:00:00Z');
  await json('PUT', '/api/sleep/2026-12-04', { bedtime: '23:00', wake_time: '07:00', feeling: 4, dream: '' });
  assert.ok(!kinds(await banners()).includes('sleep'));
});

test('before 11am: yesterday\'s tasks are offered for today; older ones are separate', async () => {
  at('2026-12-04T08:00:00Z');
  const b = await banners();
  const carry = find(b, 'carry');
  assert.equal(carry.date, '2026-12-03');
  assert.equal(carry.to, 'today');
  assert.deepEqual(carry.items.map((i) => i.title), ['Thursday task']);
  assert.deepEqual(find(b, 'overdue').items.map((i) => i.title), ['Old task']);
});

test('between 11am and 9pm: no move banner; everything earlier is in the overdue banner', async () => {
  at('2026-12-04T11:00:00Z');
  const b = await banners();
  assert.equal(find(b, 'carry'), undefined);
  assert.deepEqual(find(b, 'overdue').items.map((i) => i.title), ['Old task', 'Thursday task']);
});

test('from 9pm: today\'s unfinished tasks are offered for tomorrow', async () => {
  at('2026-12-04T21:00:00Z');
  const carry = find(await banners(), 'carry');
  assert.equal(carry.date, '2026-12-04');
  assert.equal(carry.to, 'tomorrow');
  assert.deepEqual(carry.items.map((i) => i.title), ['Friday task']);
});

test('closing the move banner at night keeps it closed the next morning (same task day)', async () => {
  assert.equal((await json('POST', '/api/banners/dismiss', { kind: 'carry', date: '2026-12-04' })).status, 200);
  assert.equal(find(await banners(), 'carry'), undefined);
  at('2026-12-05T09:00:00Z'); // Saturday morning
  assert.equal(find(await banners(), 'carry'), undefined);
});

test('closing the overdue banner hides it for that day only', async () => {
  at('2026-12-05T12:00:00Z');
  await json('POST', '/api/banners/dismiss', { kind: 'overdue', date: '2026-12-05' });
  assert.equal(find(await banners(), 'overdue'), undefined);
  at('2026-12-06T12:00:00Z');
  assert.ok(find(await banners(), 'overdue'));
});

test('dismiss checks its input', async () => {
  assert.equal((await json('POST', '/api/banners/dismiss', { kind: 'nope', date: '2026-12-06' })).status, 400);
  assert.equal((await json('POST', '/api/banners/dismiss', { kind: 'sleep', date: 'soon' })).status, 400);
});

test('Yesterday view shows the day before, including done items', async () => {
  at('2026-12-04T12:00:00Z');
  const ids = (await json('GET', '/api/views/today')).body;
  assert.equal(ids.today, '2026-12-04');
  const y = (await json('GET', '/api/views/yesterday')).body;
  assert.equal(y.date, '2026-12-03');
  assert.deepEqual(y.items.map((i) => i.title), ['Thursday task']);
  await json('POST', `/api/tasks/${y.items[0].id}/done`, { done: true });
  const y2 = (await json('GET', '/api/views/yesterday')).body;
  assert.deepEqual(y2.done.map((i) => i.title), ['Thursday task']);
});
