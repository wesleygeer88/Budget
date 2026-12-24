-- Tasks: how each person likes to see a list (board or list, grouping, sorting), and deadlines.
CREATE TABLE IF NOT EXISTS task_views (
  who TEXT NOT NULL,
  -- "inbox", "today", "project:<id>", "filter:<id>", …
  view TEXT NOT NULL,
  options TEXT NOT NULL,
  PRIMARY KEY (who, view)
);
-- The day something has to be done by; due_date is the day you plan to do it.
ALTER TABLE tasks ADD COLUMN deadline TEXT;
