// Diet tracker: foods (every day, or just one day) with macros, a daily tick list,
// water, and streaks.
const { ValidationError } = require('./errors');
const { isValidISO, addDays } = require('./dates');

const MACROS = ['calories', 'protein', 'carbs', 'fat', 'sat_fat', 'fibre'];
const MACRO_MAX = { calories: 20000, protein: 2000, carbs: 2000, fat: 2000, sat_fat: 2000, fibre: 2000 };

function cleanDate(d) {
  if (!isValidISO(d)) throw new ValidationError('Please choose a valid date.');
  return d;
}

function cleanName(name) {
  if (typeof name !== 'string' || !name.trim()) throw new ValidationError('Please enter a food or meal.');
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length > 100) throw new ValidationError('Name must be 100 characters or fewer.');
  return n;
}

/** Macros from the browser: blank = not given (null). */
function cleanMacros(src, { partial = false } = {}) {
  const out = {};
  for (const m of MACROS) {
    if (partial && !(m in src)) continue;
    const v = src[m];
    if (v === '' || v === null || v === undefined) { out[m] = null; continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > MACRO_MAX[m]) {
      throw new ValidationError(`Please enter a valid amount for ${m.replace('_', ' ')}.`);
    }
    out[m] = Math.round(n * 10) / 10;
  }
  return out;
}

