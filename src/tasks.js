// Reading and writing tasks (and routine rules / completions) in the database.
const { isValidISO, startOfWeek, addDays } = require('./dates');
const { ValidationError } = require('./errors');
const { normalizeRule, occursOn, isActive, nextYearlyOccurrence } = require('./recurrence');

const REMIND_OPTIONS = [1, 3, 7, 14];
const CATEGORIES = ['birthday', 'anniversary', 'holiday', 'concert', 'event'];

function cleanCategory(c) {
  if (c === undefined || c === null || c === '' || c === 'task') return null;
  if (!CATEGORIES.includes(c)) throw new ValidationError('Unknown kind of event.');
  return c;
}
const MAX_TITLE = 200;
const MAX_NOTES = 2000;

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
    category: r.category || null,
    parent_goal_id: r.parent_goal_id,
    created_at: r.created_at,
    completed_at: r.completed_at,
    done: !!r.completed_at,
  };
}

function rowToRule(r) {
  if (!r) return null;
  return {
    mode: r.mode,
    frequency: r.frequency,
    weekdays: JSON.parse(r.weekdays),
    interval_weeks: r.interval_weeks,
    month_dates: JSON.parse(r.month_dates),
    year_month: r.year_month,
    year_day: r.year_day,
    times_per_week: r.times_per_week,
    start_date: r.start_date,
    end_date: r.end_date,
  };
}

