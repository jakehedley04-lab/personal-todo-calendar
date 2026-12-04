// Sleep tracker: each morning, bedtime, wake time, how you felt and a dream journal.
// An entry is filed under the date you woke up.
const { ValidationError } = require('./errors');
const { isValidISO, addDays } = require('./dates');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const FEELINGS = { 1: 'Awful', 2: 'Poor', 3: 'OK', 4: 'Good', 5: 'Great' };

/** Minutes asleep from bedtime to wake time (going to bed after midnight works too). */
function sleepMinutes(bed, wake) {
  if (!bed || !wake) return null;
  const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  let diff = m(wake) - m(bed);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

function createSleepStore(db, { now = () => Date.now() } = {}) {
  const stamp = () => new Date(now()).toISOString();
  const toEntry = (r) => (!r ? null : {
    date: r.date, bedtime: r.bedtime, wake_time: r.wake_time, minutes: r.minutes,
    feeling: r.feeling, feeling_label: r.feeling ? FEELINGS[r.feeling] : null, dream: r.dream,
  });

  function get(date) { return toEntry(db.prepare('SELECT * FROM sleep_log WHERE date = ?').get(date)); }

  /** { bedtime 'HH:MM', wake_time 'HH:MM', feeling 1-5, dream } (any of them) */
  function save(date, input) {
    if (!isValidISO(date)) throw new ValidationError('Please choose a valid date.');
    const t = (v, what) => {
      if (v === undefined || v === null || v === '') return null;
      if (typeof v !== 'string' || !TIME.test(v)) throw new ValidationError(`Please enter a valid ${what}.`);
      return v;
    };
    const bed = t(input.bedtime, 'bedtime');
    const wake = t(input.wake_time, 'wake-up time');
    let feeling = input.feeling === undefined || input.feeling === null || input.feeling === '' ? null : Number(input.feeling);
    if (feeling !== null && !(Number.isInteger(feeling) && feeling >= 1 && feeling <= 5)) throw new ValidationError('Feeling must be 1 to 5.');
    const dream = typeof input.dream === 'string' ? input.dream.trim() : '';
    if (dream.length > 5000) throw new ValidationError('Dream entries can be up to 5,000 characters.');
    if (!bed && !wake && feeling === null && !dream) throw new ValidationError('Fill in at least one thing.');
    db.prepare(`INSERT OR REPLACE INTO sleep_log (date, bedtime, wake_time, minutes, feeling, dream, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(date, bed, wake, sleepMinutes(bed, wake), feeling, dream, stamp());
    return get(date);
  }

  function remove(date) { return db.prepare('DELETE FROM sleep_log WHERE date = ?').run(date).changes > 0; }

  /** The last `n` days up to `date` (oldest first), with null for nights not logged. */
  function recent(date, n = 14) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = addDays(date, -i);
      out.push({ date: d, entry: get(d) });
    }
    return out;
  }

  /** Averages over the logged nights in the last 7 days. */
  function stats(date) {
    const rows = db.prepare('SELECT minutes, feeling FROM sleep_log WHERE date > ? AND date <= ?').all(addDays(date, -7), date);
    const mins = rows.map((r) => r.minutes).filter((x) => x != null);
    const feel = rows.map((r) => r.feeling).filter((x) => x != null);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    return {
      nights: rows.length,
      avg_minutes: mins.length ? Math.round(avg(mins)) : null,
      avg_feeling: feel.length ? Math.round(avg(feel) * 10) / 10 : null,
    };
  }

  function dreams(limit = 30) {
    return db.prepare("SELECT * FROM sleep_log WHERE dream != '' ORDER BY date DESC LIMIT ?").all(limit).map(toEntry);
  }

  /** Calendar month: { date: { minutes, feeling, dream: true/false } } */
  function month(first, last) {
    const out = {};
    for (const r of db.prepare('SELECT * FROM sleep_log WHERE date >= ? AND date <= ?').all(first, last)) {
      out[r.date] = { minutes: r.minutes, feeling: r.feeling, dream: !!r.dream };
    }
    return out;
  }

  return { get, save, remove, recent, stats, dreams, month };
}

module.exports = { createSleepStore, sleepMinutes, FEELINGS };
