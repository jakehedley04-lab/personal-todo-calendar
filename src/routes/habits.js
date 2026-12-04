// Habit tracker API. All of these require login (checked in app.js).
const express = require('express');
const { todayISO, isValidISO } = require('../dates');
const { HABIT_EMOJIS } = require('../habits');

function habitsRouter({ habits, now }) {
  const r = express.Router();
  const today = () => todayISO(now());
  const idParam = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };
  const out = (res, status = 200) => res.status(status).json({ today: today(), emojis: HABIT_EMOJIS, habits: habits.list(today()) });

  r.get('/', (req, res) => out(res));
  r.post('/', (req, res) => { habits.create(req.body || {}, today()); out(res, 201); });
  r.patch('/:id', (req, res) => {
    if (!idParam(req) || !habits.update(idParam(req), req.body || {})) return res.status(404).json({ error: 'Habit not found' });
    out(res);
  });
  r.delete('/:id', (req, res) => {
    if (!idParam(req) || !habits.remove(idParam(req))) return res.status(404).json({ error: 'Habit not found' });
    out(res);
  });
  // Body: { date?, done }
  r.post('/:id/done', (req, res) => {
    const b = req.body || {};
    const date = isValidISO(b.date) ? b.date : today();
    if (!idParam(req) || !habits.setDone(idParam(req), date, b.done !== false, today())) return res.status(404).json({ error: 'Habit not found' });
    out(res);
  });
  return r;
}

module.exports = { habitsRouter };