function createDietStore(db, { now = () => Date.now(), settings } = {}) {
  const stamp = () => new Date(now()).toISOString();
  const waterTarget = () => Number(settings ? settings.get('water_target') : 8) || 8;

  const rowToFood = (r) => {
    const f = {
      id: r.id, name: r.name, everyday: !!r.everyday, start_date: r.start_date, end_date: r.end_date,
    };
    for (const m of MACROS) f[m] = r[m];
    return f;
  };

  function getFood(id) {
    const r = db.prepare('SELECT * FROM foods WHERE id = ?').get(id);
    return r ? rowToFood(r) : null;
  }

  /** Foods on the list for a date: every-day foods active then, plus that day's one-offs. */
  function foodsOn(date) {
    return db.prepare(
      `SELECT f.*, (l.food_id IS NOT NULL) AS eaten FROM foods f
       LEFT JOIN food_log l ON l.food_id = f.id AND l.date = ?
       WHERE (f.everyday = 1 AND f.start_date <= ? AND (f.end_date IS NULL OR f.end_date >= ?))
          OR (f.everyday = 0 AND f.start_date = ?)
       ORDER BY f.everyday DESC, f.position, f.id`
    ).all(date, date, date, date).map((r) => ({ ...rowToFood(r), eaten: !!r.eaten }));
  }

  const onListFor = (food, date) => (food.everyday
    ? food.start_date <= date && (!food.end_date || food.end_date >= date)
    : food.start_date === date);

  /** { name, everyday, date, calories, protein, carbs, fat, sat_fat, fibre } */
  function createFood(input) {
    const name = cleanName(input.name);
    const date = cleanDate(input.date);
    const macros = cleanMacros(input);
    const everyday = input.everyday ? 1 : 0;
    const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM foods').get().p;
    const r = db.prepare(
      `INSERT INTO foods (name, everyday, start_date, end_date, calories, protein, carbs, fat, sat_fat, fibre, position, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(name, everyday, date, macros.calories, macros.protein, macros.carbs, macros.fat, macros.sat_fat, macros.fibre, pos, stamp());
    return getFood(Number(r.lastInsertRowid));
  }

  /** Change the name and/or macros. */
  function updateFood(id, input) {
    const f = getFood(id);
    if (!f) return null;
    if ('name' in input) db.prepare('UPDATE foods SET name = ? WHERE id = ?').run(cleanName(input.name), id);
    const macros = cleanMacros(input, { partial: true });
    for (const [m, v] of Object.entries(macros)) db.prepare(`UPDATE foods SET ${m} = ? WHERE id = ?`).run(v, id);
    return getFood(id);
  }

  /** Remove a food. An every-day food stops from `date` onwards but stays in earlier days' history. */
  function removeFood(id, date) {
    const f = getFood(id);
    if (!f) return false;
    cleanDate(date);
    if (f.everyday && f.start_date < date) {
      db.prepare('UPDATE foods SET end_date = ? WHERE id = ?').run(addDays(date, -1), id);
      db.prepare('DELETE FROM food_log WHERE food_id = ? AND date >= ?').run(id, date);
    } else {
      db.prepare('DELETE FROM foods WHERE id = ?').run(id);
    }
    return true;
  }

  function setEaten(id, date, eaten) {
    const f = getFood(id);
    if (!f) throw new ValidationError('Food not found.');
    cleanDate(date);
    if (!onListFor(f, date)) throw new ValidationError('That food isn\'t on the list for that day.');
    if (eaten) db.prepare('INSERT OR IGNORE INTO food_log (food_id, date, eaten_at) VALUES (?, ?, ?)').run(id, date, stamp());
    else db.prepare('DELETE FROM food_log WHERE food_id = ? AND date = ?').run(id, date);
    return { ...f, eaten: !!eaten };
  }

  // ---------- water ----------
  function waterOn(date) {
    const r = db.prepare('SELECT glasses FROM water_log WHERE date = ?').get(date);
    return r ? r.glasses : 0;
  }
  function setWater(date, glasses) {
    cleanDate(date);
    const n = Number(glasses);
    if (!Number.isInteger(n) || n < 0 || n > 40) throw new ValidationError('Glasses must be between 0 and 40.');
    if (n === 0) db.prepare('DELETE FROM water_log WHERE date = ?').run(date);
    else db.prepare('INSERT OR REPLACE INTO water_log (date, glasses) VALUES (?, ?)').run(date, n);
    return n;
  }

  // ---------- totals & streaks ----------
  function totals(foods) {
    const eaten = {};
    const planned = {};
    for (const m of MACROS) {
      planned[m] = Math.round(foods.reduce((a, f) => a + (f[m] || 0), 0) * 10) / 10;
      eaten[m] = Math.round(foods.filter((f) => f.eaten).reduce((a, f) => a + (f[m] || 0), 0) * 10) / 10;
    }
    return { eaten, planned };
  }

  /** A day counts if everything on its list was eaten (and the list wasn't empty). */
  function dayComplete(date) {
    const foods = foodsOn(date);
    return foods.length > 0 && foods.every((f) => f.eaten);
  }

  /** Days in a row, counting back from today (today only counts once it's done). */
  function streak(today, test) {
    let n = 0;
    let d = test(today) ? today : addDays(today, -1);
    for (let i = 0; i < 3660 && test(d); i++) { n++; d = addDays(d, -1); }
    return n;
  }

  function streaks(today) {
    const target = waterTarget();
    return {
      diet: streak(today, dayComplete),
      water: streak(today, (d) => waterOn(d) >= target),
    };
  }

  /** Everything for the Diet page on one date. */
  function day(date, today) {
    cleanDate(date);
    const foods = foodsOn(date);
    return {
      date,
      foods,
      totals: totals(foods),
      water: { glasses: waterOn(date), target: waterTarget(), glass_ml: Number(settings ? settings.get('glass_ml') : 250) || 250 },
      streaks: streaks(today),
    };
  }

  /** Calendar month: { date: { foods, eaten, glasses, water_met } } for days with anything. */
  function month(first, last) {
    const out = {};
    const target = waterTarget();
    for (let d = first; d <= last; d = addDays(d, 1)) {
      const foods = foodsOn(d);
      const glasses = waterOn(d);
      if (!foods.length && !glasses) continue;
      out[d] = {
        foods: foods.length, eaten: foods.filter((f) => f.eaten).length,
        calories: totals(foods).eaten.calories, glasses, water_met: glasses >= target,
      };
    }
    return out;
  }

  return { foodsOn, getFood, createFood, updateFood, removeFood, setEaten, waterOn, setWater, streaks, day, month };
}

module.exports = { createDietStore, MACROS };
