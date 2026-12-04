// Quick notes tests.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createNotesStore } = require('../src/notes');

let notes;
let t = Date.parse('2026-12-04T10:00:00Z');
beforeEach(() => { notes = createNotesStore(openDb(':memory:'), { now: () => (t += 1000) }); });

test('create, edit and delete notes filed by date', () => {
  const a = notes.create({ body: 'App idea: meal planner', date: '2026-12-04' });
  notes.create({ body: 'Buy chalk for the gym', date: '2026-12-02' });
  notes.create({ body: 'Second idea today', date: '2026-12-04' });
  assert.deepEqual(notes.list().map((n) => n.body), ['Second idea today', 'App idea: meal planner', 'Buy chalk for the gym']);
  assert.deepEqual(notes.on('2026-12-04').map((n) => n.body), ['App idea: meal planner', 'Second idea today']);
  const e = notes.update(a.id, { body: 'App idea: meal planner with macros' });
  assert.equal(e.body, 'App idea: meal planner with macros');
  assert.notEqual(e.updated_at, e.created_at);
  assert.equal(notes.remove(a.id), true);
  assert.equal(notes.get(a.id), null);
});

test('validation and search', () => {
  assert.throws(() => notes.create({ body: '   ', date: '2026-12-04' }), /empty/);
  assert.throws(() => notes.create({ body: 'x', date: 'today' }), /date/);
  assert.throws(() => notes.create({ body: 'x'.repeat(10001), date: '2026-12-04' }), /10,000/);
  notes.create({ body: 'Gym: try 100% effort', date: '2026-12-04' });
  notes.create({ body: 'Other', date: '2026-12-04' });
  assert.deepEqual(notes.list({ q: '100%' }).map((n) => n.body), ['Gym: try 100% effort']);
  assert.deepEqual(notes.list({ q: 'gym' }).map((n) => n.body), ['Gym: try 100% effort']);
});

test('month summary', () => {
  notes.create({ body: 'a', date: '2026-12-04' });
  notes.create({ body: 'b', date: '2026-12-04' });
  notes.create({ body: 'c', date: '2026-11-30' });
  assert.deepEqual(notes.month('2026-12-01', '2026-12-31'), { '2026-12-04': { notes: 2 } });
});
