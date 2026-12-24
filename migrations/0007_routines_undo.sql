-- Deleting in Routines can be undone: what's deleted is marked with when, never erased. NULL = not deleted.
-- A deleted routine keeps its steps and its history, so bringing it back brings everything back.
ALTER TABLE routines ADD COLUMN deleted_at TEXT;
ALTER TABLE routine_steps ADD COLUMN deleted_at TEXT;
ALTER TABLE routine_runs ADD COLUMN deleted_at TEXT;
