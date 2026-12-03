// Central place for settings that might change between machines.
// Override any of these with environment variables if needed.
const path = require('node:path');

module.exports = {
  // Port the website runs on. Open http://<pc-name>:3000 from your phone.
  PORT: Number(process.env.PORT) || 3000,
  // 0.0.0.0 = reachable from other devices (your phone via Tailscale).
  HOST: process.env.HOST || '0.0.0.0',
  // The single SQLite database file. Back this file up!
  DB_PATH: process.env.DB_PATH || path.join(__dirname, '..', 'data', 'todo.db'),
  TIMEZONE: 'Europe/London',
  SESSION_DAYS: 90,
  LOGIN_MAX_FAILS: 5,
  LOGIN_LOCK_MINUTES: 5,
};
