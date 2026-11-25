-- 121: supplier hotel mapping (S4-011, S4-012, S4-013).
-- Builds on the supplier content cache from 086: one row per (supplier, supplier hotel code).
-- The row points at the canonical hotel it is mapped to. Only a matched row is sellable; a pending
-- row blocks its suggested hotel (sale gate). Hotel codes live on the canonical hotel, so a supplier
-- code resolves without scoring.

ALTER TABLE hotels ADD COLUMN IF NOT EXISTS giata_code text;
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS jp_code text;
-- Several DMC-owned rows can describe the same physical hotel, so a code is not unique.
CREATE INDEX IF NOT EXISTS hotels_giata_code_idx ON hotels(giata_code) WHERE giata_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS hotels_jp_code_idx ON hotels(jp_code) WHERE jp_code IS NOT NULL;

ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS country_code text;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS giata_code text;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS jp_code text;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS hotel_id uuid REFERENCES hotels(id) ON DELETE SET NULL;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'unmatched';
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS match_score numeric(4,3);
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS match_method text;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES users(id);
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS review_note text;
-- The content sync always supplies last_update; mapping rows inserted by the engine do not have it.
ALTER TABLE supplier_hotels ALTER COLUMN last_update SET DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplier_hotels_status_check') THEN
    ALTER TABLE supplier_hotels ADD CONSTRAINT supplier_hotels_status_check
      CHECK (status IN ('matched', 'pending', 'rejected', 'unmatched'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplier_hotels_method_check') THEN
    ALTER TABLE supplier_hotels ADD CONSTRAINT supplier_hotels_method_check
      CHECK (match_method IS NULL OR match_method IN ('code', 'score'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplier_hotels_score_check') THEN
    ALTER TABLE supplier_hotels ADD CONSTRAINT supplier_hotels_score_check
      CHECK (match_score IS NULL OR (match_score >= 0 AND match_score <= 1));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS supplier_hotels_status_idx ON supplier_hotels(status);
CREATE INDEX IF NOT EXISTS supplier_hotels_hotel_idx ON supplier_hotels(hotel_id);

-- One row per pending match per day: the daily notice job is idempotent within a day.
CREATE TABLE IF NOT EXISTS mapping_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_hotel_id uuid NOT NULL REFERENCES supplier_hotels(id) ON DELETE CASCADE,
  notice_day date NOT NULL,
  urgent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (supplier_hotel_id, notice_day)
);

-- Sale gate (S4-012): a hotel with an unconfirmed supplier match is not sellable.
CREATE OR REPLACE FUNCTION hotel_is_sellable(target uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM supplier_hotels sh WHERE sh.hotel_id = target AND sh.status = 'pending'
  )
$$;
