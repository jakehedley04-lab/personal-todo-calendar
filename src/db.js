// Opens the SQLite database and keeps its tables up to date.
// Uses Node's built-in SQLite (node:sqlite) so nothing needs compiling on Windows.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// Each entry is one schema change. Never edit an old entry once released;
// add a new one to the end instead. The DB remembers how many it has applied.
const MIGRATIONS = [
  // 1: Stage 1 - users, login sessions, settings
  `
  CREATE TABLE users (
    id            INTEGER PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  INTEGER NOT NULL,
    expires_at  INTEGER NOT NULL
  );
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // 2: Stage 2 - tasks (specific tasks now; routines, goals and steps use the same table later)
  `
  CREATE TABLE tasks (
    id                 INTEGER PRIMARY KEY,
    type               TEXT NOT NULL CHECK (type IN ('specific', 'routine', 'goal', 'step')),
    title              TEXT NOT NULL,
    parent_goal_id     INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
    due_date           TEXT,     -- YYYY-MM-DD (specific tasks and goal steps)
    deadline           TEXT,     -- YYYY-MM-DD (goals)
    remind_days_before INTEGER,  -- NULL = no early reminder
    notes              TEXT NOT NULL DEFAULT '',
    created_at         TEXT NOT NULL,
    completed_at       TEXT      -- NULL = not done
  );
  CREATE INDEX tasks_type_due ON tasks(type, due_date);
  CREATE INDEX tasks_parent ON tasks(parent_goal_id);
  `,
];

function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

module.exports = { openDb };