function createTaskStore(db, { now = () => Date.now(), settings } = {}) {
  const nowStamp = () => new Date(now()).toISOString();
  const yearlyRemindDefault = () => (settings ? settings.get('yearly_remind_default') : 7);

  // Savepoints, so a transaction can safely run inside another one.
  let spCount = 0;
  function transaction(fn) {
    const sp = `sp${++spCount}`;
    db.exec(`SAVEPOINT ${sp}`);
    try {
      const out = fn();
      db.exec(`RELEASE ${sp}`);
      return out;
    } catch (err) {
      db.exec(`ROLLBACK TO ${sp}`);
      db.exec(`RELEASE ${sp}`);
      throw err;
    }
  }

  function get(id) {
    return rowToTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
  }

  function getRule(taskId) {
    return rowToRule(db.prepare('SELECT * FROM routine_rules WHERE task_id = ?').get(taskId));
  }

  function saveRule(taskId, rule) {
    db.prepare(
      `INSERT OR REPLACE INTO routine_rules
        (task_id, mode, frequency, weekdays, interval_weeks, month_dates, year_month, year_day, times_per_week, start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(taskId, rule.mode, rule.frequency, JSON.stringify(rule.weekdays), rule.interval_weeks,
      JSON.stringify(rule.month_dates), rule.year_month, rule.year_day, rule.times_per_week,
      rule.start_date, rule.end_date);
  }

  const isYearly = (rule) => rule.mode === 'fixed' && rule.frequency === 'yearly';

  // Early reminders only apply to yearly routines.
  const routineRemind = (rule, value) => {
    if (rule.mode !== 'fixed' || rule.frequency !== 'yearly') return null;
    return value === undefined ? cleanRemind(yearlyRemindDefault()) : cleanRemind(value);
  };

  // ---------- specific tasks ----------

  /** A one-off task, or a one-off event (concert etc.) when a category is given. */
  function createSpecific({ title, due_date, remind_days_before, notes, category }) {
    const r = db.prepare(
      `INSERT INTO tasks (type, title, due_date, remind_days_before, notes, category, created_at)
       VALUES ('specific', ?, ?, ?, ?, ?, ?)`
    ).run(cleanTitle(title), cleanDate(due_date, 'due date'), cleanRemind(remind_days_before), cleanNotes(notes),
      cleanCategory(category), nowStamp());
    return get(Number(r.lastInsertRowid));
  }

  // ---------- routines ----------

  function createRoutine({ title, rule, remind_days_before, notes, category }, today) {
    const clean = normalizeRule(rule, today);
    const t = cleanTitle(title);
    const n = cleanNotes(notes);
    const remind = routineRemind(clean, remind_days_before);
    const cat = isYearly(clean) ? cleanCategory(category) : null; // only yearly dates have a category
    return transaction(() => {
      const r = db.prepare(
        `INSERT INTO tasks (type, title, remind_days_before, notes, category, created_at) VALUES ('routine', ?, ?, ?, ?, ?)`
      ).run(t, remind, n, cat, nowStamp());
      const id = Number(r.lastInsertRowid);
      saveRule(id, clean);
      return id;
    });
  }

  /** Every routine with its rule. */
  function allRoutines() {
    return db.prepare(
      `SELECT t.*, r.mode, r.frequency, r.weekdays, r.interval_weeks, r.month_dates, r.year_month,
              r.year_day, r.times_per_week, r.start_date, r.end_date
       FROM tasks t JOIN routine_rules r ON r.task_id = t.id
       WHERE t.type = 'routine' ORDER BY t.created_at, t.id`
    ).all().map((row) => ({ task: rowToTask(row), rule: rowToRule(row) }));
  }

  /** Set of "taskId|date" strings for routine completions between two dates (inclusive). */
  function completionsBetween(from, to) {
    const rows = db.prepare('SELECT task_id, date FROM routine_completions WHERE date >= ? AND date <= ?').all(from, to);
    return new Set(rows.map((r) => `${r.task_id}|${r.date}`));
  }

  /** How many times a flexible routine was done in the Mon-Sun week containing `date`. */
  function weekCount(taskId, date) {
    const mon = startOfWeek(date);
    return db.prepare(
      'SELECT COUNT(*) AS n FROM routine_completions WHERE task_id = ? AND date >= ? AND date <= ?'
    ).get(taskId, mon, addDays(mon, 6)).n;
  }

  function setRoutineDone(task, date, done) {
    if (!isValidISO(date)) throw new ValidationError('Please choose a valid date.');
    const rule = getRule(task.id);
    const exists = !!db.prepare('SELECT 1 FROM routine_completions WHERE task_id = ? AND date = ?').get(task.id, date);
    if (!done) {
      db.prepare('DELETE FROM routine_completions WHERE task_id = ? AND date = ?').run(task.id, date);
      return;
    }
    if (exists) return; // at most one completion per day
    if (rule.mode === 'fixed') {
      if (!occursOn(rule, date)) throw new ValidationError('This routine isn\'t scheduled on that day.');
    } else {
      if (!isActive(rule, date)) throw new ValidationError('This routine isn\'t active on that day.');
      if (weekCount(task.id, date) >= rule.times_per_week) {
        throw new ValidationError(`Already done ${rule.times_per_week}× this week.`);
      }
    }
    db.prepare('INSERT INTO routine_completions (task_id, date, completed_at) VALUES (?, ?, ?)')
      .run(task.id, date, nowStamp());
  }

  // ---------- shared ----------

  // ---------- switching between one-off and every year ----------

  /** A one-off task/event becomes a yearly routine on the same day and month. */
  function makeYearly(task, date, today) {
    const d = cleanDate(date, 'date');
    const [, m, day] = d.split('-').map(Number);
    const rule = normalizeRule({ mode: 'fixed', frequency: 'yearly', year_month: m, year_day: day, start_date: d }, today);
    db.prepare(`UPDATE tasks SET type = 'routine', due_date = NULL, completed_at = NULL WHERE id = ?`).run(task.id);
    saveRule(task.id, rule);
  }

  /** A yearly routine becomes a one-off on `date` (default: its next date from today). */
  function makeOneOff(task, date, today) {
    const rule = getRule(task.id);
    if (!rule || rule.frequency !== 'yearly') throw new ValidationError('Only yearly items can be made one-off.');
    const d = date || nextYearlyOccurrence(rule, today) || rule.start_date;
    cleanDate(d, 'date');
    db.prepare('DELETE FROM routine_rules WHERE task_id = ?').run(task.id);
    db.prepare('DELETE FROM routine_completions WHERE task_id = ?').run(task.id);
    db.prepare(`UPDATE tasks SET type = 'specific', due_date = ?, completed_at = NULL WHERE id = ?`).run(d, task.id);
  }

  /** Update only the fields given. `repeat_yearly: true|false` switches between one-off and yearly. */
  function update(id, fields, today) {
    return transaction(() => {
      const task = get(id);
      if (!task) return null;
      const f = { ...fields };
      if ('repeat_yearly' in f) {
        const want = !!f.repeat_yearly;
        delete f.repeat_yearly;
        if (want && task.type === 'specific') {
          makeYearly(task, f.due_date || task.due_date, today);
          delete f.due_date;
          delete f.rule;
        } else if (!want && task.type === 'routine') {
          makeOneOff(task, f.due_date, today);
          delete f.due_date;
          delete f.rule;
        }
      }
      return updateFields(id, f, today);
    });
  }

  function updateFields(id, fields, today) {
    const task = get(id);
    if (!task) return null;
    const sets = [];
    const vals = [];
    let newRule = null;
    if ('title' in fields) { sets.push('title = ?'); vals.push(cleanTitle(fields.title)); }
    if ('notes' in fields) { sets.push('notes = ?'); vals.push(cleanNotes(fields.notes)); }
    if (task.type === 'routine') {
      if ('rule' in fields) newRule = normalizeRule(fields.rule, today);
      const rule = newRule || getRule(id);
      if ('remind_days_before' in fields || newRule) {
        sets.push('remind_days_before = ?');
        vals.push(routineRemind(rule, 'remind_days_before' in fields ? fields.remind_days_before : task.remind_days_before));
      }
      if ('category' in fields || newRule) {
        sets.push('category = ?');
        vals.push(isYearly(rule) ? cleanCategory('category' in fields ? fields.category : task.category) : null);
      }
    } else {
      if ('remind_days_before' in fields) {
        sets.push('remind_days_before = ?'); vals.push(cleanRemind(fields.remind_days_before));
      }
      if ('category' in fields && task.type === 'specific') {
        const cat = cleanCategory(fields.category);
        sets.push('category = ?'); vals.push(cat);
        if (cat) { sets.push('completed_at = ?'); vals.push(null); } // events aren't ticked
      }
    }
    if ('due_date' in fields) {
      if (task.type !== 'specific' && task.type !== 'step') throw new ValidationError('This item has no due date.');
      // Goal steps don't need a date; one-off tasks do.
      const d = task.type === 'step' && !fields.due_date ? null : cleanDate(fields.due_date, 'due date');
      sets.push('due_date = ?'); vals.push(d);
    }
    if ('deadline' in fields) {
      if (task.type !== 'goal') throw new ValidationError('Only goals have a deadline.');
      sets.push('deadline = ?'); vals.push(fields.deadline ? cleanDate(fields.deadline, 'deadline') : null);
    }
    transaction(() => {
      if (sets.length) db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      if (newRule) saveRule(id, newRule);
    });
    return get(id);
  }

  /** Tick or untick. Routines need the date of the occurrence. */
  function setDone(id, done, date) {
    const task = get(id);
    if (!task) return null;
    if (task.type === 'routine') {
      setRoutineDone(task, date, done);
    } else if (task.type === 'specific' && task.category) {
      throw new ValidationError('Events don\'t need ticking off.');
    } else {
      db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run(done ? nowStamp() : null, id);
    }
    return get(id);
  }

  // ---------- goals and their steps ----------

  /** A goal, optionally with steps: [{ title, due_date }]. */
  function createGoal({ title, deadline, notes, remind_days_before, steps }) {
    const t = cleanTitle(title);
    const d = deadline ? cleanDate(deadline, 'deadline') : null;
    const n = cleanNotes(notes);
    const remind = d ? cleanRemind(remind_days_before) : null;
    if (steps !== undefined && !Array.isArray(steps)) throw new ValidationError('Steps must be a list.');
    if (steps && steps.length > 100) throw new ValidationError('That\'s a lot of steps! 100 at most.');
    return transaction(() => {
      const r = db.prepare(
        `INSERT INTO tasks (type, title, deadline, remind_days_before, notes, created_at) VALUES ('goal', ?, ?, ?, ?, ?)`
      ).run(t, d, remind, n, nowStamp());
      const id = Number(r.lastInsertRowid);
      for (const s of steps || []) {
        if (s && typeof s.title === 'string' && s.title.trim()) createStep(id, s);
      }
      return id;
    });
  }

  /** Add a step to a goal. The date is optional. */
  function createStep(goalId, { title, due_date, notes }) {
    const goal = get(goalId);
    if (!goal || goal.type !== 'goal') throw new ValidationError('Goal not found.');
    const r = db.prepare(
      `INSERT INTO tasks (type, title, parent_goal_id, due_date, notes, created_at) VALUES ('step', ?, ?, ?, ?, ?)`
    ).run(cleanTitle(title), goalId, due_date ? cleanDate(due_date, 'step date') : null, cleanNotes(notes), nowStamp());
    return get(Number(r.lastInsertRowid));
  }

  function stepsOf(goalId) {
    return db.prepare(`SELECT * FROM tasks WHERE type = 'step' AND parent_goal_id = ? ORDER BY created_at, id`)
      .all(goalId).map(rowToTask);
  }

  /** Every goal with its steps (goals oldest first). */
  function allGoals() {
    const goals = db.prepare(`SELECT * FROM tasks WHERE type = 'goal' ORDER BY created_at, id`).all().map(rowToTask);
    const steps = db.prepare(`SELECT * FROM tasks WHERE type = 'step' ORDER BY created_at, id`).all().map(rowToTask);
    return goals.map((g) => ({ goal: g, steps: steps.filter((s) => s.parent_goal_id === g.id) }));
  }

  /** Dated steps between two dates, with their goal's name. Steps of finished goals are left out. */
  function stepsBetween(from, to) {
    return db.prepare(
      `SELECT s.*, g.title AS goal_title FROM tasks s JOIN tasks g ON g.id = s.parent_goal_id
       WHERE s.type = 'step' AND s.due_date >= ? AND s.due_date <= ? AND g.completed_at IS NULL
       ORDER BY s.due_date, s.created_at, s.id`
    ).all(from, to).map((r) => ({ ...rowToTask(r), goal_title: r.goal_title }));
  }

  /** Goals whose deadline falls between two dates, with step counts. */
  function goalDeadlinesBetween(from, to) {
    return db.prepare(
      `SELECT g.*,
         (SELECT COUNT(*) FROM tasks s WHERE s.parent_goal_id = g.id AND s.type = 'step') AS steps_total,
         (SELECT COUNT(*) FROM tasks s WHERE s.parent_goal_id = g.id AND s.type = 'step' AND s.completed_at IS NOT NULL) AS steps_done
       FROM tasks g WHERE g.type = 'goal' AND g.deadline >= ? AND g.deadline <= ? ORDER BY g.deadline, g.id`
    ).all(from, to).map((r) => ({ ...rowToTask(r), steps_total: r.steps_total, steps_done: r.steps_done }));
  }

  // ---------- unfinished tasks (Stage 6 prompts) ----------
  // Only one-off tasks and dated goal steps: not events, routines or goals themselves.
  const UNFINISHED_SQL = `
    SELECT t.*, g.title AS goal_title FROM tasks t LEFT JOIN tasks g ON g.id = t.parent_goal_id
    WHERE t.completed_at IS NULL AND t.due_date IS NOT NULL
      AND ((t.type = 'specific' AND t.category IS NULL) OR (t.type = 'step' AND g.completed_at IS NULL))`;

  /** Unfinished tasks/steps due on one date. */
  function unfinishedOn(date) {
    return db.prepare(`${UNFINISHED_SQL} AND t.due_date = ? ORDER BY t.created_at, t.id`)
      .all(date).map((r) => ({ ...rowToTask(r), goal_title: r.goal_title }));
  }

  /** Unfinished tasks/steps from before a date (oldest first). */
  function unfinishedBefore(date) {
    return db.prepare(`${UNFINISHED_SQL} AND t.due_date < ? ORDER BY t.due_date, t.created_at, t.id`)
      .all(date).map((r) => ({ ...rowToTask(r), goal_title: r.goal_title }));
  }

  /** Apply a prompt's choices in one go:
   *  { move: [ids], to: 'YYYY-MM-DD', dates: [{ id, date }], delete: [ids] } */
  function applyBatch({ move = [], to, dates = [], delete: del = [] }) {
    const movable = (id) => {
      const t = get(Number(id));
      if (!t || !((t.type === 'specific' && !t.category) || t.type === 'step')) {
        throw new ValidationError('One of those tasks can\'t be moved (it may have been deleted).');
      }
      return t;
    };
    if (![move, dates, del].every(Array.isArray)) throw new ValidationError('Bad request.');
    return transaction(() => {
      if (move.length) {
        cleanDate(to, 'date');
        for (const id of move) db.prepare('UPDATE tasks SET due_date = ? WHERE id = ?').run(to, movable(id).id);
      }
      for (const d of dates) {
        db.prepare('UPDATE tasks SET due_date = ? WHERE id = ?').run(cleanDate(d && d.date, 'date'), movable(d && d.id).id);
      }
      for (const id of del) db.prepare('DELETE FROM tasks WHERE id = ?').run(movable(id).id);
      return { moved: move.length, redated: dates.length, deleted: del.length };
    });
  }

  // ---------- prompt log ----------
  function promptShown(date, type) {
    return !!db.prepare('SELECT 1 FROM prompt_log WHERE date = ? AND prompt_type = ?').get(date, type);
  }
  function logPrompt(date, type) {
    if (type !== 'evening' && type !== 'morning') throw new ValidationError('Unknown prompt.');
    db.prepare('INSERT OR IGNORE INTO prompt_log (date, prompt_type, shown_at) VALUES (?, ?, ?)').run(date, type, nowStamp());
  }

  // ---------- banners on Today (closed with ✕, or by tapping their button) ----------
  const BANNERS = ['sleep', 'carry', 'overdue'];
  function bannerDismissed(date, kind) {
    return !!db.prepare('SELECT 1 FROM banner_dismissed WHERE date = ? AND kind = ?').get(date, kind);
  }
  function dismissBanner(date, kind) {
    if (!BANNERS.includes(kind)) throw new ValidationError('Unknown banner.');
    cleanDate(date, 'date');
    db.prepare('INSERT OR IGNORE INTO banner_dismissed (date, kind, dismissed_at) VALUES (?, ?, ?)').run(date, kind, nowStamp());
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

  /** Specific tasks due between two dates (inclusive). */
  function specificsBetween(from, to) {
    return db.prepare(
      `SELECT * FROM tasks WHERE type = 'specific' AND due_date >= ? AND due_date <= ? ORDER BY due_date, created_at, id`
    ).all(from, to).map(rowToTask);
  }

  return {
    get, getRule, specificsBetween, unfinishedOn, unfinishedBefore, applyBatch, promptShown, logPrompt, bannerDismissed, dismissBanner, createGoal, createStep, stepsOf, allGoals, stepsBetween, goalDeadlinesBetween, createSpecific, createRoutine, allRoutines, completionsBetween, weekCount,
    update, setDone, remove, specificsDueOn,
  };
}

module.exports = { createTaskStore, ValidationError, REMIND_OPTIONS, CATEGORIES };
