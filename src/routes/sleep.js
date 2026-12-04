// Sleep tracker API. All of these require login (checked in app.js).
const express = require('express');
const { todayISO, isValidISO, daysInMonth } = require('../dates');

function sleepRouter({ sleep, now }) {
  const r = express.Router();
  const today = () => todayISO(now());

  // ?date= (the morning you woke up; default today)
  r.get('/', (req, res) => {
    const date = isValidISO(req.query.date) ? req.query.date : today();
    res.json({ today: today(), date, entry: sleep.get(date), recent: sleep.recent(date), stats: sleep.stats(date), dreams: sleep.dreams() });
  });

  r.put('/:date', (req, res) => res.json({ entry: sleep.save(req.params.date, req.body || {}) }));

  r.delete('/:date', (req, res) => {
    if (!sleep.remove(req.params.date)) return res.status(404).json({ error: 'Nothing logged that day' });
    res.json({ ok: true });
  });

  r.get('/month', (req, res) => {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : today().slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    res.json({ month: m, days: sleep.month(`${m}-01`, `${m}-${String(daysInMonth(y, mo)).padStart(2, '0')}`) });
  });

  return r;
}

module.exports = { sleepRouter };
