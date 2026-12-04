// Stage 6 tests: evening / morning unfinished-task prompts and settings (spec sections 9 and 10).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

let server, base, db, cookie;
const clock = { t: Date.parse('2026-12-04T12:00:00Z') }; // Friday 4 Dec, 12:00 GMT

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
const prompts = async () => (await json('GET', '/api/prompts')).body;
const add = async (title, due, extra = {}) => (await json('POST', '/api/tasks', { title, due_date: due, ...extra })).body.task.id;
const titles = (p) => (p ? p.items.map((i) => i.title) : null);

let milk, bins, concert, stepId;

test('setup: tasks, an event, a routine and a goal step for today', async () => {
  milk = await add('Buy milk', '2026-12-04');
  await add('Already done', '2026-12-04').then((id) => json('POST', `/api/tasks/${id}/done`, { done: true }));
  concert = await add('Concert', '2026-12-04', { category: 'concert' });
  bins = (await json('POST', '/api/tasks', { type: 'routine', title: 'Bins', rule: { mode: 'fixed', frequency: 'daily' } })).body.task.id;
  const g = (await json('POST', '/api/tasks', { type: 'goal', title: 'Goal', steps: [{ title: 'Step today', due_date: '2026-12-04' }] })).body;
  stepId = g.steps[0].id;
  assert.ok(milk && concert && bins && stepId);
});

test('no evening prompt before the end-of-day time (default 21:00)', async () => {
  at('2026-12-04T20:59:00Z');
  const p = await prompts();
  assert.equal(p.end_of_day_time, '21:00');
  assert.equal(p.evening, null);
  assert.equal(p.morning, null);
});

test('evening prompt after 21:00 lists only unfinished tasks and dated goal steps (no events, routines, done items)', async () => {
  at('2026-12-04T21:00:00Z');
  const p = await prompts();
  assert.deepEqual(titles(p.evening), ['Buy milk', 'Step today']);
  assert.equal(p.evening.items[1].goal_title, 'Goal');
});

test('evening prompt shows at most once per day (tracked in the DB, so on any device)', async () => {
  await json('POST', '/api/prompts/seen', { type: 'evening' });
  assert.equal((await prompts()).evening, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM prompt_log').get().n, 1);
});

test('confirming moves ticked tasks to tomorrow; others can be re-dated or deleted', async () => {
  const extra = await add('Delete me', '2026-12-04');
  const later = await add('Later', '2026-12-04');
  const r = await json('POST', '/api/tasks/batch', {
    move: [milk, stepId], to: 'tomorrow', delete: [extra], dates: [{ id: later, date: '2026-12-10' }],
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { moved: 2, redated: 1, deleted: 1 });
  assert.equal((await json('GET', `/api/tasks/${milk}`)).body.task.due_date, '2026-12-05');
  assert.equal((await json('GET', `/api/tasks/${stepId}`)).body.task.due_date, '2026-12-05');
  assert.equal((await json('GET', `/api/tasks/${later}`)).body.task.due_date, '2026-12-10');
  assert.equal((await json('GET', `/api/tasks/${extra}`)).status, 404);
});

test('events, routines and goals cannot be moved by the prompt', async () => {
  for (const id of [concert, bins]) {
    const r = await json('POST', '/api/tasks/batch', { move: [id], to: 'tomorrow' });
    assert.equal(r.status, 400);
  }
  // all-or-nothing: a bad id cancels the whole batch
  const ok = await add('Should stay', '2026-12-04');
  assert.equal((await json('POST', '/api/tasks/batch', { move: [ok, concert], to: 'tomorrow' })).status, 400);
  assert.equal((await json('GET', `/api/tasks/${ok}`)).body.task.due_date, '2026-12-04');
});

test('morning prompt: first open on a new day lists unfinished tasks from earlier days', async () => {
  at('2026-12-06T08:00:00Z'); // Sunday: milk + step were moved to Sat 5th and not done
  const p = await prompts();
  // Oldest first: left on the 4th, then the two moved to the 5th
  assert.deepEqual(titles(p.morning), ['Should stay', 'Buy milk', 'Step today']);
  assert.ok(titles(p.morning).includes('Buy milk'));
  assert.ok(titles(p.morning).includes('Should stay')); // left on the 4th
  assert.ok(!titles(p.morning).includes('Concert'));
  assert.ok(!titles(p.morning).includes('Later')); // not overdue yet (10th)
  // overdue count for the Today banner
  assert.equal((await json('GET', '/api/views/today')).body.overdue_count, p.morning.items.length);
});

test('morning prompt: add to today, and only shown once', async () => {
  const p = await prompts();
  await json('POST', '/api/prompts/seen', { type: 'morning' });
  await json('POST', '/api/tasks/batch', { move: p.morning.items.map((i) => i.id), to: 'today' });
  assert.equal((await prompts()).morning, null);
  const today = (await json('GET', '/api/views/today')).body;
  assert.ok(today.items.some((i) => i.title === 'Buy milk'));
  assert.equal(today.overdue_count, 0);
  assert.deepEqual((await json('GET', '/api/overdue')).body.items, []);
});

test('steps of completed goals are not included', async () => {
  const g = (await json('POST', '/api/tasks', { type: 'goal', title: 'Done goal', steps: [{ title: 'Old step', due_date: '2026-12-01' }] })).body;
  await json('POST', `/api/tasks/${g.task.id}/done`, { done: true });
  assert.ok(!(await json('GET', '/api/overdue')).body.items.some((i) => i.title === 'Old step'));
});

test('end-of-day time follows the setting, in UK time (BST in summer)', async () => {
  assert.equal((await json('PATCH', '/api/settings', { end_of_day_time: '19:30' })).status, 200);
  await add('Summer task', '2027-07-01');
  at('2027-07-01T18:29:00Z'); // 19:29 BST
  const res = await call('POST', '/api/login', { username: 'jake', password: 'correct horse' }); // session expired after months
  cookie = res.headers.get('set-cookie').split(';')[0];
  assert.equal((await prompts()).evening, null);
  at('2027-07-01T18:30:00Z'); // 19:30 BST
  assert.ok(titles((await prompts()).evening).includes('Summer task'));
});

test('settings validation', async () => {
  assert.equal((await json('PATCH', '/api/settings', { end_of_day_time: '25:00' })).status, 400);
  assert.equal((await json('PATCH', '/api/settings', { end_of_day_time: '9pm' })).status, 400);
  assert.equal((await json('PATCH', '/api/settings', { yearly_remind_default: 5 })).status, 400);
  const r = await json('PATCH', '/api/settings', { yearly_remind_default: 0 });
  assert.equal(r.body.settings.yearly_remind_default, 0);
  // With "none" as the default, new birthdays get no early reminder
  const b = (await json('POST', '/api/tasks', { type: 'routine', title: 'B', rule: { mode: 'fixed', frequency: 'yearly', year_month: 1, year_day: 1 } })).body;
  assert.equal(b.task.remind_days_before, null);
  await json('PATCH', '/api/settings', { yearly_remind_default: 14 });
  const c = (await json('POST', '/api/tasks', { type: 'routine', title: 'C', rule: { mode: 'fixed', frequency: 'yearly', year_month: 1, year_day: 1 } })).body;
  assert.equal(c.task.remind_days_before, 14);
  assert.equal((await json('POST', '/api/prompts/seen', { type: 'lunch' })).status, 400);
});
