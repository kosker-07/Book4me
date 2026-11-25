-- S1.12 / S1-120: guest data retention rules and irreversible anonymisation.
-- Retention is configured per data category and country. A NULL country_code is the default rule;
-- a country rule wins over the default. The seeded row is an operator placeholder (30 days), NOT a
-- legal retention period: each operator must set its own values.
-- Financial records (ledger entries/lines, proformas) carry legal retention duties and are never touched.

CREATE TABLE IF NOT EXISTS data_retention_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (length(btrim(category)) > 0),
  country_code char(2) REFERENCES countries(code),
  retain_days integer NOT NULL CHECK (retain_days >= 0),
  action text NOT NULL CHECK (action IN ('anonymise', 'delete')),
  legal_hold_days integer NOT NULL DEFAULT 0 CHECK (legal_hold_days >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- No unique index: PostgreSQL treats NULL countries as distinct, and the operator may keep the seeded
-- placeholder next to an explicit default. Readers take the newest row per category and country.

-- The job stamps the booking so a second run is a no-op.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS guest_data_anonymised_at timestamptz;

-- A scheduled job has no user actor. System-written audit rows stay anonymous; operator API writes
-- still name the acting user (S1-120e). The CHECK keeps the column mandatory for every other action
-- so a user-written audit row can never lose its actor.
ALTER TABLE audit_logs ALTER COLUMN actor_id DROP NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'audit_logs'::regclass AND conname = 'audit_logs_actor_or_privacy'
  ) THEN
    ALTER TABLE audit_logs
      ADD CONSTRAINT audit_logs_actor_or_privacy
      CHECK (actor_id IS NOT NULL OR action LIKE 'privacy.%');
  END IF;
END $$;

-- Seed the operator placeholder once. 30 days is a clearly named default, not a legal period.
INSERT INTO data_retention_rules(category, country_code, retain_days, action, legal_hold_days)
SELECT 'guest_identity', NULL, 30, 'anonymise', 0
WHERE NOT EXISTS (
  SELECT 1 FROM data_retention_rules WHERE category = 'guest_identity' AND country_code IS NULL
);

-- The 006 trigger keeps booking_guests immutable. The retention job gets one narrow bypass: inside a
-- transaction that sets app.privacy_retention_anonymise = 'on', names may be replaced with the fixed
-- token while every other column stays byte-identical. Anything else is refused with the same 42501.
CREATE OR REPLACE FUNCTION booking_guests_retention_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.privacy_retention_anonymise', true) = 'on'
     AND NEW.first_name = '[redacted]'
     AND NEW.last_name = '[redacted]'
     AND NEW.booking_id = OLD.booking_id
     AND NEW.guest_index = OLD.guest_index
     AND NEW.guest_type = OLD.guest_type
     AND NEW.age IS NOT DISTINCT FROM OLD.age
     AND NEW.nationality = OLD.nationality
     AND NEW.is_lead = OLD.is_lead THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% is immutable (% refused)', TG_TABLE_NAME, TG_OP USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS booking_guests_immutable ON booking_guests;
CREATE TRIGGER booking_guests_immutable BEFORE UPDATE ON booking_guests
  FOR EACH ROW EXECUTE FUNCTION booking_guests_retention_guard();
