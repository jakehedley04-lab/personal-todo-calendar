// Starts the website. Run with:  npm start   (or double-click start.bat on Windows)
const os = require('node:os');
const config = require('./config');
const { openDb } = require('./db');
const { createApp } = require('./app');

// Make all date maths use UK time regardless of the PC's own setting.
process.env.TZ = config.TIMEZONE;

const db = openDb(config.DB_PATH);
const app = createApp(db);
app.locals.auth.purgeExpired();
setInterval(() => app.locals.auth.purgeExpired(), 6 * 3600_000).unref();

const server = app.listen(config.PORT, config.HOST, () => {
  console.log('');
  console.log('  To-do calendar is running.');
  console.log(`  On this PC:      http://localhost:${config.PORT}`);
  console.log(`  From your phone: http://${os.hostname().toLowerCase()}:${config.PORT}  (via Tailscale)`);
  console.log(`  Database file:   ${config.DB_PATH}`);
  console.log('  Keep this window open. Press Ctrl+C to stop.');
  console.log('');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.PORT} is already in use - is the app already running in another window?`);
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
