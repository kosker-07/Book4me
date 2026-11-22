-- LOG1b (S4.6, S4-018, spec S4.6 "Saklama"): query analytics.
-- Reservation: migration 097 / mutation M99.
-- 1) Per-DMC paid add-on flag (flag only, no billing here; the operator sets it).
-- 2) Permanent daily summaries, filled by the daily maintenance job from query_log (LOG1a, 093).
--    Raw query_log rows stay 90 days; the summary rows stay forever. The summary is keyed by the
--    search day plus the requested stay date (check_in) so the stay-date reports survive raw purge
--    even when the booked stay is still in the future.
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS query_analytics_addon boolean NOT NULL DEFAULT false;

-- Sentinel ids/dates keep the primary key free of NULLs (operator rows have no agency, rows without a
-- hotel or region still count towards the total, and error rows have no check_in).
CREATE TABLE IF NOT EXISTS query_daily_summary (
  day date NOT NULL,                              -- search day: query_log.created_at::date
  check_in date NOT NULL DEFAULT '0001-01-01',    -- requested stay date; sentinel when unknown
  agency_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  actor_kind text NOT NULL,
  region_id text NOT NULL DEFAULT '',
  hotel_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  searches integer NOT NULL DEFAULT 0,
  zero_result_searches integer NOT NULL DEFAULT 0,
  rooms integer NOT NULL DEFAULT 0,
  bookings integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, check_in, agency_id, actor_kind, region_id, hotel_id)
);

-- A search day is summarized exactly once, before its raw rows are purged.
CREATE TABLE IF NOT EXISTS query_summary_days (
  day date PRIMARY KEY,                           -- search day: query_log.created_at::date
  summarized_at timestamptz NOT NULL DEFAULT now()
);
