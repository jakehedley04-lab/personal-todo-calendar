// Reading and writing tasks in the database.
const { isValidISO } = require('./dates');

const REMIND_OPTIONS = [1, 3, 7, 14];
const MAX_TITLE = 200;
const MAX_NOTES = 2000;

class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; this.expose = true; }
}

function cleanTitle(title) {
  if (typeof title !== 'string' || !title.trim()) throw new ValidationError('Please enter a task name.');
  const t = title.trim().replace(/\s+/g, ' ');
  if (t.length > MAX_TITLE) throw new ValidationError(`Task name must be ${MAX_TITLE} characters or fewer.`);
  return t;
}

function cleanDate(d, what = 'date') {
  if (!isValidISO(d)) throw new ValidationError(`Please choose a valid ${what}.`);
  return d;
}

function cleanRemind(r) {
  if (r === null || r === undefined || r === '' || r === 0 || r === '0') return null;
  const n = Number(r);
  if (!REMIND_OPTIONS.includes(n)) throw new ValidationError('Remind early must be 1, 3, 7 or 14 days.');
  return n;
}

function cleanNotes(n) {
  if (n === undefined || n === null) return '';
  if (typeof n !== 'string') throw new ValidationError('Notes must be text.');
  if (n.length > MAX_NOTES) throw new ValidationError(`Notes must be ${MAX_NOTES} characters or fewer.`);
  return n.trim();
}

function rowToTask(r) {
  if (!r) return null;
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    due_date: r.due_date,
    deadline: r.deadline,
    remind_days_before: r.remind_days_before,
    notes: r.notes,
    parent_goal_id: r.parent_goal_id,
    created_at: r.created_at,
    completed_at: r.completed_at,
    done: !!r.completed_at,
  };
}

function createTaskStore(db, { now = () => Date.now() } = {}) {
  const nowStamp = () => new Date(now()).toISOString();

  function get(id) {
    return rowToTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
  }

  function createSpecific({ title, due_date, remind_days_before, notes }) {
    const r = db.prepare(
      `INSERT INTO tasks (type, title, due_date, remind_days_before, notes, created_at)
       VALUES ('specific', ?, ?, ?, ?, ?)`
    ).run(cleanTitle(title), cleanDate(due_date, 'due date'), cleanRemind(remind_days_before), cleanNotes(notes), nowStamp());
    return get(Number(r.lastInsertRowid));
  }

  /** Update only the fields given. */
  function update(id, fields) {
    const task = get(id);
    if (!task) return null;
    const sets = [];
    const vals = [];
    if ('title' in fields) { sets.push('title = ?'); vals.push(cleanTitle(fields.title)); }
    if ('notes' in fields) { sets.push('notes = ?'); vals.push(cleanNotes(fields.notes)); }
    if ('remind_days_before' in fields) { sets.push('remind_days_before = ?'); vals.push(cleanRemind(fields.remind_days_before)); }
    if ('due_date' in fields) {
      if (task.type !== 'specific' && task.type !== 'step') throw new ValidationError('This item has no due date.');
      sets.push('due_date = ?'); vals.push(cleanDate(fields.due_date, 'due date'));
    }
    if (sets.length) db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    return get(id);
  }

  function setDone(id, done) {
    const task = get(id);
    if (!task) return null;
    if (task.type === 'routine') throw new ValidationError('Routines are completed per date.');
    db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run(done ? nowStamp() : null, id);
    return get(id);
  }

  function remove(id) {
    return db.prepare('DELETE FROM tasks WHERE id = ?').run(id).changes > 0;
  }

  /** Specific tasks due on one date, oldest first. */
  function specificsDueOn(date) {
    return db.prepare(
      `SELECT * FROM tasks WHERE type = 'specific' AND due_date = ? ORDER BY created_at, id`
    ).all(date).map(rowToTask);
  }

  return { get, createSpecific, update, setDone, remove, specificsDueOn };
}

module.exports = { createTaskStore, ValidationError, REMIND_OPTIONS };
