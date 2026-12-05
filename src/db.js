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
  // 3: Stage 3 - routines. Repeats are stored as rules; ticks are stored per date.
  `
  CREATE TABLE routine_rules (
    task_id        INTEGER PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
    mode           TEXT NOT NULL CHECK (mode IN ('fixed', 'flexible')),
    frequency      TEXT CHECK (frequency IN ('daily', 'weekdays', 'every_n_weeks', 'monthly_dates', 'yearly')),
    weekdays       TEXT NOT NULL DEFAULT '[]',  -- JSON list, 0 = Monday ... 6 = Sunday
    interval_weeks INTEGER,
    month_dates    TEXT NOT NULL DEFAULT '[]',  -- JSON list of 1-31
    year_month     INTEGER,
    year_day       INTEGER,
    times_per_week INTEGER,
    start_date     TEXT NOT NULL,
    end_date       TEXT
  );
  CREATE TABLE routine_completions (
    task_id      INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    date         TEXT NOT NULL,
    completed_at TEXT NOT NULL,
    PRIMARY KEY (task_id, date)
  );
  CREATE INDEX routine_completions_date ON routine_completions(date);
  `,
  // 4: event categories (birthday, anniversary, holiday, concert, event).
  // A specific task with a category is a one-off event; a yearly routine with one is a yearly date.
  `
  ALTER TABLE tasks ADD COLUMN category TEXT;
  `,
  // 5: Stage 6 - remembers which day's evening/morning prompt has been shown (works across devices)
  `
  CREATE TABLE prompt_log (
    date        TEXT NOT NULL,
    prompt_type TEXT NOT NULL CHECK (prompt_type IN ('evening', 'morning')),
    shown_at    TEXT NOT NULL,
    PRIMARY KEY (date, prompt_type)
  );
  `,
  // 6: gym tracker - exercises, logged sets, body weight, goals. Weights are stored in kg.
  `
  CREATE TABLE exercises (
    id            INTEGER PRIMARY KEY,
    name          TEXT NOT NULL,
    kind          TEXT NOT NULL CHECK (kind IN ('weights', 'dumbbell', 'bodyweight', 'cardio', 'timed')),
    separate_arms INTEGER NOT NULL DEFAULT 0,   -- dumbbells: log left and right arm separately
    position      INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL
  );
  CREATE TABLE workout_sets (
    id           INTEGER PRIMARY KEY,
    exercise_id  INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    date         TEXT NOT NULL,
    set_no       INTEGER NOT NULL,
    weight_kg    REAL,      -- per dumbbell / per arm for dumbbells; added weight for bodyweight
    reps         INTEGER,
    duration_sec INTEGER,   -- cardio and timed holds
    distance_km  REAL,
    speed        REAL,
    incline      REAL,
    calories     INTEGER,
    side         TEXT,      -- dumbbells: 'left' / 'right' / NULL = both
    created_at   TEXT NOT NULL
  );
  CREATE INDEX workout_sets_date ON workout_sets(date);
  CREATE INDEX workout_sets_exercise ON workout_sets(exercise_id, date);
  CREATE TABLE body_weights (
    date      TEXT PRIMARY KEY,
    weight_kg REAL NOT NULL
  );
  CREATE TABLE fitness_goals (
    id           INTEGER PRIMARY KEY,
    kind         TEXT NOT NULL CHECK (kind IN ('body_weight', 'exercise')),
    exercise_id  INTEGER REFERENCES exercises(id) ON DELETE CASCADE,
    start_value  REAL NOT NULL,
    target_value REAL NOT NULL,
    created_at   TEXT NOT NULL
  );
  `,
  // 7: diet tracker - foods (every day or one day) with macros, what was eaten, water
  `
  CREATE TABLE foods (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    everyday   INTEGER NOT NULL,   -- 1 = on the list every day, 0 = just one day
    start_date TEXT NOT NULL,      -- every day: first day on the list; one day: that day
    end_date   TEXT,               -- every day: last day on the list (NULL = still on it)
    calories   REAL, protein REAL, carbs REAL, fat REAL, sat_fat REAL, fibre REAL,
    position   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX foods_dates ON foods(start_date, end_date);
  CREATE TABLE food_log (
    food_id  INTEGER NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
    date     TEXT NOT NULL,
    eaten_at TEXT NOT NULL,
    PRIMARY KEY (food_id, date)
  );
  CREATE TABLE water_log (
    date    TEXT PRIMARY KEY,
    glasses INTEGER NOT NULL
  );
  `,
  // 8: quick notes, filed by date
  `
  CREATE TABLE notes (
    id         INTEGER PRIMARY KEY,
    body       TEXT NOT NULL,
    date       TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX notes_date ON notes(date);
  `,
  // 9: gym workouts - a named set of exercises (e.g. Leg day) to log together
  `
  CREATE TABLE workouts (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    emoji      TEXT NOT NULL DEFAULT '🏋️',
    position   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE workout_exercises (
    workout_id  INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
    exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    PRIMARY KEY (workout_id, exercise_id)
  );
  `,
  // 10: habit tracker
  `
  CREATE TABLE habits (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    emoji      TEXT NOT NULL DEFAULT '✅',
    position   INTEGER NOT NULL DEFAULT 0,
    start_date TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE habit_log (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    date     TEXT NOT NULL,
    PRIMARY KEY (habit_id, date)
  );
  `,
  // 11: sleep tracker and dream journal (filed under the morning you woke up)
  `
  CREATE TABLE sleep_log (
    date       TEXT PRIMARY KEY,
    bedtime    TEXT,
    wake_time  TEXT,
    minutes    INTEGER,
    feeling    INTEGER,
    dream      TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  `,
  // 12: banners on Today you closed (or acted on) for a day, so they stay gone on every device
  `
  CREATE TABLE banner_dismissed (
    date         TEXT NOT NULL,
    kind         TEXT NOT NULL CHECK (kind IN ('sleep', 'carry', 'overdue')),
    dismissed_at TEXT NOT NULL,
    PRIMARY KEY (date, kind)
  );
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
