// Gym tracker API. All of these require login (checked in app.js).
const express = require('express');
const { todayISO, isValidISO, daysInMonth } = require('../dates');

function gymRouter({ gym, now }) {
  const r = express.Router();
  const today = () => todayISO(now());
  const idParam = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };
  const dateOr = (d) => (isValidISO(d) ? d : today());

  // Everything for the Gym page. ?date=YYYY-MM-DD (default today)
  r.get('/', (req, res) => {
    const date = dateOr(req.query.date);
    res.json({ today: today(), date, exercises: gym.day(date), workouts: gym.workouts(), weights: gym.weights(), goals: gym.goals(), summary: gym.summary(date) });
  });

  r.post('/exercises', (req, res) => res.status(201).json({ exercise: gym.createExercise(req.body || {}) }));

  r.patch('/exercises/:id', (req, res) => {
    const ex = idParam(req) && gym.updateExercise(idParam(req), req.body || {});
    if (!ex) return res.status(404).json({ error: 'Exercise not found' });
    res.json({ exercise: ex });
  });

  r.delete('/exercises/:id', (req, res) => {
    if (!idParam(req) || !gym.removeExercise(idParam(req))) return res.status(404).json({ error: 'Exercise not found' });
    res.json({ ok: true });
  });

  // Log sets. Body: { date?, sets: [{ weight_kg, reps, duration_sec, distance_km, speed, incline, calories, side }] }
  r.post('/exercises/:id/sets', (req, res) => {
    const b = req.body || {};
    res.status(201).json(gym.addSets(idParam(req), dateOr(b.date), b.sets));
  });

  r.patch('/sets/:id', (req, res) => {
    const s = idParam(req) && gym.updateSet(idParam(req), req.body || {});
    if (!s) return res.status(404).json({ error: 'Set not found' });
    res.json({ set: s });
  });

  r.delete('/sets/:id', (req, res) => {
    if (!idParam(req) || !gym.deleteSet(idParam(req))) return res.status(404).json({ error: 'Set not found' });
    res.json({ ok: true });
  });

  // Body weight for a date. Body: { weight_kg }
  r.put('/weights/:date', (req, res) => {
    if (!isValidISO(req.params.date)) return res.status(400).json({ error: 'Please choose a valid date.' });
    res.json({ weight: gym.setWeight(req.params.date, (req.body || {}).weight_kg), weights: gym.weights() });
  });

  r.delete('/weights/:date', (req, res) => {
    if (!gym.deleteWeight(req.params.date)) return res.status(404).json({ error: 'No weight logged that day' });
    res.json({ ok: true, weights: gym.weights() });
  });

  // Workouts: { name, emoji, exercise_ids: [ids in order] }
  r.post('/workouts', (req, res) => res.status(201).json({ workout: gym.createWorkout(req.body || {}) }));
  r.patch('/workouts/:id', (req, res) => {
    const w = idParam(req) && gym.updateWorkout(idParam(req), req.body || {});
    if (!w) return res.status(404).json({ error: 'Workout not found' });
    res.json({ workout: w });
  });
  r.delete('/workouts/:id', (req, res) => {
    if (!idParam(req) || !gym.removeWorkout(idParam(req))) return res.status(404).json({ error: 'Workout not found' });
    res.json({ ok: true });
  });

  r.post('/goals', (req, res) => res.status(201).json({ goal: gym.createGoal(req.body || {}) }));

  r.patch('/goals/:id', (req, res) => {
    const g = idParam(req) && gym.updateGoal(idParam(req), req.body || {});
    if (!g) return res.status(404).json({ error: 'Goal not found' });
    res.json({ goal: g });
  });

  r.delete('/goals/:id', (req, res) => {
    if (!idParam(req) || !gym.removeGoal(idParam(req))) return res.status(404).json({ error: 'Goal not found' });
    res.json({ ok: true });
  });

  // Calendar: per-day workout summary for a month. ?month=YYYY-MM
  r.get('/month', (req, res) => {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : today().slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    res.json({ month: m, days: gym.month(`${m}-01`, `${m}-${String(daysInMonth(y, mo)).padStart(2, '0')}`) });
  });

  return r;
}

module.exports = { gymRouter };
