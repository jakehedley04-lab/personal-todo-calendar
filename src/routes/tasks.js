// API routes for tasks, routines and views. All of these require login (checked in app.js).
const express = require('express');
const { todayISO, addDays } = require('../dates');
const { dayView, taskItem, routineList, comingUpView, weekView, monthView, goalsView } = require('../views');
const { describeRule, nextYearlyOccurrence } = require('../recurrence');
const { cleanEmojis } = require('../settings');

function tasksRouter({ store, settings, now }) {
  const r = express.Router();
  const today = () => todayISO(now());

  // 'today' / 'tomorrow' are accepted as well as 'YYYY-MM-DD', so the phone
  // never has to work out the date itself.
  const resolveDate = (d) => (d === 'today' ? today() : d === 'tomorrow' ? addDays(today(), 1) : d);

  const idParam = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };

  const withRule = (task) => {
    if (task && task.type === 'goal') return { task, steps: store.stepsOf(task.id) };
    if (task && task.type === 'step') return { task, goal: store.get(task.parent_goal_id) };
    if (!task || task.type !== 'routine') return { task };
    const rule = store.getRule(task.id);
    const next_date = rule.frequency === 'yearly' ? nextYearlyOccurrence(rule, today()) : null;
    return { task, rule, rule_text: describeRule(rule), next_date };
  };

  const settingsOut = () => {
    const all = settings.all();
    let emojis = {};
    try { emojis = JSON.parse(all.category_emojis); } catch { /* ignore */ }
    return { ...all, category_emojis: emojis };
  };
  r.get('/settings', (req, res) => res.json({ settings: settingsOut() }));

  // Change settings. Body: { category_emojis: { birthday: '🥳', ... } }
  r.patch('/settings', (req, res) => {
    const b = req.body || {};
    if ('category_emojis' in b) settings.set('category_emojis', JSON.stringify(cleanEmojis(b.category_emojis)));
    res.json({ settings: settingsOut() });
  });

  r.get('/views/:name', (req, res) => {
    const t = today();
    const base = { today: t, tomorrow: addDays(t, 1) };
    switch (req.params.name) {
      case 'today': return res.json({ ...base, ...dayView(store, t) });
      case 'tomorrow': return res.json({ ...base, ...dayView(store, addDays(t, 1)) });
      case 'coming': return res.json({ ...base, ...comingUpView(store, t) });
      case 'week': return res.json({ ...base, ...weekView(store, t) });
      case 'goals': return res.json({ ...base, ...goalsView(store, t) });
      case 'month': {
        // ?month=YYYY-MM to look at another month; defaults to the current one.
        const m = typeof req.query.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month)
          ? req.query.month : t.slice(0, 7);
        return res.json({ ...base, ...monthView(store, m) });
      }
      default: return res.status(404).json({ error: 'Unknown view' });
    }
  });

  r.get('/routines', (req, res) => res.json({ today: today(), routines: routineList(store) }));

  r.post('/tasks', (req, res) => {
    const b = req.body || {};
    const type = b.type || 'specific';
    if (type === 'specific') {
      const task = store.createSpecific({ ...b, due_date: resolveDate(b.due_date) });
      return res.status(201).json({ task, item: taskItem(task) });
    }
    if (type === 'goal') {
      const id = store.createGoal({ ...b, deadline: resolveDate(b.deadline) });
      return res.status(201).json({ task: store.get(id), steps: store.stepsOf(id) });
    }
    if (type === 'routine') {
      const rule = b.rule && typeof b.rule === 'object'
        ? { ...b.rule, start_date: resolveDate(b.rule.start_date), end_date: resolveDate(b.rule.end_date) }
        : b.rule;
      const id = store.createRoutine({ ...b, rule }, today());
      return res.status(201).json(withRule(store.get(id)));
    }
    res.status(400).json({ error: `Adding ${type} items isn't available yet.` });
  });

  // Add a step to a goal. Body: { title, due_date? }
  r.post('/goals/:id/steps', (req, res) => {
    const id = idParam(req);
    const b = req.body || {};
    const step = store.createStep(id, { ...b, due_date: resolveDate(b.due_date) });
    res.status(201).json({ task: step });
  });

  r.get('/tasks/:id', (req, res) => {
    const task = idParam(req) && store.get(idParam(req));
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(withRule(task));
  });

  r.patch('/tasks/:id', (req, res) => {
    const id = idParam(req);
    const b = { ...(req.body || {}) };
    if ('due_date' in b) b.due_date = resolveDate(b.due_date);
    const task = id && store.update(id, b, today());
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(withRule(task));
  });

  // Body: { done: true|false, date: 'YYYY-MM-DD' (routines; defaults to today) }
  r.post('/tasks/:id/done', (req, res) => {
    const id = idParam(req);
    const b = req.body || {};
    const task = id && store.setDone(id, b.done !== false, resolveDate(b.date || 'today'));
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
