-- Tasks: saved filters, favorite labels, and projects inside other projects.
CREATE TABLE IF NOT EXISTS task_filters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  -- What it shows, as typed: "(overdue | today) & p1".
  query TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'gray',
  favorite INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0
);
ALTER TABLE task_labels ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
-- NULL, or the id of a project that's gone, means it isn't inside another one.
ALTER TABLE task_projects ADD COLUMN parent_id TEXT;
