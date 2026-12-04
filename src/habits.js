// Habit tracker: simple daily habits with ticks, streaks and a 5-week grid.
const { ValidationError } = require('./errors');
const { isValidISO, addDays, startOfWeek, daysBetween } = require('./dates');

const HABIT_EMOJIS = ['✅', '💧', '📚', '🧘', '🚶', '🦷', '💊', '🛏️', '🥦', '🚭', '📵', '✍️', '🎸', '🌞', '🧹', '💰', '🙏', '🧴'];

function createHabitStore(db, { now = () => Date.now() } = {}) {
  const stamp = () => new Date(now()).toISOString();

  function clean({ name, emoji }, id) {
    if (typeof name !== 'string' || !name.trim()) throw new ValidationError('Please name the habit.');
    const n = name.trim().replace(/\s+/g, ' ');
    if (n.length > 80) throw new ValidationError('Name must be 80 characters or fewer.');
    if (db.prepare('SELECT 1 FROM habits WHERE name = ? COLLATE NOCASE AND id != ?').get(n, id || 0)) {
      throw new ValidationError('You already have a habit with that name.');
    }
    const e = emoji === undefined || emoji === null || emoji === '' ? '✅' : String(emoji);
    if (!HABIT_EMOJIS.includes(e)) throw new ValidationError('Please choose one of the emojis.');
    return { name: n, emoji: e };
  }

  const row = (id) => db.prepare('SELECT * FROM habits WHERE id = ?').get(id);

  function create(input, today) {
    const c = clean(input);
    const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM habits').get().p;
    const id = Number(db.prepare('INSERT INTO habits (name, emoji, position, start_date, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(c.name, c.emoji, pos, today, stamp()).lastInsertRowid);
    return id;
  }

  function update(id, input) {
    const h = row(id);
    if (!h) return false;
    const c = clean({ name: h.name, emoji: h.emoji, ...input }, id);
    db.prepare('UPDATE habits SET name = ?, emoji = ? WHERE id = ?').run(c.name, c.emoji, id);
    return true;
  }

  function remove(id) { return db.prepare('DELETE FROM habits WHERE id = ?').run(id).changes > 0; }

  function setDone(id, date, done, today) {
    if (!row(id)) return false;
    if (!isValidISO(date)) throw new ValidationError('Please choose a valid date.');
    if (date > today) throw new ValidationError('You can\'t tick off a day that hasn\'t happened yet.');
    if (done) db.prepare('INSERT OR IGNORE INTO habit_log (habit_id, date) VALUES (?, ?)').run(id, date);
    else db.prepare('DELETE FROM habit_log WHERE habit_id = ? AND date = ?').run(id, date);
    return true;
  }

  /** Current streak (today counts once it's ticked) and best ever streak. */
  function streaks(dates, today) {
    const set = new Set(dates);
    let cur = 0;
    let d = set.has(today) ? today : addDays(today, -1);
    while (set.has(d)) { cur++; d = addDays(d, -1); }
    let best = 0;
    let run = 0;
    let prev = null;
    for (const x of [...dates].sort()) {
      run = prev && daysBetween(prev, x) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = x;
    }
    return { streak: cur, best };
  }

  /** All habits with today's tick, streaks, last-30-day rate and a 5-week Mon-Sun grid. */
  function list(today) {
    const gridStart = addDays(startOfWeek(today), -28);
    return db.prepare('SELECT * FROM habits ORDER BY position, id').all().map((h) => {
      const dates = db.prepare('SELECT date FROM habit_log WHERE habit_id = ? ORDER BY date').all(h.id).map((r) => r.date);
      const set = new Set(dates);
      const { streak, best } = streaks(dates, today);
      const from30 = [addDays(today, -29), h.start_date].sort()[1];
      const span = daysBetween(from30, today) + 1;
      const hits = dates.filter((d) => d >= from30 && d <= today).length;
      const grid = [];
      for (let i = 0; i < 35; i++) {
        const d = addDays(gridStart, i);
        grid.push({ date: d, done: set.has(d), future: d > today });
      }
      return {
        id: h.id, name: h.name, emoji: h.emoji, start_date: h.start_date,
        done_today: set.has(today), streak, best, rate30: span > 0 ? Math.round((hits / span) * 100) : 0, grid,
      };
    });
  }

  return { create, update, remove, setDone, list, streaks };
}

module.exports = { createHabitStore, HABIT_EMOJIS };
