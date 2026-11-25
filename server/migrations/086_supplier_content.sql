-- S4.5 (mutation M87): supplier CONTENT cache, filled by the Hotelbeds Content API sync.
-- Reservation 086 / M87 on Issue #60 (Claude, 20 Nov 2026).
--
-- Two tables, both supplier-only:
--   supplier_hotels — one row per supplier hotel, keyed by (supplier_code, supplier_hotel_code).
--   supplier_codes  — supplier room/board/category/destination codes, keyed by (supplier_code, kind, code).
--
-- No mapping to our hotels: the Hotelbeds test environment forbids mapping, so `our_code` stays NULL until
-- a real contract exists. last_update is the supplier's lastUpdateTime and drives the incremental run.

CREATE TABLE IF NOT EXISTS supplier_hotels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code text NOT NULL,
  supplier_hotel_code text NOT NULL,
  name text NOT NULL,
  destination_code text,
  category_code text,
  address text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- The supplier owns this value; the sync asks for changes since the newest stored one.
  last_update timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_hotels_supplier_hotel_key UNIQUE (supplier_code, supplier_hotel_code)
);

CREATE INDEX IF NOT EXISTS supplier_hotels_destination_idx ON supplier_hotels(supplier_code, destination_code);
CREATE INDEX IF NOT EXISTS supplier_hotels_last_update_idx ON supplier_hotels(supplier_code, last_update DESC);

CREATE TABLE IF NOT EXISTS supplier_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('room', 'board', 'category', 'destination')),
  code text NOT NULL,
  name text,
  -- NULL = not mapped. The content sync never maps.
  our_code text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_codes_supplier_kind_code_key UNIQUE (supplier_code, kind, code)
);
