// Diet tracker API. All of these require login (checked in app.js).
const express = require('express');
const { todayISO, isValidISO, daysInMonth } = require('../dates');

function dietRouter({ diet, now }) {
  const r = express.Router();
  const today = () => todayISO(now());
  const dateOr = (d) => (isValidISO(d) ? d : today());
  const idParam = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };

  // Everything for the Diet page. ?date=YYYY-MM-DD (default today)
  r.get('/', (req, res) => res.json({ today: today(), ...diet.day(dateOr(req.query.date), today()) }));

  // Body: { name, everyday, date, calories, protein, carbs, fat, sat_fat, fibre }
  r.post('/foods', (req, res) => {
    const b = req.body || {};
    res.status(201).json({ food: diet.createFood({ ...b, date: dateOr(b.date) }) });
  });

  r.patch('/foods/:id', (req, res) => {
    const f = idParam(req) && diet.updateFood(idParam(req), req.body || {});
    if (!f) return res.status(404).json({ error: 'Food not found' });
    res.json({ food: f });
  });

  // ?date= : an every-day food is removed from this day onwards (earlier days keep it)
  r.delete('/foods/:id', (req, res) => {
    if (!idParam(req) || !diet.removeFood(idParam(req), dateOr(req.query.date))) return res.status(404).json({ error: 'Food not found' });
    res.json({ ok: true });
  });

  // Body: { date, eaten: true|false }
  r.post('/foods/:id/eaten', (req, res) => {
    const b = req.body || {};
    res.json({ food: diet.setEaten(idParam(req), dateOr(b.date), b.eaten !== false) });
  });

  // Body: { glasses }
  r.put('/water/:date', (req, res) => {
    if (!isValidISO(req.params.date)) return res.status(400).json({ error: 'Please choose a valid date.' });
    res.json({ glasses: diet.setWater(req.params.date, (req.body || {}).glasses), streaks: diet.streaks(today()) });
  });

  r.get('/month', (req, res) => {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : today().slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    res.json({ month: m, days: diet.month(`${m}-01`, `${m}-${String(daysInMonth(y, mo)).padStart(2, '0')}`) });
  });

  return r;
}

module.exports = { dietRouter };
