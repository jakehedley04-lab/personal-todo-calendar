// User settings stored in the settings table, with defaults.
const DEFAULTS = {
  end_of_day_time: '21:00',   // evening "move to tomorrow?" prompt (Stage 6)
  yearly_remind_default: 7,   // days before a yearly routine to show it in Coming Up
};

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

module.exports = { createSettings, DEFAULTS };
