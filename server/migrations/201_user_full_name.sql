-- S1-350: profile card full name. Nullable, no backfill; the UI shows the e-mail until one is set.
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT;
