// Quick notes, each filed under the date it was written (or the day you add it to).
const { ValidationError } = require('./errors');
const { isValidISO } = require('./dates');

function cleanBody(body) {
  if (typeof body !== 'string' || !body.trim()) throw new ValidationError('The note is empty.');
  if (body.length > 10000) throw new ValidationError('Notes can be up to 10,000 characters.');
  return body.replace(/\s+$/, '');
}

function createNotesStore(db, { now = () => Date.now() } = {}) {
  const stamp = () => new Date(now()).toISOString();
  const toNote = (r) => (!r ? null : { id: r.id, body: r.body, date: r.date, created_at: r.created_at, updated_at: r.updated_at });

  function get(id) { return toNote(db.prepare('SELECT * FROM notes WHERE id = ?').get(id)); }

  function create({ body, date }) {
    if (!isValidISO(date)) throw new ValidationError('Please choose a valid date.');
    const t = stamp();
    const r = db.prepare('INSERT INTO notes (body, date, created_at, updated_at) VALUES (?, ?, ?, ?)').run(cleanBody(body), date, t, t);
    return get(Number(r.lastInsertRowid));
  }

  function update(id, { body }) {
    if (!get(id)) return null;
    db.prepare('UPDATE notes SET body = ?, updated_at = ? WHERE id = ?').run(cleanBody(body), stamp(), id);
    return get(id);
  }

  function remove(id) { return db.prepare('DELETE FROM notes WHERE id = ?').run(id).changes > 0; }

  /** All notes, newest day first (newest note first within a day). Optional ?q= search. */
  function list({ q } = {}) {
    const rows = q
      ? db.prepare(`SELECT * FROM notes WHERE body LIKE ? ESCAPE '\\' ORDER BY date DESC, created_at DESC, id DESC`)
        .all(`%${String(q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
      : db.prepare('SELECT * FROM notes ORDER BY date DESC, created_at DESC, id DESC').all();
    return rows.map(toNote);
  }

  function on(date) {
    return db.prepare('SELECT * FROM notes WHERE date = ? ORDER BY created_at, id').all(date).map(toNote);
  }

  /** Calendar month: { date: count } */
  function month(first, last) {
    const out = {};
    for (const r of db.prepare('SELECT date, COUNT(*) AS n FROM notes WHERE date >= ? AND date <= ? GROUP BY date').all(first, last)) {
      out[r.date] = { notes: r.n };
    }
    return out;
  }

  return { get, create, update, remove, list, on, month };
}

module.exports = { createNotesStore };
