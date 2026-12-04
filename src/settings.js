// User settings stored in the settings table, with defaults.
const DEFAULTS = {
  end_of_day_time: '21:00',   // evening "move to tomorrow?" prompt (Stage 6)
  yearly_remind_default: 7,   // days before a yearly routine to show it in Coming Up
  category_emojis: '{}',      // your own emoji for each kind, e.g. {"birthday":"🥳"}
  weight_unit: 'kg',          // gym: 'kg' or 'lb' (stored as kg either way)
  rest_seconds: 90,           // gym rest timer
  water_target: 8,            // diet: glasses of water a day
  glass_ml: 250,              // diet: size of one glass
  show_routines: 1,           // Today/Tomorrow: show routines (1) or hide them (0)
  theme: 'dark',              // look: 'dark' (default) or 'light'
};

const EMOJI_KINDS = ['birthday', 'anniversary', 'holiday', 'concert', 'event', 'task'];

/** Check a { kind: emoji } object from the browser. Empty value = back to the default. */
function cleanEmojis(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Object.assign(new Error('Bad emoji list'), { status: 400, expose: true });
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!EMOJI_KINDS.includes(k)) continue;
    if (v === '' || v === null) continue;
    const s = String(v).trim();
    // One emoji (which may be several code points, e.g. flags or skin tones).
    if (s.length > 16 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s) || /[\p{L}\p{N}<>&"']/u.test(s.replace(/[\u{1F1E6}-\u{1F1FF}\u200d\ufe0f\u{1F3FB}-\u{1F3FF}]/gu, ''))) {
      throw Object.assign(new Error('Please choose a single emoji.'), { status: 400, expose: true });
    }
    out[k] = s;
  }
  return out;
}

function createSettings(db) {
  function get(key) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return DEFAULTS[key];
    return typeof DEFAULTS[key] === 'number' ? Number(row.value) : row.value;
  }
  function set(key, value) {
    if (!(key in DEFAULTS)) throw new Error(`Unknown setting ${key}`);
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
  }
  function all() {
    return Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, get(k)]));
  }
  return { get, set, all };
}

/** Check a settings change from the browser; returns the clean values to save. */
function cleanSettings(b) {
  const out = {};
  const bad = (msg) => { throw Object.assign(new Error(msg), { status: 400, expose: true }); };
  if ('end_of_day_time' in b) {
    if (typeof b.end_of_day_time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.end_of_day_time)) bad('Please choose a valid time.');
    out.end_of_day_time = b.end_of_day_time;
  }
  if ('yearly_remind_default' in b) {
    const n = Number(b.yearly_remind_default || 0);
    if (![0, 1, 3, 7, 14].includes(n)) bad('Reminder must be none, 1, 3, 7 or 14 days.');
    out.yearly_remind_default = n;
  }
  if ('weight_unit' in b) {
    if (b.weight_unit !== 'kg' && b.weight_unit !== 'lb') bad('Units must be kg or lb.');
    out.weight_unit = b.weight_unit;
  }
  if ('rest_seconds' in b) {
    const n = Number(b.rest_seconds);
    if (!Number.isInteger(n) || n < 10 || n > 900) bad('Rest time must be between 10 seconds and 15 minutes.');
    out.rest_seconds = n;
  }
  if ('water_target' in b) {
    const n = Number(b.water_target);
    if (!Number.isInteger(n) || n < 1 || n > 30) bad('Water target must be between 1 and 30 glasses.');
    out.water_target = n;
  }
  if ('glass_ml' in b) {
    const n = Number(b.glass_ml);
    if (!Number.isInteger(n) || n < 50 || n > 1500) bad('Glass size must be between 50 and 1500 ml.');
    out.glass_ml = n;
  }
  if ('theme' in b) {
    if (b.theme !== 'dark' && b.theme !== 'light') bad('Theme must be dark or light.');
    out.theme = b.theme;
  }
  if ('show_routines' in b) out.show_routines = b.show_routines ? 1 : 0;
  if ('category_emojis' in b) out.category_emojis = JSON.stringify(cleanEmojis(b.category_emojis));
  return out;
}

module.exports = { createSettings, DEFAULTS, cleanEmojis, cleanSettings };
