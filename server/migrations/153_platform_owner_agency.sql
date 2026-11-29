-- S1.26 (owner decision 26 Nov, #897 design note 03:40Z): products are owned by whoever loads them.
-- The operator needs one agency record to own its own products and to act as the parent of the
-- sub-agencies it opens itself. The record is created here and in no other way: not through the
-- admin UI, not through an API. This migration moves no data (S1-256): it touches no hotels,
-- bookings, rate plans or publications, and it never demotes the record once seeded.
ALTER TABLE agencies
  ADD COLUMN IF NOT EXISTS is_platform_owner boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS agencies_one_platform_owner ON agencies((CASE WHEN is_platform_owner THEN 1 END));

CREATE OR REPLACE FUNCTION guard_platform_owner_row() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- The user code never sets this column; only this migration may flip it to true, and it
    -- never flips back, so a second owner row cannot appear.
    IF NEW.is_platform_owner IS DISTINCT FROM OLD.is_platform_owner THEN
      RAISE EXCEPTION 'agencies.is_platform_owner is managed by migration 153 only';
    END IF;
    IF OLD.is_platform_owner AND NEW.parent_agency_id IS DISTINCT FROM OLD.parent_agency_id THEN
      RAISE EXCEPTION 'the BED4BOOK owner record has no parent';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' AND OLD.is_platform_owner THEN
    RAISE EXCEPTION 'the BED4BOOK owner record cannot be deleted';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS guard_platform_owner_row ON agencies;
CREATE TRIGGER guard_platform_owner_row BEFORE UPDATE OR DELETE ON agencies
  FOR EACH ROW EXECUTE FUNCTION guard_platform_owner_row();

INSERT INTO agencies(id, name, type, parent_agency_id, active, is_platform_owner)
SELECT gen_random_uuid(), 'BED4BOOK', 'master', NULL, true, true
WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner);
