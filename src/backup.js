// Automatic daily backups of the database, plus one-off copies for downloading.
// Each backup is a complete, consistent copy made with SQLite's VACUUM INTO, so it's
// safe to take while the app is running.
const fs = require('node:fs');
const path = require('node:path');

const NAME = /^todo-(\d{4}-\d{2}-\d{2})\.db$/;

function createBackups(db, { dir, keep = 14 }) {
  /** Write a full copy of the database to `file`. */
  function snapshot(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.rmSync(tmp, { force: true });
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    fs.renameSync(tmp, file); // only appears once complete
    return file;
  }

  /** Make today's backup if there isn't one yet, then delete the oldest beyond `keep`. */
  function runDaily(date) {
    const file = path.join(dir, `todo-${date}.db`);
    let made = null;
    if (!fs.existsSync(file)) made = snapshot(file);
    prune();
    return made;
  }

  function prune() {
    const old = list().slice(keep);
    for (const b of old) fs.rmSync(path.join(dir, b.file), { force: true });
  }

  /** Backups, newest first: [{ file, date, bytes }] */
  function list() {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .map((f) => ({ f, m: NAME.exec(f) }))
      .filter((x) => x.m)
      .map((x) => ({ file: x.f, date: x.m[1], bytes: fs.statSync(path.join(dir, x.f)).size }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  return { snapshot, runDaily, prune, list, dir };
}

module.exports = { createBackups };
