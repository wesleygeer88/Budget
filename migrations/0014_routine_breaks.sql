-- Routines: steps that follow each other by themselves, reminders ahead of time, and days off.

-- 1 = when a step's time is up the next one starts by itself; 0 = only after Done.
ALTER TABLE routines ADD COLUMN auto_next INTEGER NOT NULL DEFAULT 0;
-- How many minutes before the start time the reminder comes.
ALTER TABLE routines ADD COLUMN remind_before INTEGER NOT NULL DEFAULT 0;

-- Days one person isn't doing a routine: a skipped day, or a vacation. They don't break a streak or count as missed.
CREATE TABLE IF NOT EXISTS routine_breaks (
  id TEXT PRIMARY KEY,
  routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  -- Whose days off (the signed-in email).
  who TEXT,
  -- First and last day off, YYYY-MM-DD.
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  -- Deleted (a break that was undone) is marked with when, like everywhere in Routines.
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS routine_breaks_routine ON routine_breaks (routine_id, from_date);
