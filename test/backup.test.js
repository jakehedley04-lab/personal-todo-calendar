// Stage 7 tests: automatic daily backups and backup download.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openDb } = require('../src/db');
const { createBackups } = require('../src/backup');
const { createApp } = require('../src/app');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-backup-test-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('daily backup is a complete, readable copy; only one per day', () => {
  const db = openDb(':memory:');
  db.prepare(`INSERT INTO tasks (type, title, due_date, notes, created_at) VALUES ('specific', 'Keep me', '2026-12-04', '', 'x')`).run();
  const b = createBackups(db, { dir: path.join(dir, 'a'), keep: 3 });
  const file = b.runDaily('2026-12-04');
  assert.ok(file && fs.existsSync(file));
  assert.equal(b.runDaily('2026-12-04'), null); // already done today
  const copy = new DatabaseSync(file);
  assert.equal(copy.prepare('SELECT title FROM tasks').get().title, 'Keep me');
  copy.close();
  db.close();
});

test('only the newest N backups are kept', () => {
  const db = openDb(':memory:');
  const b = createBackups(db, { dir: path.join(dir, 'b'), keep: 3 });
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) b.runDaily(d);
  assert.deepEqual(b.list().map((x) => x.date), ['2026-12-05', '2026-12-04', '2026-12-03']);
  // unrelated files are left alone
  fs.writeFileSync(path.join(dir, 'b', 'my-notes.txt'), 'hi');
  b.prune();
  assert.ok(fs.existsSync(path.join(dir, 'b', 'my-notes.txt')));
  db.close();
});

test('backup download needs login and returns a SQLite file', async () => {
  const db = openDb(':memory:');
  const app = createApp(db, { backups: createBackups(db, { dir: path.join(dir, 'c') }) });
  let server;
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + '/api/backup')).status, 401);
    const setup = await fetch(base + '/api/setup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'jake', password: 'correct horse' }),
    });
    const cookie = setup.headers.get('set-cookie').split(';')[0];
    const res = await fetch(base + '/api/backup', { headers: { Cookie: cookie } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition'), /todo-backup-\d{4}-\d{2}-\d{2}\.db/);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(bytes.subarray(0, 15).toString(), 'SQLite format 3');
    const status = await (await fetch(base + '/api/backup/status', { headers: { Cookie: cookie } })).json();
    assert.equal(status.keep, 14);
    assert.deepEqual(status.backups, []);
  } finally {
    server.close();
    db.close();
  }
});
