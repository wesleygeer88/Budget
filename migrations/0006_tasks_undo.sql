-- Deleting in Tasks can be undone: what's deleted is marked with the delete it went in, never erased.
CREATE TABLE IF NOT EXISTS task_deletions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('task', 'section', 'project')),
  -- What was deleted, as it was called then.
  name TEXT NOT NULL,
  deleted_by TEXT,
  deleted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS task_deletions_at ON task_deletions (deleted_at);
-- NULL = not deleted.
ALTER TABLE tasks ADD COLUMN deletion_id TEXT;
ALTER TABLE task_sections ADD COLUMN deletion_id TEXT;
ALTER TABLE task_projects ADD COLUMN deletion_id TEXT;
CREATE INDEX IF NOT EXISTS tasks_deletion ON tasks (deletion_id);

-- Completing a repeating task opens its checked-off sub-tasks again for next time. Undo needs to know which,
-- and when they were checked off: [["id", "completed_at"], ...]
ALTER TABLE task_completions ADD COLUMN reopened TEXT NOT NULL DEFAULT '[]';
