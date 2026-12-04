// Events: birthdays, anniversaries, holidays, concerts (one-off or yearly).
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createTaskStore } = require('../src/tasks');
const { createSettings } = require('../src/settings');
const { monthView, comingUpView, dayView } = require('../src/views');

let store;
beforeEach(() => {
  const db = openDb(':memory:');
  store = createTaskStore(db, { settings: createSettings(db) });
});
const TODAY = '2026-12-04';

test('one-off event (concert) on a date', () => {
  const c = store.createSpecific({ title: 'Arctic Monkeys', due_date: '2026-12-18', category: 'concert', remind_days_before: 7 });
  assert.equal(c.category, 'concert');
  const day = monthView(store, '2026-12').days.find((d) => d.date === '2026-12-18');
  assert.equal(day.items.length, 1);
  assert.ok(day.items[0].event);
  assert.equal(day.items[0].category, 'concert');
  // Shows in Coming Up once its 7-day reminder window starts
  assert.equal(comingUpView(store, '2026-12-10').items.length, 0);
  assert.equal(comingUpView(store, '2026-12-11').items[0].title, 'Arctic Monkeys');
});

test('events cannot be ticked off', () => {
  const c = store.createSpecific({ title: 'Concert', due_date: TODAY, category: 'concert' });
  assert.throws(() => store.setDone(c.id, true), /don't need ticking/);
  assert.equal(dayView(store, TODAY).items.length, 1);
});

test('yearly birthday keeps its category and repeats', () => {
  const id = store.createRoutine({
    title: "Mum's birthday", category: 'birthday',
    rule: { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 18 },
  }, TODAY);
  assert.equal(store.get(id).category, 'birthday');
  const d26 = monthView(store, '2026-12').days.find((d) => d.date === '2026-12-18').items[0];
  const d27 = monthView(store, '2027-12').days.find((d) => d.date === '2027-12-18').items[0];
  assert.equal(d26.category, 'birthday');
  assert.equal(d27.title, "Mum's birthday");
});

test('category only sticks to yearly routines', () => {
  const id = store.createRoutine({
    title: 'Bins', category: 'holiday', rule: { mode: 'fixed', frequency: 'weekdays', weekdays: [1] },
  }, TODAY);
  assert.equal(store.get(id).category, null);
  const y = store.createRoutine({
    title: 'Christmas', category: 'holiday', rule: { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 25 },
  }, TODAY);
  store.update(y, { rule: { mode: 'fixed', frequency: 'daily' } }, TODAY);
  assert.equal(store.get(y).category, null);
});

test('unknown categories are rejected; a task can become an event and back', () => {
  assert.throws(() => store.createSpecific({ title: 'x', due_date: TODAY, category: 'party' }), /Unknown/);
  const t = store.createSpecific({ title: 'Book flights', due_date: TODAY });
  store.setDone(t.id, true);
  assert.equal(store.update(t.id, { category: 'holiday' }, TODAY).done, false);
  assert.equal(store.update(t.id, { category: 'task' }, TODAY).category, null);
});
