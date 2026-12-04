// Starts the website. Run with:  npm start   (or double-click start.bat on Windows)
const os = require('node:os');
const fs = require('node:fs');
const util = require('node:util');
const config = require('./config');
const { openDb } = require('./db');
const { createApp } = require('./app');
const { todayISO } = require('./dates');

// Make all date maths use UK time regardless of the PC's own setting.
process.env.TZ = config.TIMEZONE;

// --log-file=path: also write messages to a file (used when it runs in the background
// from the automatic start, where there's no window to see them in).
const logArg = process.argv.find((a) => a.startsWith('--log-file='));
if (logArg) {
  const logPath = logArg.slice('--log-file='.length);
  fs.mkdirSync(require('node:path').dirname(logPath), { recursive: true });
  try { // keep the log small: start a fresh one past 2 MB
    if (fs.statSync(logPath).size > 2 * 1024 * 1024) fs.renameSync(logPath, logPath + '.old');
  } catch { /* no log yet */ }
  const stream = fs.createWriteStream(logPath, { flags: 'a' });
  for (const level of ['log', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      stream.write(`[${new Date().toISOString()}] ${util.format(...args)}\n`);
      original(...args);
    };
  }
}
process.on('uncaughtException', (err) => { console.error('Crashed:', err); process.exit(1); });

const db = openDb(config.DB_PATH);
const app = createApp(db);
app.locals.auth.purgeExpired();
setInterval(() => app.locals.auth.purgeExpired(), 6 * 3600_000).unref();

// Daily backup: one when the app starts (if today's is missing), then checked every hour.
function dailyBackup() {
  try {
    const made = app.locals.backups.runDaily(todayISO());
    if (made) console.log(`Backup saved: ${made}`);
  } catch (err) {
    console.error('Backup failed:', err.message);
  }
}
dailyBackup();
setInterval(dailyBackup, 3600_000).unref();

const server = app.listen(config.PORT, config.HOST, () => {
  console.log('');
  console.log('  To-do calendar is running.');
  console.log(`  On this PC:      http://localhost:${config.PORT}`);
  console.log(`  From your phone: http://${os.hostname().toLowerCase()}:${config.PORT}  (via Tailscale)`);
  console.log(`  Database file:   ${config.DB_PATH}`);
  console.log(`  Backups:         ${config.BACKUP_DIR}`);
  if (!logArg) console.log('  Keep this window open. Press Ctrl+C to stop.');
  console.log('');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.PORT} is already in use. The app is probably already running:`);
    console.error('either in another window, or in the background (automatic start).');
    console.error(`Open http://localhost:${config.PORT} to check.`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

function shutdown() {
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
