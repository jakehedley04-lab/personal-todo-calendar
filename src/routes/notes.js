// Notes API. All of these require login (checked in app.js).
const express = require('express');
const { todayISO, isValidISO, daysInMonth } = require('../dates');

function notesRouter({ notes, now }) {
  const r = express.Router();
  const today = () => todayISO(now());
  const idParam = (req) => {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  };

  // ?date=YYYY-MM-DD for one day, ?q= to search, otherwise all notes (newest first)
  r.get('/', (req, res) => {
    if (isValidISO(req.query.date)) return res.json({ today: today(), notes: notes.on(req.query.date) });
    res.json({ today: today(), notes: notes.list({ q: typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : undefined }) });
  });

  // Body: { body, date? } (date defaults to today)
  r.post('/', (req, res) => {
    const b = req.body || {};
    res.status(201).json({ note: notes.create({ body: b.body, date: isValidISO(b.date) ? b.date : today() }) });
  });

  r.patch('/:id', (req, res) => {
    const n = idParam(req) && notes.update(idParam(req), req.body || {});
    if (!n) return res.status(404).json({ error: 'Note not found' });
    res.json({ note: n });
  });

  r.delete('/:id', (req, res) => {
    if (!idParam(req) || !notes.remove(idParam(req))) return res.status(404).json({ error: 'Note not found' });
    res.json({ ok: true });
  });

  r.get('/month', (req, res) => {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month || '') ? req.query.month : today().slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    res.json({ month: m, days: notes.month(`${m}-01`, `${m}-${String(daysInMonth(y, mo)).padStart(2, '0')}`) });
  });

  return r;
}

module.exports = { notesRouter };
