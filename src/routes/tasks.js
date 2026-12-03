// API routes for tasks and views. All of these require login (checked in app.js).
const express = require('express');
const { todayISO, addDays } = require('../dates');
const { dayView, taskItem } = require('../views');

function tasksRouter({ store, now }) {
  const r = express.Router();
  const today = () => todayISO(now());

  // 'today' / 'tomorrow' are accepted as well as 'YYYY-MM-DD', so the phone
  // never has to work out the date itself.
  const resolveDate = (d) => (d === 'today' ? today() : d === 'tomorrow' ? addDays(today(), 1) : d);

  const idParam = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };

  r.get('/views/:name', (req, res) => {
    const t = today();
    const base = { today: t, tomorrow: addDays(t, 1) };
    switch (req.params.name) {
      case 'today': return res.json({ ...base, ...dayView(store, t) });
      case 'tomorrow': return res.json({ ...base, ...dayView(store, addDays(t, 1)) });
      default: return res.status(404).json({ error: 'Unknown view' });
    }
  });

  r.post('/tasks', (req, res) => {
    const b = req.body || {};
    const type = b.type || 'specific';
    if (type !== 'specific') return res.status(400).json({ error: `Adding ${type} items isn't available yet.` });
    const task = store.createSpecific({ ...b, due_date: resolveDate(b.due_date) });
    res.status(201).json({ task, item: taskItem(task) });
  });

  r.get('/tasks/:id', (req, res) => {
    const task = idParam(req) && store.get(idParam(req));
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ task });
  });

  r.patch('/tasks/:id', (req, res) => {
    const id = idParam(req);
    const b = { ...(req.body || {}) };
    if ('due_date' in b) b.due_date = resolveDate(b.due_date);
    const task = id && store.update(id, b);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ task });
  });

  r.post('/tasks/:id/done', (req, res) => {
    const id = idParam(req);
    const task = id && store.setDone(id, (req.body || {}).done !== false);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ task });
  });

  r.delete('/tasks/:id', (req, res) => {
    const id = idParam(req);
    if (!id || !store.remove(id)) return res.status(404).json({ error: 'Task not found' });
    res.json({ ok: true });
  });

  return r;
}

module.exports = { tasksRouter };
