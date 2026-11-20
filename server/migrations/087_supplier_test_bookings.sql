-- S4-050 (#285): operator-only Hotelbeds TEST bookings.
-- A test booking is opened against the Hotelbeds TEST environment and stays open (CONFIRMED) until the
-- operator cancels it or the 24 h auto-cancel job removes it. Nothing here is ever sold to an agency:
-- the row carries only what the operator needs to see (refs, hotel, rate, policy) and who opened it.
--
-- client_reference is B4B-TEST-<unix seconds>, the value the supplier timeout rule resolves by.
-- Two test bookings can start in the same second, so it is indexed but not unique; the row id is the key.
CREATE TABLE IF NOT EXISTS supplier_test_bookings (
  id uuid PRIMARY KEY,
  supplier text NOT NULL DEFAULT 'hotelbeds',
  client_reference text NOT NULL,
  supplier_reference text,
  state text NOT NULL CHECK (state IN ('CONFIRMED', 'CANCELLED', 'FAILED', 'ON_REQUEST', 'SUPPLIER_UNKNOWN')),
  hotel jsonb NOT NULL,
  rate jsonb NOT NULL,
  rate_comments text,
  cancellation_policy jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES users(id),
  cancel_reason text
);

-- The open list and the 24 h auto-cancel scan both start from (supplier, state, created_at).
CREATE INDEX IF NOT EXISTS supplier_test_bookings_open_idx
  ON supplier_test_bookings(supplier, state, created_at);
CREATE INDEX IF NOT EXISTS supplier_test_bookings_client_ref_idx
  ON supplier_test_bookings(supplier, client_reference);
