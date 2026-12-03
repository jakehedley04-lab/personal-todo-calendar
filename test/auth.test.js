// Stage 1 tests: account setup, login, sessions, rate limiting, logout.
// Run with:  npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createAuth } = require('../src/auth');
const { createApp } = require('../src/app');

let server, base, db, clock;

before(async () => {
  db = openDb(':memory:');
  clock = { t: Date.now() };
  const auth = createAuth(db, { now: () => clock.t });
  const app = createApp(db, { auth });
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); });

const post = (path, body, cookie) => fetch(base + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: JSON.stringify(body),
  redirect: 'manual',
});
const get = (path, cookie) => fetch(base + path, { headers: cookie ? { Cookie: cookie } : {}, redirect: 'manual' });
const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];

let cookie;

test('before setup, pages redirect to /setup and APIs say 401', async () => {
  assert.equal((await get('/')).headers.get('location'), '/setup');
  assert.equal((await get('/login')).headers.get('location'), '/setup');
  assert.equal((await get('/api/me')).status, 401);
});

test('setup rejects weak passwords', async () => {
  const res = await post('/api/setup', { username: 'jake', password: 'short' });
  assert.equal(res.status, 400);
});

test('setup creates the account and logs in with a safe cookie', async () => {
  const res = await post('/api/setup', { username: 'jake', password: 'correct horse' });
  assert.equal(res.status, 200);
  const sc = res.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/);
  assert.match(sc, /SameSite=Strict/);
  assert.match(sc, /Max-Age=7776000/); // 90 days
  cookie = cookieOf(res);
  const me = await (await get('/api/me', cookie)).json();
  assert.equal(me.username, 'jake');
});

test('password is hashed, not stored in plain text', () => {
  const row = db.prepare('SELECT password_hash FROM users').get();
  assert.notEqual(row.password_hash, 'correct horse');
  assert.match(row.password_hash, /^\$2[aby]\$12\$/);
});

test('setup cannot be run a second time', async () => {
  const res = await post('/api/setup', { username: 'evil', password: 'password123' });
  assert.equal(res.status, 403);
  assert.equal((await get('/setup')).headers.get('location'), '/login');
});

test('home page requires login', async () => {
  assert.equal((await get('/')).headers.get('location'), '/login');
  assert.equal((await get('/index.html')).headers.get('location'), '/login');
  assert.equal((await get('/app.js')).headers.get('location'), '/login');
  assert.equal((await get('/', cookie)).status, 200);
  assert.equal((await get('/login.html')).status, 200); // login page itself is public
});

test('non-JSON POSTs are refused', async () => {
  const res = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'username=jake&password=x',
  });
  assert.equal(res.status, 415);
});

test('wrong password is rejected, right one works (username case-insensitive)', async () => {
  assert.equal((await post('/api/login', { username: 'jake', password: 'nope nope' })).status, 401);
  assert.equal((await post('/api/login', { username: 'nobody', password: 'nope nope' })).status, 401);
  const ok = await post('/api/login', { username: 'JAKE', password: 'correct horse' });
  assert.equal(ok.status, 200);
});

test('locks after 5 failed attempts, unlocks after 5 minutes', async () => {
  for (let i = 0; i < 5; i++) {
    assert.equal((await post('/api/login', { username: 'jake', password: 'wrong' + i })).status, 401);
  }
  const locked = await post('/api/login', { username: 'jake', password: 'correct horse' });
  assert.equal(locked.status, 429);
  clock.t += 5 * 60_000 + 1000;
  assert.equal((await post('/api/login', { username: 'jake', password: 'correct horse' })).status, 200);
});

test('session expires after 90 days of no use, and is extended by use', async () => {
  const login = await post('/api/login', { username: 'jake', password: 'correct horse' });
  const c = cookieOf(login);
  clock.t += 60 * 86400_000; // 60 days later, still valid - and use refreshes it
  assert.equal((await get('/api/me', c)).status, 200);
  clock.t += 60 * 86400_000; // 120 days after login but only 60 since last use
  assert.equal((await get('/api/me', c)).status, 200);
  clock.t += 91 * 86400_000; // unused for 91 days
  assert.equal((await get('/api/me', c)).status, 401);
});

test('change password logs out other devices but keeps this one', async () => {
  const a = cookieOf(await post('/api/login', { username: 'jake', password: 'correct horse' }));
  const b = cookieOf(await post('/api/login', { username: 'jake', password: 'correct horse' }));
  assert.equal((await post('/api/password', { current: 'wrong', next: 'new password' }, a)).status, 400);
  assert.equal((await post('/api/password', { current: 'correct horse', next: 'new password' }, a)).status, 200);
  assert.equal((await get('/api/me', a)).status, 200);
  assert.equal((await get('/api/me', b)).status, 401);
  assert.equal((await post('/api/login', { username: 'jake', password: 'new password' })).status, 200);
  cookie = a;
});

test('logout ends the session', async () => {
  const res = await post('/api/logout', {}, cookie);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await get('/api/me', cookie)).status, 401);
});
