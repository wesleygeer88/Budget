-- Budget: one row per transaction, category, account, rule and month-end close, instead of one JSON
-- document for settings plus one per month. Money is stored in whole cents.
-- The data already in budget_config / budget_months is copied over below. Those two old tables are left
-- in place, unused, as a safety copy; a later migration drops them.

CREATE TABLE budget_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  start_month TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);

-- Names shown in "who" pickers.
CREATE TABLE budget_members (
  name TEXT PRIMARY KEY,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE budget_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('fixed', 'semi', 'bank', 'goal', 'income')),
  position INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER,
  percent_of_income REAL,
  share_pct REAL,
  is_default INTEGER NOT NULL DEFAULT 0,
  needs_cash INTEGER NOT NULL DEFAULT 0,
  cap_cents INTEGER,
  opening_balance_cents INTEGER,
  target_cents INTEGER,
  start_month TEXT,
  end_month TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);

CREATE TABLE budget_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'invested', 'retirement')),
  position INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);

-- Auto-categorize: a description containing `pattern` goes to category_id.
CREATE TABLE budget_rules (
  pattern TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  category_id TEXT NOT NULL REFERENCES budget_categories (id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (pattern, kind)
);

CREATE TABLE budget_txns (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  -- YYYY-MM of `date`, kept for fast monthly totals.
  month TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  category_id TEXT REFERENCES budget_categories (id),
  who TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'import', 'legacy')),
  batch_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);
-- Monthly totals are read straight from this index.
CREATE INDEX budget_txns_totals ON budget_txns (month, kind, category_id, amount_cents);
CREATE INDEX budget_txns_date ON budget_txns (date);
CREATE INDEX budget_txns_category ON budget_txns (category_id);

-- Month-end close: what was owed on cards, and each account's balance.
CREATE TABLE budget_closes (
  month TEXT PRIMARY KEY,
  closed_at TEXT NOT NULL,
  cards_owed_cents INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);
CREATE TABLE budget_close_balances (
  month TEXT NOT NULL REFERENCES budget_closes (month) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES budget_accounts (id),
  balance_cents INTEGER NOT NULL,
  PRIMARY KEY (month, account_id)
);

-- Bumped on every change so open browsers know to reload.
CREATE TABLE budget_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  v INTEGER NOT NULL
);
INSERT INTO budget_version (id, v) VALUES (1, 1);

-- ---------- copy the existing data ----------

INSERT INTO budget_settings (id, start_month, updated_at, updated_by)
SELECT 1, COALESCE(json_extract(body, '$.settings.startMonth'), '2027-01'), updated_at, updated_by
FROM budget_config WHERE id = 1;

INSERT OR IGNORE INTO budget_members (name, position)
SELECT trim(m.value), m.key
FROM budget_config c, json_each(c.body, '$.settings.members') m
WHERE c.id = 1 AND trim(m.value) != '';

INSERT INTO budget_categories (
  id, name, kind, position, archived, amount_cents, percent_of_income, share_pct, is_default, needs_cash,
  cap_cents, opening_balance_cents, target_cents, start_month, end_month, updated_at, updated_by
)
SELECT
  json_extract(x.value, '$.id'),
  json_extract(x.value, '$.name'),
  json_extract(x.value, '$.kind'),
  x.key,
  COALESCE(json_extract(x.value, '$.archived'), 0),
  CAST(round(json_extract(x.value, '$.amount') * 100) AS INTEGER),
  json_extract(x.value, '$.percentOfIncome'),
  json_extract(x.value, '$.sharePct'),
  COALESCE(json_extract(x.value, '$.isDefault'), 0),
  COALESCE(json_extract(x.value, '$.needsCash'), 0),
  CAST(round(json_extract(x.value, '$.cap') * 100) AS INTEGER),
  CAST(round(json_extract(x.value, '$.openingBalance') * 100) AS INTEGER),
  CAST(round(json_extract(x.value, '$.target') * 100) AS INTEGER),
  NULLIF(json_extract(x.value, '$.startMonth'), ''),
  NULLIF(json_extract(x.value, '$.endMonth'), ''),
  c.updated_at,
  c.updated_by
FROM budget_config c, json_each(c.body, '$.categories') x
WHERE c.id = 1;

INSERT INTO budget_accounts (id, name, kind, position, archived, updated_at, updated_by)
SELECT
  json_extract(x.value, '$.id'),
  json_extract(x.value, '$.name'),
  json_extract(x.value, '$.kind'),
  x.key,
  COALESCE(json_extract(x.value, '$.archived'), 0),
  c.updated_at,
  c.updated_by
FROM budget_config c, json_each(c.body, '$.accounts') x
WHERE c.id = 1;

-- Later rules win over earlier ones for the same pattern, as in the app.
INSERT INTO budget_rules (pattern, kind, category_id, updated_at)
SELECT json_extract(x.value, '$.pattern'), json_extract(x.value, '$.kind'), json_extract(x.value, '$.categoryId'), c.updated_at
FROM budget_config c, json_each(c.body, '$.rules') x
WHERE c.id = 1
  AND json_extract(x.value, '$.categoryId') IN (SELECT id FROM budget_categories)
  AND json_extract(x.value, '$.pattern') != ''
ORDER BY x.key
ON CONFLICT (pattern, kind) DO UPDATE SET category_id = excluded.category_id;

INSERT INTO budget_closes (month, closed_at, cards_owed_cents, updated_at, updated_by)
SELECT
  json_extract(x.value, '$.month'),
  COALESCE(json_extract(x.value, '$.closedAt'), c.updated_at),
  COALESCE(CAST(round(json_extract(x.value, '$.cardsOwed') * 100) AS INTEGER), 0),
  c.updated_at,
  c.updated_by
FROM budget_config c, json_each(c.body, '$.closes') x
WHERE c.id = 1
ORDER BY x.key
ON CONFLICT (month) DO UPDATE SET closed_at = excluded.closed_at, cards_owed_cents = excluded.cards_owed_cents;

INSERT OR REPLACE INTO budget_close_balances (month, account_id, balance_cents)
SELECT json_extract(x.value, '$.month'), b.key, CAST(round(b.value * 100) AS INTEGER)
FROM budget_config c, json_each(c.body, '$.closes') x, json_each(x.value, '$.balances') b
WHERE c.id = 1 AND b.key IN (SELECT id FROM budget_accounts) AND b.value IS NOT NULL;

-- Transactions: every month document's list, one row each. A category that no longer exists becomes "uncategorized".
INSERT OR REPLACE INTO budget_txns (
  id, date, month, amount_cents, description, kind, category_id, who, source, batch_id, created_at, updated_at, updated_by
)
SELECT
  json_extract(t.value, '$.id'),
  json_extract(t.value, '$.date'),
  substr(json_extract(t.value, '$.date'), 1, 7),
  CAST(round(json_extract(t.value, '$.amount') * 100) AS INTEGER),
  COALESCE(json_extract(t.value, '$.description'), ''),
  json_extract(t.value, '$.kind'),
  CASE WHEN json_extract(t.value, '$.categoryId') IN (SELECT id FROM budget_categories) THEN json_extract(t.value, '$.categoryId') END,
  NULLIF(json_extract(t.value, '$.who'), ''),
  COALESCE(json_extract(t.value, '$.source'), 'manual'),
  json_extract(t.value, '$.batchId'),
  m.updated_at,
  m.updated_at,
  m.updated_by
FROM budget_months m, json_each(m.body, '$.txns') t
ORDER BY m.month, t.key;
