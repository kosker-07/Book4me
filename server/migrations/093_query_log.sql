-- LOG1a (S4-017, spec S4.6): system-wide search query log without personal data.
-- Reservation: migration 093 / mutation M95 (Claude, 20 Nov 23:35 TRT).
-- One row per search. No guest name, e-mail, phone or free text from the user is stored.
-- The row is written best-effort: the search never fails and never waits on this insert.
-- booked_booking_id is set when a booking is created from a quote of that search (look-to-book).
CREATE TABLE IF NOT EXISTS query_log (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_kind text NOT NULL CHECK (actor_kind IN ('api_customer', 'sub_agency', 'dmc', 'operator')),
  agency_id uuid,
  region_id text,
  hotel_id uuid,
  check_in date,
  check_out date,
  rooms integer,
  adults integer,
  children integer,
  nationalities text[] NOT NULL DEFAULT '{}',
  result_count integer NOT NULL DEFAULT 0,
  zero_result boolean NOT NULL DEFAULT false,
  min_sell_price numeric(14, 2),
  max_sell_price numeric(14, 2),
  sell_currency text,
  duration_ms integer,
  error_code text,
  booked_booking_id uuid
);

CREATE INDEX IF NOT EXISTS query_log_created_idx ON query_log (created_at DESC);
CREATE INDEX IF NOT EXISTS query_log_actor_kind_idx ON query_log (actor_kind);
CREATE INDEX IF NOT EXISTS query_log_agency_idx ON query_log (agency_id);
CREATE INDEX IF NOT EXISTS query_log_zero_result_idx ON query_log (zero_result);
CREATE INDEX IF NOT EXISTS query_log_booked_idx ON query_log (booked_booking_id);
