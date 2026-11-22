-- 123: suspicious match detection and the freeze crisis flow (S4-014, S4-015).
-- An alert records why a mapping looks wrong. Freezing a mapping keeps the row and its hotel link
-- so the affected bookings can still be listed, but the hotel leaves search and cannot be sold.

-- The supplier quote captured when the mapping was matched drives the price-deviation check.
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS quoted_price numeric(12,2);
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS quoted_currency text;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS frozen_at timestamptz;
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS frozen_by uuid REFERENCES users(id);
ALTER TABLE supplier_hotels ADD COLUMN IF NOT EXISTS frozen_reason text;

ALTER TABLE supplier_hotels DROP CONSTRAINT IF EXISTS supplier_hotels_status_check;
ALTER TABLE supplier_hotels ADD CONSTRAINT supplier_hotels_status_check
  CHECK (status IN ('matched', 'pending', 'rejected', 'unmatched', 'frozen'));

CREATE TABLE IF NOT EXISTS mapping_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('duplicate_code', 'price_deviation')),
  supplier_hotel_id uuid REFERENCES supplier_hotels(id) ON DELETE CASCADE,
  hotel_id uuid REFERENCES hotels(id) ON DELETE SET NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

-- Re-detection is idempotent: one open alert per (kind, supplier hotel, hotel).
CREATE UNIQUE INDEX IF NOT EXISTS mapping_alerts_open_key
  ON mapping_alerts(kind, supplier_hotel_id, hotel_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS mapping_alerts_status_idx ON mapping_alerts(status, created_at DESC);

-- A frozen (or pending) match is not sellable: S4-015 withdraws the offers from sale.
CREATE OR REPLACE FUNCTION hotel_is_sellable(target uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM supplier_hotels sh WHERE sh.hotel_id = target AND sh.status IN ('pending', 'frozen')
  )
$$;
