-- For a routine that belongs to everyone: 1 = it's done for all of us as soon as one of us did it (locking up at night).
ALTER TABLE routines ADD COLUMN either INTEGER NOT NULL DEFAULT 0;
