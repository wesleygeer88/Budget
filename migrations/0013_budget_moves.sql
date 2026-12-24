-- Money moved from one savings bank (or goal) to another. It isn't spending: it only changes what each one holds.
CREATE TABLE budget_moves (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  from_id TEXT NOT NULL REFERENCES budget_categories (id),
  to_id TEXT NOT NULL REFERENCES budget_categories (id),
  note TEXT,
  who TEXT,
  -- Marked when deleted, so it can be undone. NULL = not deleted.
  deleted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);
