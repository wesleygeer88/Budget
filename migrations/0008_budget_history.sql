-- Setup changes count from a month on: earlier months keep the numbers they were budgeted with.
-- What counted before each change, oldest first: [{"until":"2027-03","amount_cents":6000}, ...]
-- (values as in the columns of the same name; it applies to months before "until").
ALTER TABLE budget_categories ADD COLUMN past TEXT NOT NULL DEFAULT '[]';

-- Deleting a transaction can be undone: it's marked with when, never erased. NULL = not deleted.
ALTER TABLE budget_txns ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS budget_txns_live ON budget_txns (month, kind, category_id, amount_cents) WHERE deleted_at IS NULL;
