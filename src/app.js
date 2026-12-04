// Builds the Express web app. Kept separate from server.js so tests can use it.
const path = require('node:path');
const express = require('express');
const { createAuth } = require('./auth');
const { createTaskStore } = require('./tasks');
const { createSettings } = require('./settings');
const { tasksRouter } = require('./routes/tasks');
const os = require('node:os');
const fs = require('node:fs');
const config = require('./config');
const { createBackups } = require('./backup');
const { createGymStore } = require('./gym');
const { gymRouter } = require('./routes/gym');
const { createDietStore } = require('./diet');
const { dietRouter } = require('./routes/diet');
const { createNotesStore } = require('./notes');
const { notesRouter } = require('./routes/notes');
const { createHabitStore } = require('./habits');
const { habitsRouter } = require('./routes/habits');
const { createSleepStore } = require('./sleep');
const { sleepRouter } = require('./routes/sleep');
const { todayISO } = require('./dates');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// Files anyone may load without being logged in (the login/setup pages need them).
const PUBLIC_FILES = new Set([
  '/login.html', '/setup.html', '/style.css', '/auth-page.js', '/theme.js', '/favicon.svg',
  '/apple-touch-icon.png', '/icon-512.png', '/manifest.webmanifest', // for "Add to Home Screen"
]);

function createApp(db, opts = {}) {
  const now = opts.now || (() => Date.now());
  const auth = opts.auth || createAuth(db, { now });
  const settings = createSettings(db);
  const store = createTaskStore(db, { now, settings });
  const gym = createGymStore(db, { now });
  const diet = createDietStore(db, { now, settings });
  const notes = createNotesStore(db, { now });
  const habits = createHabitStore(db, { now });
  const sleep = createSleepStore(db, { now });
  const backups = opts.backups || createBackups(db, { dir: config.BACKUP_DIR, keep: config.BACKUP_KEEP });
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Basic security headers.
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'",
    });
    next();
  });

  // Who is logged in (if anyone)?
  app.use((req, res, next) => {
    req.token = auth.tokenFrom(req);
    req.user = auth.getSessionUser(req.token);
    next();
  });

  // State-changing API calls must be JSON. Browsers can't send JSON cross-site without
  // permission, so together with SameSite=Strict cookies this blocks forged requests.
  app.use('/api', (req, res, next) => {
    const type = String(req.headers['content-type'] || '');
    if (req.method !== 'GET' && req.method !== 'HEAD' && !type.startsWith('application/json')) {
      return res.status(415).json({ error: 'Expected JSON' });
    }
    next();
  });

  // ---------- public routes ----------
  app.get('/login', (req, res) => {
    if (!auth.hasUser()) return res.redirect('/setup');
    if (req.user) return res.redirect('/');
    res.sendFile(path.join(PUBLIC_DIR, 'login.html'));
  });

  app.get('/setup', (req, res) => {
    if (auth.hasUser()) return res.redirect(req.user ? '/' : '/login');
    res.sendFile(path.join(PUBLIC_DIR, 'setup.html'));
  });

  app.post('/api/setup', (req, res) => {
    if (auth.hasUser()) return res.status(403).json({ error: 'An account already exists.' });
    const { username, password } = req.body || {};
    try {
      const id = auth.createUser(username, password);
      const token = auth.createSession(id);
      res.set('Set-Cookie', auth.cookieHeader(token, req));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/login', (req, res) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const wait = auth.lockedFor(key);
    if (wait) {
      const mins = Math.ceil(wait / 60000);
      return res.status(429).json({ error: `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.` });
    }
    const { username, password } = req.body || {};
    const user = auth.checkPassword(username, password);
    if (!user) {
      auth.recordFailure(key);
      return res.status(401).json({ error: 'Wrong username or password.' });
    }
    auth.recordSuccess(key);
    const token = auth.createSession(user.id);
    res.set('Set-Cookie', auth.cookieHeader(token, req));
    res.json({ ok: true });
  });

  app.post('/api/logout', (req, res) => {
    auth.deleteSession(req.token);
    res.set('Set-Cookie', auth.cookieHeader('', req));
    res.json({ ok: true });
  });

  // Static files that the login/setup pages need.
  app.use((req, res, next) => {
    if (req.method === 'GET' && PUBLIC_FILES.has(req.path)) {
      return res.sendFile(path.join(PUBLIC_DIR, req.path));
    }
    next();
  });

  // ---------- everything below requires login ----------
  app.use((req, res, next) => {
    if (req.user) return next();
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Not logged in' });
    res.redirect(auth.hasUser() ? '/login' : '/setup');
  });

  app.get('/api/me', (req, res) => res.json({ username: req.user.username }));

  app.post('/api/password', (req, res) => {
    const { current, next: newPassword } = req.body || {};
    if (!auth.checkPassword(req.user.username, current)) {
      return res.status(400).json({ error: 'Current password is wrong.' });
    }
    try {
      auth.setPassword(req.user.id, newPassword);
      auth.deleteOtherSessions(req.user.id, req.token); // log out other devices
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.use('/api', tasksRouter({ store, settings, now, sleep }));
  app.use('/api/gym', gymRouter({ gym, now }));
  app.use('/api/diet', dietRouter({ diet, now }));
  app.use('/api/notes', notesRouter({ notes, now }));
  app.use('/api/habits', habitsRouter({ habits, now }));
  app.use('/api/sleep', sleepRouter({ sleep, now }));

  // ---------- backups ----------
  app.get('/api/backup/status', (req, res) => {
    res.json({ keep: config.BACKUP_KEEP, backups: backups.list() });
  });

  // Download a fresh, complete copy of the database (works from the phone too).
  app.get('/api/backup', (req, res, next) => {
    const date = todayISO(now());
    const file = `${os.tmpdir()}/todo-download-${process.pid}-${Date.now()}.db`;
    try {
      backups.snapshot(file);
    } catch (err) {
      return next(err);
    }
    res.download(file, `todo-backup-${date}.db`, () => fs.rm(file, { force: true }, () => {}));
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  app.use(express.static(PUBLIC_DIR, { index: 'index.html' }));

  app.use((err, req, res, next) => {
    if (!err.expose && err.type !== 'entity.parse.failed') console.error(err);
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad JSON' });
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Something went wrong' });
  });

  app.locals.auth = auth;
  app.locals.backups = backups;
  return app;
}

module.exports = { createApp };
