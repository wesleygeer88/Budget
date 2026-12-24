-- Deleting in House can be undone: what's deleted is marked with when, never erased. NULL = not deleted.
ALTER TABLE house_places ADD COLUMN deleted_at TEXT;
ALTER TABLE house_items ADD COLUMN deleted_at TEXT;
ALTER TABLE house_facts ADD COLUMN deleted_at TEXT;
ALTER TABLE house_maintenance ADD COLUMN deleted_at TEXT;
ALTER TABLE house_contacts ADD COLUMN deleted_at TEXT;
ALTER TABLE house_jobs ADD COLUMN deleted_at TEXT;
ALTER TABLE house_providers ADD COLUMN deleted_at TEXT;
