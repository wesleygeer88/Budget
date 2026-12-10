-- House: where things are, facts about the house, maintenance, repairs and projects,
-- the people who work on the house, and the companies that serve it.
-- Every thing is its own row; links are foreign keys. Shared by everyone who signs in.

-- Places form a tree: a room or outside area at the top, spots (closet, shelf, bin) inside.
CREATE TABLE IF NOT EXISTS house_places (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES house_places(id) ON DELETE SET NULL,
  -- 'room' and 'outside' sit at the top; 'spot' is anything inside another place (closet, shelf, bin, drawer).
  kind TEXT NOT NULL DEFAULT 'room' CHECK (kind IN ('room', 'outside', 'spot')),
  notes TEXT NOT NULL DEFAULT '',
  position REAL NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS house_places_parent ON house_places (parent_id, position);

CREATE TABLE IF NOT EXISTS house_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS house_categories_name ON house_categories (name COLLATE NOCASE);
INSERT OR IGNORE INTO house_categories (id, name, position) VALUES
  ('cat-tools', 'Tools', 1),
  ('cat-yard', 'Yard and garden', 2),
  ('cat-valuables', 'Valuables', 3),
  ('cat-kitchen', 'Kitchen', 4),
  ('cat-clothes', 'Clothes', 5),
  ('cat-decor', 'Decor', 6),
  ('cat-storage', 'Storage bins', 7),
  ('cat-appliances', 'Appliances', 8),
  ('cat-other', 'Other', 9);

-- One row per thing. A storage bin is an item too; what's inside it points at the bin with in_item_id.
CREATE TABLE IF NOT EXISTS house_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  place_id TEXT REFERENCES house_places(id) ON DELETE SET NULL,
  in_item_id TEXT REFERENCES house_items(id) ON DELETE SET NULL,
  category_id TEXT REFERENCES house_categories(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  notes TEXT NOT NULL DEFAULT '',
  -- The Budget purchase this came from, if any.
  budget_txn_id TEXT REFERENCES budget_txns(id) ON DELETE SET NULL,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS house_items_place ON house_items (place_id);
CREATE INDEX IF NOT EXISTS house_items_in ON house_items (in_item_id);
CREATE INDEX IF NOT EXISTS house_items_category ON house_items (category_id);
CREATE INDEX IF NOT EXISTS house_items_txn ON house_items (budget_txn_id);

-- Facts: "Socket size: 10 mm", "Furnace filter: 16x25x1", "Water main: behind the basement stairs".
-- A fact can be about an item, a place, or the house in general (both NULL).
CREATE TABLE IF NOT EXISTS house_facts (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL DEFAULT 'other' CHECK (topic IN ('filter', 'shutoff', 'size', 'other')),
  label TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '',
  item_id TEXT REFERENCES house_items(id) ON DELETE CASCADE,
  place_id TEXT REFERENCES house_places(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  position REAL NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS house_facts_item ON house_facts (item_id);
CREATE INDEX IF NOT EXISTS house_facts_place ON house_facts (place_id);

-- Recurring upkeep. The schedule and reminders live on a repeating task in the Tasks section
-- (task_id); completions of that task are the done log.
CREATE TABLE IF NOT EXISTS house_maintenance (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  item_id TEXT REFERENCES house_items(id) ON DELETE SET NULL,
  place_id TEXT REFERENCES house_places(id) ON DELETE SET NULL,
  -- For seasonal checklists; NULL = all year.
  season TEXT CHECK (season IN ('spring', 'summer', 'fall', 'winter')),
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  position REAL NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS house_maintenance_task ON house_maintenance (task_id);

-- Contractors and service people.
CREATE TABLE IF NOT EXISTS house_contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  trade TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  -- 1 = would hire again, 0 = would not, NULL = not sure yet.
  hire_again INTEGER CHECK (hire_again IN (0, 1)),
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Repairs (something broke and got fixed) and projects (improvements).
CREATE TABLE IF NOT EXISTS house_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('repair', 'project')),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('idea', 'planned', 'in_progress', 'done')),
  item_id TEXT REFERENCES house_items(id) ON DELETE SET NULL,
  place_id TEXT REFERENCES house_places(id) ON DELETE SET NULL,
  contact_id TEXT REFERENCES house_contacts(id) ON DELETE SET NULL,
  started_on TEXT,
  done_on TEXT,
  -- What it should cost (a plan or quote). Actual cost comes from the linked Budget transactions.
  budget_cents INTEGER,
  -- Warranty on the work, if any.
  warranty_until TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS house_jobs_item ON house_jobs (item_id);
CREATE INDEX IF NOT EXISTS house_jobs_contact ON house_jobs (contact_id);

-- Budget transactions that paid for a job (one row per link).
CREATE TABLE IF NOT EXISTS house_job_txns (
  job_id TEXT NOT NULL REFERENCES house_jobs(id) ON DELETE CASCADE,
  txn_id TEXT NOT NULL REFERENCES budget_txns(id) ON DELETE CASCADE,
  PRIMARY KEY (job_id, txn_id)
);
CREATE INDEX IF NOT EXISTS house_job_txns_txn ON house_job_txns (txn_id);

-- Utility and service companies, tied to the Budget category their bills are logged under.
CREATE TABLE IF NOT EXISTS house_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  service TEXT NOT NULL DEFAULT 'other' CHECK (service IN ('power', 'gas', 'water', 'trash', 'internet', 'phone', 'insurance', 'other')),
  account_number TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  budget_category_id TEXT REFERENCES budget_categories(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Bumped on every change so open browsers know to reload.
CREATE TABLE IF NOT EXISTS house_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  v INTEGER NOT NULL
);
INSERT OR IGNORE INTO house_version (id, v) VALUES (1, 0);
