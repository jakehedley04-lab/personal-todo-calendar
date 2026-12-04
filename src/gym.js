// Gym tracker: exercises, logged sets, personal bests, body weight and goals.
// All weights are stored in kilograms; the browser converts to pounds if you choose lb.
const { ValidationError } = require('./errors');
const { isValidISO, addDays } = require('./dates');

// weights   = barbell / machine / cable: weight x reps
// dumbbell  = weight is per dumbbell (or per arm); sets can be both arms, left or right
// bodyweight= reps, with optional added weight
// cardio    = time, distance, speed, incline, calories (any of them)
// timed     = holds such as a plank: seconds per set
const KINDS = ['weights', 'dumbbell', 'bodyweight', 'cardio', 'timed'];
const SIDES = ['left', 'right'];

/** A number from the browser: '' / null / undefined -> null; otherwise checked. */
function num(v, { min = 0, max, int = false, name }) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || (max !== undefined && n > max) || (int && !Number.isInteger(n))) {
    throw new ValidationError(`Please enter a valid ${name}.`);
  }
  return n;
}

function cleanName(name) {
  if (typeof name !== 'string' || !name.trim()) throw new ValidationError('Please enter a name.');
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length > 80) throw new ValidationError('Name must be 80 characters or fewer.');
  return n;
}

function cleanDate(d) {
  if (!isValidISO(d)) throw new ValidationError('Please choose a valid date.');
  return d;
}

/** Check one set for an exercise of the given kind; returns the columns to store. */
function cleanSet(kind, s) {
  if (!s || typeof s !== 'object') throw new ValidationError('Bad set.');
  const out = {
    weight_kg: null, reps: null, duration_sec: null, distance_km: null,
    speed: null, incline: null, calories: null, side: null,
  };
  switch (kind) {
    case 'weights':
    case 'dumbbell':
      out.weight_kg = num(s.weight_kg, { max: 1000, name: 'weight' });
      out.reps = num(s.reps, { min: 1, max: 1000, int: true, name: 'number of reps' });
      if (out.weight_kg === null) throw new ValidationError('Please enter the weight.');
      if (out.reps === null) throw new ValidationError('Please enter the reps.');
      if (kind === 'dumbbell' && s.side) {
        if (!SIDES.includes(s.side)) throw new ValidationError('Side must be left or right.');
        out.side = s.side;
      }
      break;
    case 'bodyweight':
      out.reps = num(s.reps, { min: 1, max: 1000, int: true, name: 'number of reps' });
      if (out.reps === null) throw new ValidationError('Please enter the reps.');
      out.weight_kg = num(s.weight_kg, { max: 500, name: 'added weight' }); // optional
      break;
    case 'cardio':
      out.duration_sec = num(s.duration_sec, { min: 1, max: 86400, int: true, name: 'time' });
      out.distance_km = num(s.distance_km, { max: 1000, name: 'distance' });
      out.speed = num(s.speed, { max: 100, name: 'speed' });
      out.incline = num(s.incline, { min: -20, max: 60, name: 'incline' });
      out.calories = num(s.calories, { max: 20000, int: true, name: 'calories' });
      if (out.duration_sec === null && out.distance_km === null && out.calories === null) {
        throw new ValidationError('Enter at least a time, distance or calories.');
      }
      break;
    case 'timed':
      out.duration_sec = num(s.duration_sec, { min: 1, max: 86400, int: true, name: 'time' });
      if (out.duration_sec === null) throw new ValidationError('Please enter how long you held it.');
      break;
    default:
      throw new ValidationError('Unknown exercise type.');
  }
  return out;
}

/** The number a personal best / goal is measured by, for each kind. */
const METRIC = { weights: 'weight', dumbbell: 'weight', bodyweight: 'reps', cardio: 'distance', timed: 'duration' };

