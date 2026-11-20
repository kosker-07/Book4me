-- LOG1b (S4.6, S4-018, spec S4.6 "Saklama"): query analytics.
-- Reservation: migration 094 / mutation M96.
-- 1) Per-DMC paid add-on flag (flag only, no billing here; the operator sets it).
-- 2) Permanent daily summaries, filled by the daily maintenance job from query_log (LOG1a, 093).
--    Raw query_log rows stay 90 days; the summary rows stay forever.
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS query_analytics_addon boolean NOT NULL DEFAULT false;

-- Sentinel ids keep the primary key free of NULLs (operator rows have no agency, rows without a hotel
-- or region still count towards the total).
CREATE TABLE IF NOT EXISTS query_daily_summary (
  day date NOT NULL,
  agency_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  actor_kind text NOT NULL,
  region_id text NOT NULL DEFAULT '',
  hotel_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  searches integer NOT NULL DEFAULT 0,
  zero_result_searches integer NOT NULL DEFAULT 0,
  rooms integer NOT NULL DEFAULT 0,
  bookings integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, agency_id, actor_kind, region_id, hotel_id)
);

-- A day is summarized exactly once, before its raw rows are purged.
CREATE TABLE IF NOT EXISTS query_summary_days (
  day date PRIMARY KEY,
  summarized_at timestamptz NOT NULL DEFAULT now()
);
