-- S1-352: Hotel event supplements (gala/special day) — compulsory/optional with per-person pricing including children by age bands

CREATE TABLE IF NOT EXISTS event_supplements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  name text NOT NULL,
  event_date date NOT NULL,
  event_date_to date,
  is_compulsory boolean NOT NULL DEFAULT true,
  adult_price numeric NOT NULL CHECK (adult_price >= 0),
  child_prices jsonb NOT NULL DEFAULT '{}', -- {"0_5": 0, "6_11": 50.00, "12_17": 75.00} age ranges in years
  board_basis text[] NOT NULL DEFAULT '{}', -- which board bases this applies to, empty = all
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (event_date_to IS NULL OR event_date_to >= event_date)
);

CREATE INDEX IF NOT EXISTS event_supplements_hotel_idx ON event_supplements(hotel_id);
CREATE INDEX IF NOT EXISTS event_supplements_date_idx ON event_supplements(event_date);
CREATE INDEX IF NOT EXISTS event_supplements_compulsory_idx ON event_supplements(is_compulsory);

-- Track supplement prices in booking snapshots for audit
ALTER TABLE booking_price_snapshots ADD COLUMN IF NOT EXISTS event_supplement_total numeric NOT NULL DEFAULT 0;
ALTER TABLE booking_price_snapshots ADD COLUMN IF NOT EXISTS event_supplements jsonb NOT NULL DEFAULT '[]';

-- Trigger to update updated_at
CREATE OR REPLACE FUNCTION update_event_supplements_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS event_supplements_updated_at ON event_supplements;
CREATE TRIGGER event_supplements_updated_at BEFORE UPDATE ON event_supplements
  FOR EACH ROW EXECUTE FUNCTION update_event_supplements_updated_at();
