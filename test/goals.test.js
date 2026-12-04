// Stage 5 tests: goals, steps, deadlines and where they appear (spec 6.3, 6.4, 7, 8).
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createTaskStore } = require('../src/tasks');
const { createSettings } = require('../src/settings');
const { dayView, comingUpView, weekView, monthView, goalsView, deadlineLabel } = require('../src/views');

let store;
beforeEach(() => {
  const db = openDb(':memory:');
  store = createTaskStore(db, { settings: createSettings(db) });
});
const TODAY = '2026-12-04'; // Friday
const titles = (items) => items.map((i) => i.title);

test('countdown labels', () => {
  assert.equal(deadlineLabel(TODAY, '2026-12-16'), '12 days left');
  assert.equal(deadlineLabel(TODAY, '2026-12-05'), '1 day left');
  assert.equal(deadlineLabel(TODAY, TODAY), 'Due today');
  assert.equal(deadlineLabel(TODAY, '2026-12-03'), 'Overdue by 1 day');
  assert.equal(deadlineLabel(TODAY, '2026-12-02'), 'Overdue by 2 days');
});

test('create a goal with steps; progress counts done steps', () => {
  const id = store.createGoal({
    title: 'Run a half marathon', deadline: '2027-03-01', notes: 'Spring race',
    steps: [{ title: 'Buy shoes', due_date: '2026-12-05' }, { title: 'Run 10k' }, { title: '  ' }],
  });
  const steps = store.stepsOf(id);
  assert.deepEqual(titles(steps), ['Buy shoes', 'Run 10k']); // blank step ignored
  store.setDone(steps[0].id, true);
  const g = goalsView(store, TODAY).active[0];
  assert.equal(g.steps_total, 2);
  assert.equal(g.steps_done, 1);
  assert.equal(g.deadline_label, '87 days left');
  assert.ok(!g.overdue);
});

test('a goal with no steps can be ticked complete directly; completed goals move to their own list', () => {
  const id = store.createGoal({ title: 'Read a book' });
  store.setDone(id, true);
  const v = goalsView(store, TODAY);
  assert.equal(v.active.length, 0);
  assert.deepEqual(titles(v.completed), ['Read a book']);
  store.setDone(id, false);
  assert.equal(goalsView(store, TODAY).active.length, 1);
});

test('Goals tab order: soonest deadline first, no deadline last; overdue flagged', () => {
  store.createGoal({ title: 'No deadline' });
  store.createGoal({ title: 'Later', deadline: '2027-06-01' });
  store.createGoal({ title: 'Overdue', deadline: '2026-12-01' });
  const v = goalsView(store, TODAY).active;
  assert.deepEqual(titles(v), ['Overdue', 'Later', 'No deadline']);
  assert.ok(v[0].overdue);
  assert.equal(v[0].deadline_label, 'Overdue by 3 days');
});

test('dated steps appear in Today labelled with their goal; undated steps do not', () => {
  const id = store.createGoal({ title: 'Learn Spanish', steps: [{ title: 'Lesson 1', due_date: TODAY }, { title: 'Find a tutor' }] });
  const t = dayView(store, TODAY);
  assert.deepEqual(titles(t.items), ['Lesson 1']);
  assert.equal(t.items[0].kind, 'step');
  assert.equal(t.items[0].goal_title, 'Learn Spanish');
  assert.equal(t.items[0].goal_id, id);
  // Ticking a step moves it to Done and updates progress
  store.setDone(t.items[0].id, true);
  assert.equal(dayView(store, TODAY).done.length, 1);
  assert.equal(goalsView(store, TODAY).active[0].steps_done, 1);
});

test('a goal whose deadline is today shows in Today; ticking it completes the goal', () => {
  const id = store.createGoal({ title: 'Finish thesis', deadline: TODAY, steps: [{ title: 'Write intro' }] });
  const t = dayView(store, TODAY);
  assert.deepEqual(titles(t.items), ['Finish thesis']);
  assert.equal(t.items[0].kind, 'goal');
  assert.equal(t.items[0].steps_total, 1);
  store.setDone(id, true);
  assert.deepEqual(titles(dayView(store, TODAY).done), ['Finish thesis']);
});

test('Coming Up: steps and goal deadlines, deadlines tagged; early reminder for deadlines', () => {
  store.createGoal({ title: 'Goal A', deadline: '2026-12-08', steps: [{ title: 'Step soon', due_date: '2026-12-06' }] });
  store.createGoal({ title: 'Goal far', deadline: '2026-12-15', remind_days_before: 14 });
  store.createGoal({ title: 'Goal far, no reminder', deadline: '2026-12-15' });
  const items = comingUpView(store, TODAY).items;
  assert.deepEqual(items.map((i) => `${i.kind}:${i.title}`), ['step:Step soon', 'goal:Goal A', 'goal:Goal far']);
  assert.ok(items[2].early);
});

test('steps of a completed goal disappear from the day views', () => {
  const id = store.createGoal({ title: 'Done goal', steps: [{ title: 'Leftover step', due_date: '2026-12-06' }] });
  store.setDone(id, true);
  assert.deepEqual(comingUpView(store, TODAY).items, []);
  assert.deepEqual(monthView(store, '2026-12').days.find((d) => d.date === '2026-12-06').items, []);
});

test('This Week has dated steps but not goal deadlines; This Month has both', () => {
  store.createGoal({ title: 'G', deadline: '2026-12-07', steps: [{ title: 'S', due_date: '2026-12-06' }] });
  const w = weekView(store, TODAY);
  assert.deepEqual(w.days.flatMap((d) => titles(d.items)), ['S']);
  const m = monthView(store, '2026-12');
  assert.deepEqual(m.days.flatMap((d) => d.items.map((i) => `${i.date} ${i.title}`)), ['2026-12-06 S', '2026-12-07 G']);
});

test('editing: steps can lose their date; goals can lose their deadline; deleting a goal removes its steps', () => {
  const id = store.createGoal({ title: 'G', deadline: '2026-12-20', steps: [{ title: 'S', due_date: '2026-12-06' }] });
  const step = store.stepsOf(id)[0];
  assert.equal(store.update(step.id, { due_date: '' }, TODAY).due_date, null);
  assert.equal(store.update(id, { deadline: null }, TODAY).deadline, null);
  assert.throws(() => store.update(step.id, { deadline: '2026-12-25' }, TODAY), /Only goals/);
  const added = store.createStep(id, { title: 'Another', due_date: '2026-12-10' });
  assert.equal(added.parent_goal_id, id);
  store.remove(id);
  assert.equal(store.get(step.id), null);
  assert.equal(store.get(added.id), null);
  assert.throws(() => store.createStep(9999, { title: 'x' }), /Goal not found/);
});

test('time used towards a deadline: 0 when set, rising to 1 on the deadline', () => {
  const db2 = openDb(':memory:');
  const s2 = createTaskStore(db2, { settings: createSettings(db2), now: () => Date.parse('2026-12-01T12:00:00Z') });
  s2.createGoal({ title: 'G', deadline: '2026-12-11' });
  s2.createGoal({ title: 'No deadline' });
  const at = (d) => goalsView(s2, d).active;
  assert.equal(at('2026-12-01')[0].time_used, 0);
  assert.equal(at('2026-12-06')[0].time_used, 0.5);
  assert.equal(at('2026-12-11')[0].time_used, 1);
  assert.equal(at('2026-12-20')[0].time_used, 1);
  assert.equal(at('2026-12-06')[1].time_used, null);
});
