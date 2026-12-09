-- Tasks: projects with sections, tasks with sub-tasks, labels, and a completion log.
-- Inbox tasks have project_id NULL. Shared by everyone who signs in.
CREATE TABLE IF NOT EXISTS task_projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'gray',
  position REAL NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS task_sections (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  name TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE IF NOT EXISTS task_labels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'gray',
  position REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  project_id TEXT,
  section_id TEXT,
  parent_id TEXT,
  position REAL NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 4,
  due_date TEXT,
  due_time TEXT,
  due_string TEXT,
  recurrence TEXT,
  labels TEXT NOT NULL DEFAULT '[]',
  assignee TEXT,
  completed_at TEXT,
  created_by TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS tasks_open ON tasks (completed_at, project_id);
CREATE INDEX IF NOT EXISTS tasks_parent ON tasks (parent_id);
-- One row per completion (recurring tasks complete many times). Holds what undo needs.
CREATE TABLE IF NOT EXISTS task_completions (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  content TEXT NOT NULL,
  project_id TEXT,
  completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  completed_by TEXT,
  prev_due_date TEXT,
  prev_due_time TEXT,
  closed_ids TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS task_completions_at ON task_completions (completed_at);
-- Display names for the people who use the app (for assigning tasks).
CREATE TABLE IF NOT EXISTS app_people (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
-- Bumped on every change so open browsers know to reload.
CREATE TABLE IF NOT EXISTS tasks_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  v INTEGER NOT NULL
);
INSERT OR IGNORE INTO tasks_version (id, v) VALUES (1, 0);
