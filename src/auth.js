// Login, account creation, sessions and rate limiting.
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const config = require('./config');

const COOKIE_NAME = 'sid';
const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD = 8;

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function validateCredentials(username, password) {
  if (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{1,40}$/.test(username.trim())) {
    return 'Username must be 1-40 letters, numbers, dots, dashes or underscores.';
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    return `Password must be at least ${MIN_PASSWORD} characters.`;
  }
  if (password.length > 72) return 'Password must be 72 characters or fewer.';
  return null;
}

let _dummy;
const dummyHash = () => (_dummy ||= bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS));

function createAuth(db, { now = () => Date.now() } = {}) {
  // ---- users ----
  const hasUser = () => !!db.prepare('SELECT 1 FROM users LIMIT 1').get();

  function createUser(username, password) {
    const problem = validateCredentials(username, password);
    if (problem) throw new Error(problem);
    const hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
    const r = db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username.trim(), hash);
    return Number(r.lastInsertRowid);
  }

  function setPassword(userId, password) {
    const problem = validateCredentials('x', password);
    if (problem) throw new Error(problem);
    const hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
  }

  function checkPassword(username, password) {
    const user = db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?').get(String(username || '').trim());
    // Compare against a dummy hash when the user doesn't exist so timing doesn't leak usernames.
    const hash = user ? user.password_hash : dummyHash();
    const ok = bcrypt.compareSync(String(password || ''), hash);
    return ok && user ? { id: user.id, username: user.username } : null;
  }

  // ---- sessions ----
  function createSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = now();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(sha256(token), userId, t, t + config.SESSION_DAYS * 86400_000);
    return token;
  }

  function getSessionUser(token) {
    if (!token) return null;
    const row = db.prepare(
      `SELECT u.id, u.username, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
    ).get(sha256(token));
    if (!row) return null;
    if (row.expires_at < now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
      return null;
    }
    // Sliding expiry: using the site keeps you logged in. Only write once a day.
    const fresh = now() + config.SESSION_DAYS * 86400_000;
    if (fresh - row.expires_at > 86400_000) {
      db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(fresh, sha256(token));
    }
    return { id: row.id, username: row.username };
  }

  function deleteSession(token) {
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }

  function deleteOtherSessions(userId, keepToken) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, sha256(keepToken || ''));
  }

  function purgeExpired() {
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
  }

  // ---- rate limiting (in memory; resets if the server restarts) ----
  // Keyed by IP address. After LOGIN_MAX_FAILS failures, locked for LOGIN_LOCK_MINUTES.
  const attempts = new Map();
  function lockedFor(key) {
    const a = attempts.get(key);
    if (!a || !a.lockedUntil) return 0;
    const left = a.lockedUntil - now();
    if (left <= 0) { attempts.delete(key); return 0; }
    return left;
  }
  function recordFailure(key) {
    const a = attempts.get(key) || { fails: 0, lockedUntil: 0 };
    a.fails += 1;
    if (a.fails >= config.LOGIN_MAX_FAILS) {
      a.lockedUntil = now() + config.LOGIN_LOCK_MINUTES * 60_000;
      a.fails = 0;
    }
    attempts.set(key, a);
  }
  const recordSuccess = (key) => attempts.delete(key);

  function cookieHeader(token, req) {
    const parts = [
      `${COOKIE_NAME}=${token}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Strict',
      `Max-Age=${token ? config.SESSION_DAYS * 86400 : 0}`,
    ];
    // Only mark Secure when actually served over HTTPS, otherwise the phone would drop the cookie.
    if (req && req.secure) parts.push('Secure');
    return parts.join('; ');
  }

  const tokenFrom = (req) => parseCookies(req.headers.cookie)[COOKIE_NAME];

  return {
    hasUser, createUser, setPassword, checkPassword,
    createSession, getSessionUser, deleteSession, deleteOtherSessions, purgeExpired,
    lockedFor, recordFailure, recordSuccess,
    cookieHeader, tokenFrom,
  };
}

module.exports = { createAuth, validateCredentials, parseCookies, COOKIE_NAME };
