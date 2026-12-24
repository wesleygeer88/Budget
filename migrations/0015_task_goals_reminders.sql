-- Tasks: how many to finish a day and a week, and reminders. Both are personal.

-- One row per person who changed something; without one the defaults below count.
CREATE TABLE IF NOT EXISTS task_settings (
  who TEXT PRIMARY KEY,
  -- 0 = no goal.
  daily_goal INTEGER NOT NULL DEFAULT 5,
  weekly_goal INTEGER NOT NULL DEFAULT 25,
  -- Days that don't break a streak, a bit per day: 1 = Sunday ... 64 = Saturday. Weekends to begin with.
  days_off INTEGER NOT NULL DEFAULT 65,
  -- Every task with a time reminds this many minutes before it; null = no.
  remind_before INTEGER DEFAULT 0
);

-- Reminders someone put on a task: so many minutes before its time, or at a day and time of their own.
CREATE TABLE IF NOT EXISTS task_reminders (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  who TEXT NOT NULL DEFAULT '',
  minutes INTEGER,
  -- YYYY-MM-DDTHH:MM on their own clock.
  at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS task_reminders_who ON task_reminders (who, task_id);
CREATE INDEX IF NOT EXISTS task_completions_by ON task_completions (completed_by, completed_at);
