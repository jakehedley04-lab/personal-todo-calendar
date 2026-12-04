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

test('a one-off event can be switched to every year, and back', () => {
  const TODAY2 = '2026-12-04';
  const c = store.createSpecific({ title: 'Christmas party', due_date: '2026-12-18', category: 'holiday' });
  const y = store.update(c.id, { repeat_yearly: true }, TODAY2);
  assert.equal(y.type, 'routine');
  assert.equal(y.category, 'holiday');
  const rule = store.getRule(c.id);
  assert.equal(rule.frequency, 'yearly');
  assert.equal(rule.year_month, 12);
  assert.equal(rule.year_day, 18);
  assert.ok(monthView(store, '2027-12').days.find((d) => d.date === '2027-12-18').items.length);

  // Back to one-off: lands on its next date
  const o = store.update(c.id, { repeat_yearly: false }, '2026-12-20');
  assert.equal(o.type, 'specific');
  assert.equal(o.due_date, '2027-12-18');
  assert.equal(store.getRule(c.id), null);
  // Or on a date you choose
  store.update(c.id, { repeat_yearly: true }, TODAY2);
  assert.equal(store.update(c.id, { repeat_yearly: false, due_date: '2026-12-19' }, TODAY2).due_date, '2026-12-19');
});

test('switching with a new date and other changes at once', () => {
  const t = store.createSpecific({ title: 'Plant bulbs', due_date: '2026-10-01' });
  store.setDone(t.id, true);
  const y = store.update(t.id, { repeat_yearly: true, due_date: '2026-10-05', title: 'Plant spring bulbs' }, '2026-12-04');
  assert.equal(y.title, 'Plant spring bulbs');
  assert.equal(y.done, false);
  assert.equal(store.getRule(t.id).year_day, 5);
});

test('a failed update after switching rolls the switch back', () => {
  const c = store.createSpecific({ title: 'Gig', due_date: '2026-12-18', category: 'concert' });
  assert.throws(() => store.update(c.id, { repeat_yearly: true, title: '' }, '2026-12-04'));
  assert.equal(store.get(c.id).type, 'specific');
  assert.equal(store.getRule(c.id), null);
});

test('non-yearly routines cannot be made one-off', () => {
  const id = store.createRoutine({ title: 'Bins', rule: { mode: 'fixed', frequency: 'daily' } }, '2026-12-04');
  assert.throws(() => store.update(id, { repeat_yearly: false }, '2026-12-04'), /Only yearly/);
});

test('emoji choices: single emojis only', () => {
  const { cleanEmojis } = require('../src/settings');
  assert.deepEqual(cleanEmojis({ birthday: '🥳', holiday: '🇪🇸', task: '👍🏽', event: '' }), { birthday: '🥳', holiday: '🇪🇸', task: '👍🏽' });
  assert.deepEqual(cleanEmojis({ nonsense: '🥳' }), {});
  assert.throws(() => cleanEmojis({ birthday: 'cake' }));
  assert.throws(() => cleanEmojis({ birthday: '<b>🎂</b>' }));
  assert.throws(() => cleanEmojis({ birthday: '🎂'.repeat(10) }));
});

test('Events tab: upcoming one-off events and the next date of yearly items, soonest first', () => {
  const { eventsView } = require('../src/views');
  const T = '2026-12-04';
  store.createSpecific({ title: 'Arctic Monkeys', due_date: '2027-03-10', category: 'concert' });
  store.createSpecific({ title: 'Past gig', due_date: '2026-11-01', category: 'concert' });
  store.createSpecific({ title: 'Plain task', due_date: '2026-12-10' }); // not an event
  store.createSpecific({ title: 'Spain trip', due_date: '2028-06-01', category: 'holiday' }); // far ahead: still shown
  store.createRoutine({ title: "Mum's birthday", category: 'birthday', rule: { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 18 } }, T);
  store.createRoutine({ title: 'Anniversary', category: 'anniversary', rule: { mode: 'fixed', frequency: 'yearly', year_month: 2, year_day: 14 } }, T);
  store.createRoutine({ title: 'Today thing', rule: { mode: 'fixed', frequency: 'yearly', year_month: 12, year_day: 4 } }, T);
  store.createRoutine({ title: 'Bins', rule: { mode: 'fixed', frequency: 'weekdays', weekdays: [1] } }, T); // not yearly
  const v = eventsView(store, T).items;
  assert.deepEqual(v.map((i) => `${i.date} ${i.title}`), [
    '2026-12-04 Today thing', '2026-12-18 Mum\'s birthday', '2027-02-14 Anniversary', '2027-03-10 Arctic Monkeys', '2028-06-01 Spain trip',
  ]);
  assert.deepEqual(v.slice(0, 3).map((i) => i.days_away), [0, 14, 72]);
  // after the birthday passes, it moves to next year
  assert.equal(eventsView(store, '2026-12-19').items.find((i) => i.title === "Mum's birthday").date, '2027-12-18');
});
