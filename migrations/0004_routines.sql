-- Routines: a routine is an ordered list of timed steps, run one step at a time.
-- Every run is kept (one row per run, one row per step in it) for history and time insights.
-- Shared by everyone who signs in; a routine can belong to one person (owner) or to everyone (NULL).
CREATE TABLE IF NOT EXISTS routines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '☀️',
  color TEXT NOT NULL DEFAULT 'green',
  position REAL NOT NULL DEFAULT 0,
  -- What comes right before it, e.g. "After waking up".
  cue TEXT NOT NULL DEFAULT '',
  -- Start time HH:MM, or NULL for "any time".
  start_time TEXT,
  -- Days it is scheduled, as bits: 1 = Sunday, 2 = Monday, 4 = Tuesday ... 64 = Saturday. 0 = not scheduled.
  days_mask INTEGER NOT NULL DEFAULT 0 CHECK (days_mask BETWEEN 0 AND 127),
  remind INTEGER NOT NULL DEFAULT 1,
  -- Email of the person it is for, or NULL for everyone.
  owner TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS routine_steps (
  id TEXT PRIMARY KEY,
  routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '',
  duration_sec INTEGER NOT NULL DEFAULT 300 CHECK (duration_sec BETWEEN 0 AND 86400),
  notes TEXT NOT NULL DEFAULT '',
  position REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS routine_steps_routine ON routine_steps (routine_id, position);

-- One row per time a routine was played. routine_id is kept NULL if the routine is later deleted,
-- so history survives; routine_name/emoji are a copy taken at the time.
CREATE TABLE IF NOT EXISTS routine_runs (
  id TEXT PRIMARY KEY,
  routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL,
  routine_name TEXT NOT NULL,
  routine_emoji TEXT NOT NULL DEFAULT '',
  run_by TEXT,
  -- The person's local calendar day the run started on (YYYY-MM-DD).
  local_date TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  -- 'done' = every step checked off or skipped; 'partial' = stopped part way.
  status TEXT NOT NULL CHECK (status IN ('done', 'partial')),
  planned_sec INTEGER NOT NULL DEFAULT 0,
  actual_sec INTEGER NOT NULL DEFAULT 0,
  steps_done INTEGER NOT NULL DEFAULT 0,
  steps_skipped INTEGER NOT NULL DEFAULT 0,
  steps_total INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS routine_runs_date ON routine_runs (local_date);
CREATE INDEX IF NOT EXISTS routine_runs_routine ON routine_runs (routine_id, local_date);

CREATE TABLE IF NOT EXISTS routine_run_steps (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES routine_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES routine_steps(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '',
  -- Order the step was actually done in during this run.
  position INTEGER NOT NULL,
  planned_sec INTEGER NOT NULL DEFAULT 0,
  actual_sec INTEGER NOT NULL DEFAULT 0,
  outcome TEXT NOT NULL CHECK (outcome IN ('done', 'skipped', 'not_reached')),
  postponed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS routine_run_steps_run ON routine_run_steps (run_id, position);
CREATE INDEX IF NOT EXISTS routine_run_steps_step ON routine_run_steps (step_id);

-- Bumped on every change so open browsers know to reload.
CREATE TABLE IF NOT EXISTS routines_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  v INTEGER NOT NULL
);
INSERT OR IGNORE INTO routines_version (id, v) VALUES (1, 0);