function createGymStore(db, { now = () => Date.now() } = {}) {
  const stamp = () => new Date(now()).toISOString();

  function transaction(fn) {
    db.exec('SAVEPOINT gym');
    try { const out = fn(); db.exec('RELEASE gym'); return out; } catch (err) { db.exec('ROLLBACK TO gym'); db.exec('RELEASE gym'); throw err; }
  }

  // ---------- exercises ----------
  const rowToExercise = (r) => r && ({ id: r.id, name: r.name, kind: r.kind, separate_arms: !!r.separate_arms });

  function exercises() {
    return db.prepare('SELECT * FROM exercises ORDER BY position, id').all().map(rowToExercise);
  }
  function getExercise(id) {
    return rowToExercise(db.prepare('SELECT * FROM exercises WHERE id = ?').get(id));
  }
  function createExercise({ name, kind, separate_arms }) {
    if (!KINDS.includes(kind)) throw new ValidationError('Please choose a type of exercise.');
    const n = cleanName(name);
    if (db.prepare('SELECT 1 FROM exercises WHERE name = ? COLLATE NOCASE').get(n)) {
      throw new ValidationError('You already have an exercise with that name.');
    }
    const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM exercises').get().p;
    const r = db.prepare('INSERT INTO exercises (name, kind, separate_arms, position, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(n, kind, kind === 'dumbbell' && separate_arms ? 1 : 0, pos, stamp());
    return getExercise(Number(r.lastInsertRowid));
  }
  function updateExercise(id, { name, separate_arms }) {
    const ex = getExercise(id);
    if (!ex) return null;
    if (name !== undefined) {
      const n = cleanName(name);
      if (db.prepare('SELECT 1 FROM exercises WHERE name = ? COLLATE NOCASE AND id != ?').get(n, id)) {
        throw new ValidationError('You already have an exercise with that name.');
      }
      db.prepare('UPDATE exercises SET name = ? WHERE id = ?').run(n, id);
    }
    if (separate_arms !== undefined && ex.kind === 'dumbbell') {
      db.prepare('UPDATE exercises SET separate_arms = ? WHERE id = ?').run(separate_arms ? 1 : 0, id);
    }
    return getExercise(id);
  }
  function removeExercise(id) {
    return db.prepare('DELETE FROM exercises WHERE id = ?').run(id).changes > 0;
  }

  // ---------- sets ----------
  const rowToSet = (r) => ({
    id: r.id, exercise_id: r.exercise_id, date: r.date, set_no: r.set_no,
    weight_kg: r.weight_kg, reps: r.reps, duration_sec: r.duration_sec, distance_km: r.distance_km,
    speed: r.speed, incline: r.incline, calories: r.calories, side: r.side,
  });

  function setsFor(exerciseId, date) {
    return db.prepare('SELECT * FROM workout_sets WHERE exercise_id = ? AND date = ? ORDER BY set_no, id')
      .all(exerciseId, date).map(rowToSet);
  }

  /** The most recent day before `date` this exercise was done, with its sets. */
  function lastSession(exerciseId, date) {
    const row = db.prepare('SELECT MAX(date) AS d FROM workout_sets WHERE exercise_id = ? AND date < ?').get(exerciseId, date);
    return row && row.d ? { date: row.d, sets: setsFor(exerciseId, row.d) } : null;
  }

  /** Personal best for an exercise (optionally only from sets before a set id). */
  function best(exerciseId, { excludeFromId } = {}) {
    const ex = getExercise(exerciseId);
    if (!ex) return null;
    const extra = excludeFromId ? ' AND id < ?' : '';
    const args = excludeFromId ? [exerciseId, excludeFromId] : [exerciseId];
    const q = (order, where = '') => db.prepare(
      `SELECT * FROM workout_sets WHERE exercise_id = ?${extra}${where} ORDER BY ${order}, date ASC LIMIT 1`).get(...args);
    let r;
    switch (METRIC[ex.kind]) {
      case 'weight': r = q('weight_kg DESC, reps DESC', ' AND weight_kg IS NOT NULL'); break;
      case 'reps': r = q('reps DESC, COALESCE(weight_kg, 0) DESC', ' AND reps IS NOT NULL'); break;
      case 'distance':
        r = q('distance_km DESC', ' AND distance_km IS NOT NULL') || q('duration_sec DESC', ' AND duration_sec IS NOT NULL');
        break;
      case 'duration': r = q('duration_sec DESC', ' AND duration_sec IS NOT NULL'); break;
      default: r = null;
    }
    return r ? rowToSet(r) : null;
  }

  /** Is set a better than set b for this kind? */
  function beats(kind, a, b) {
    if (!b) return false;
    switch (METRIC[kind]) {
      case 'weight': return a.weight_kg > b.weight_kg || (a.weight_kg === b.weight_kg && a.reps > b.reps);
      case 'reps': return a.reps > b.reps;
      case 'distance':
        if (a.distance_km !== null && b.distance_km !== null) return a.distance_km > b.distance_km;
        return a.distance_km === null && b.distance_km === null && a.duration_sec > b.duration_sec;
      case 'duration': return a.duration_sec > b.duration_sec;
      default: return false;
    }
  }

  /** Log one or more sets for an exercise on a date. Returns the new sets and whether one is a new best. */
  function addSets(exerciseId, date, sets) {
    const ex = getExercise(exerciseId);
    if (!ex) throw new ValidationError('Exercise not found.');
    cleanDate(date);
    if (!Array.isArray(sets) || !sets.length) throw new ValidationError('Nothing to log.');
    if (sets.length > 50) throw new ValidationError('50 sets at a time at most.');
    const clean = sets.map((s) => cleanSet(ex.kind, s));
    const before = best(exerciseId);
    return transaction(() => {
      let n = db.prepare('SELECT COALESCE(MAX(set_no), 0) AS n FROM workout_sets WHERE exercise_id = ? AND date = ?').get(exerciseId, date).n;
      const ids = clean.map((c) => Number(db.prepare(
        `INSERT INTO workout_sets (exercise_id, date, set_no, weight_kg, reps, duration_sec, distance_km, speed, incline, calories, side, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(exerciseId, date, ++n, c.weight_kg, c.reps, c.duration_sec, c.distance_km, c.speed, c.incline, c.calories, c.side, stamp()).lastInsertRowid));
      const added = ids.map((id) => rowToSet(db.prepare('SELECT * FROM workout_sets WHERE id = ?').get(id)));
      // Only celebrate beating a previous best (not the very first time).
      const top = added.reduce((acc, s) => (!acc || beats(ex.kind, s, acc) ? s : acc), null);
      return { sets: added, new_pb: !!before && beats(ex.kind, top, before), best: best(exerciseId) };
    });
  }

  function updateSet(id, fields) {
    const row = db.prepare('SELECT * FROM workout_sets WHERE id = ?').get(id);
    if (!row) return null;
    const ex = getExercise(row.exercise_id);
    const c = cleanSet(ex.kind, { ...rowToSet(row), ...fields });
    db.prepare(`UPDATE workout_sets SET weight_kg = ?, reps = ?, duration_sec = ?, distance_km = ?, speed = ?, incline = ?,
      calories = ?, side = ? WHERE id = ?`).run(c.weight_kg, c.reps, c.duration_sec, c.distance_km, c.speed, c.incline, c.calories, c.side, id);
    return rowToSet(db.prepare('SELECT * FROM workout_sets WHERE id = ?').get(id));
  }

  function deleteSet(id) {
    return db.prepare('DELETE FROM workout_sets WHERE id = ?').run(id).changes > 0;
  }

  /** Everything for the Gym page on one date. */
  function day(date) {
    cleanDate(date);
    return exercises().map((ex) => ({
      ...ex,
      metric: METRIC[ex.kind],
      sets: setsFor(ex.id, date),
      last: lastSession(ex.id, date),
      best: best(ex.id),
    }));
  }

  /** Per-day summary for a calendar month: { 'YYYY-MM-DD': { exercises: [names], sets, weight_kg } } */
  function month(first, last) {
    const out = {};
    const rows = db.prepare(
      `SELECT s.date, e.name, COUNT(*) AS n FROM workout_sets s JOIN exercises e ON e.id = s.exercise_id
       WHERE s.date >= ? AND s.date <= ? GROUP BY s.date, e.id ORDER BY s.date, e.position, e.id`
    ).all(first, last);
    for (const r of rows) {
      const d = out[r.date] || (out[r.date] = { exercises: [], sets: 0, weight_kg: null });
      d.exercises.push(r.name);
      d.sets += r.n;
    }
    for (const w of db.prepare('SELECT * FROM body_weights WHERE date >= ? AND date <= ?').all(first, last)) {
      (out[w.date] || (out[w.date] = { exercises: [], sets: 0, weight_kg: null })).weight_kg = w.weight_kg;
    }
    return out;
  }

  // ---------- body weight ----------
  function setWeight(date, kg) {
    cleanDate(date);
    const w = num(kg, { min: 20, max: 400, name: 'body weight' });
    if (w === null) throw new ValidationError('Please enter your weight.');
    db.prepare('INSERT OR REPLACE INTO body_weights (date, weight_kg) VALUES (?, ?)').run(date, w);
    return { date, weight_kg: w };
  }
  function deleteWeight(date) {
    return db.prepare('DELETE FROM body_weights WHERE date = ?').run(date).changes > 0;
  }
  function weights(limit = 26) {
    return db.prepare('SELECT date, weight_kg FROM body_weights ORDER BY date DESC LIMIT ?').all(limit)
      .map((r) => ({ date: r.date, weight_kg: r.weight_kg }));
  }
  const latestWeight = () => db.prepare('SELECT date, weight_kg FROM body_weights ORDER BY date DESC LIMIT 1').get() || null;

  // ---------- goals ----------
  /** Current value for a goal: latest body weight, or the exercise's best on its metric. */
  function goalCurrent(g) {
    if (g.kind === 'body_weight') {
      const w = latestWeight();
      return w ? w.weight_kg : null;
    }
    const ex = getExercise(g.exercise_id);
    const b = ex && best(ex.id);
    if (!b) return null;
    switch (METRIC[ex.kind]) {
      case 'weight': return b.weight_kg;
      case 'reps': return b.reps;
      case 'distance': return b.distance_km;
      case 'duration': return b.duration_sec;
      default: return null;
    }
  }

  function withProgress(row) {
    const g = { id: row.id, kind: row.kind, exercise_id: row.exercise_id, start_value: row.start_value, target_value: row.target_value };
    if (g.kind === 'exercise') {
      const ex = getExercise(g.exercise_id);
      g.exercise_name = ex ? ex.name : '?';
      g.exercise_kind = ex ? ex.kind : null;
      g.metric = ex ? METRIC[ex.kind] : 'weight';
    } else {
      g.metric = 'body_weight';
    }
    g.current_value = goalCurrent(g);
    const span = g.target_value - g.start_value;
    let p;
    if (g.current_value === null) p = 0;
    else if (span === 0) p = 1;
    else p = (g.current_value - g.start_value) / span; // works for losing weight too (both negative)
    g.progress = Math.max(0, Math.min(1, p));
    g.reached = g.current_value !== null && (span >= 0 ? g.current_value >= g.target_value : g.current_value <= g.target_value);
    return g;
  }

  function goals() {
    return db.prepare('SELECT * FROM fitness_goals ORDER BY id').all().map(withProgress);
  }

  /** { kind: 'body_weight' | 'exercise', exercise_id, target_value, start_value? } */
  function createGoal({ kind, exercise_id, target_value, start_value }) {
    if (kind !== 'body_weight' && kind !== 'exercise') throw new ValidationError('Unknown goal type.');
    const target = num(target_value, { max: 100000, name: 'target' });
    if (target === null || target <= 0) throw new ValidationError('Please enter a target.');
    let exId = null;
    if (kind === 'exercise') {
      const ex = getExercise(Number(exercise_id));
      if (!ex) throw new ValidationError('Please choose an exercise.');
      exId = ex.id;
      if (db.prepare('SELECT 1 FROM fitness_goals WHERE exercise_id = ?').get(exId)) {
        throw new ValidationError('That exercise already has a goal. Edit it instead.');
      }
    } else if (db.prepare("SELECT 1 FROM fitness_goals WHERE kind = 'body_weight'").get()) {
      throw new ValidationError('You already have a weight goal. Edit it instead.');
    }
    // Start from where you are now, so the bar starts empty (unless told otherwise).
    let start = num(start_value, { max: 100000, name: 'starting value' });
    if (start === null) start = goalCurrent({ kind, exercise_id: exId });
    if (start === null) {
      if (kind === 'body_weight') throw new ValidationError('Log your weight first, so the bar knows where you started.');
      start = 0;
    }
    const r = db.prepare('INSERT INTO fitness_goals (kind, exercise_id, start_value, target_value, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(kind, exId, start, target, stamp());
    return withProgress(db.prepare('SELECT * FROM fitness_goals WHERE id = ?').get(Number(r.lastInsertRowid)));
  }

  function updateGoal(id, { target_value, start_value }) {
    const row = db.prepare('SELECT * FROM fitness_goals WHERE id = ?').get(id);
    if (!row) return null;
    if (target_value !== undefined) {
      const t = num(target_value, { max: 100000, name: 'target' });
      if (t === null || t <= 0) throw new ValidationError('Please enter a target.');
      db.prepare('UPDATE fitness_goals SET target_value = ? WHERE id = ?').run(t, id);
    }
    if (start_value !== undefined) {
      const s = num(start_value, { max: 100000, name: 'starting value' });
      if (s === null) throw new ValidationError('Please enter a starting value.');
      db.prepare('UPDATE fitness_goals SET start_value = ? WHERE id = ?').run(s, id);
    }
    return withProgress(db.prepare('SELECT * FROM fitness_goals WHERE id = ?').get(id));
  }

  function removeGoal(id) {
    return db.prepare('DELETE FROM fitness_goals WHERE id = ?').run(id).changes > 0;
  }

  // ---------- summary widgets ----------
  /** Weight moved in the last 7 days (weight x reps; both-arm dumbbell sets count twice),
   *  number of training days, and which of the last 35 days you trained. */
  function summary(date) {
    const from7 = addDays(date, -6);
    const rows = db.prepare(
      `SELECT s.date, s.weight_kg, s.reps, s.side, e.kind FROM workout_sets s JOIN exercises e ON e.id = s.exercise_id
       WHERE s.date >= ? AND s.date <= ?`
    ).all(from7, date);
    let volume = 0;
    for (const r of rows) {
      if (r.weight_kg == null || r.reps == null) continue;
      volume += r.weight_kg * r.reps * (r.kind === 'dumbbell' && !r.side ? 2 : 1);
    }
    const trained = db.prepare('SELECT DISTINCT date FROM workout_sets WHERE date >= ? AND date <= ? ORDER BY date')
      .all(addDays(date, -34), date).map((r) => r.date);
    return {
      volume_7d_kg: Math.round(volume * 10) / 10,
      days_7d: new Set(rows.map((r) => r.date)).size,
      trained,
    };
  }

  // ---------- workouts (a named list of exercises, e.g. Leg day) ----------
  const WORKOUT_EMOJIS = ['🏋️', '🦵', '💪', '🫁', '🔥', '🏃', '🧘', '⚡', '🍑', '🤸', '🚴', '🏊'];

  function workouts() {
    const ws = db.prepare('SELECT * FROM workouts ORDER BY position, id').all();
    const links = db.prepare('SELECT * FROM workout_exercises ORDER BY position').all();
    return ws.map((w) => ({
      id: w.id, name: w.name, emoji: w.emoji,
      exercise_ids: links.filter((l) => l.workout_id === w.id).map((l) => l.exercise_id),
    }));
  }
  const getWorkout = (id) => workouts().find((w) => w.id === id) || null;

  function cleanWorkout({ name, emoji, exercise_ids }, id) {
    const n = cleanName(name);
    if (db.prepare('SELECT 1 FROM workouts WHERE name = ? COLLATE NOCASE AND id != ?').get(n, id || 0)) {
      throw new ValidationError('You already have a workout with that name.');
    }
    const e = emoji === undefined || emoji === null || emoji === '' ? '🏋️' : String(emoji);
    if (!WORKOUT_EMOJIS.includes(e)) throw new ValidationError('Please choose one of the emojis.');
    if (!Array.isArray(exercise_ids) || !exercise_ids.length) throw new ValidationError('Pick at least one exercise.');
    const ids = [...new Set(exercise_ids.map(Number))];
    for (const x of ids) if (!getExercise(x)) throw new ValidationError('One of those exercises no longer exists.');
    return { name: n, emoji: e, ids };
  }

  function saveLinks(id, ids) {
    db.prepare('DELETE FROM workout_exercises WHERE workout_id = ?').run(id);
    ids.forEach((x, i) => db.prepare('INSERT INTO workout_exercises (workout_id, exercise_id, position) VALUES (?, ?, ?)').run(id, x, i));
  }

  function createWorkout(input) {
    const c = cleanWorkout(input);
    return transaction(() => {
      const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM workouts').get().p;
      const id = Number(db.prepare('INSERT INTO workouts (name, emoji, position, created_at) VALUES (?, ?, ?, ?)')
        .run(c.name, c.emoji, pos, stamp()).lastInsertRowid);
      saveLinks(id, c.ids);
      return getWorkout(id);
    });
  }

  function updateWorkout(id, input) {
    const w = getWorkout(id);
    if (!w) return null;
    const c = cleanWorkout({ ...w, ...input }, id);
    return transaction(() => {
      db.prepare('UPDATE workouts SET name = ?, emoji = ? WHERE id = ?').run(c.name, c.emoji, id);
      saveLinks(id, c.ids);
      return getWorkout(id);
    });
  }

  function removeWorkout(id) {
    return db.prepare('DELETE FROM workouts WHERE id = ?').run(id).changes > 0;
  }

  return {
    summary, workouts, createWorkout, updateWorkout, removeWorkout, WORKOUT_EMOJIS,
    exercises, getExercise, createExercise, updateExercise, removeExercise,
    setsFor, lastSession, best, addSets, updateSet, deleteSet, day, month,
    setWeight, deleteWeight, weights, latestWeight,
    goals, createGoal, updateGoal, removeGoal,
  };
}

module.exports = { createGymStore, KINDS, METRIC };
