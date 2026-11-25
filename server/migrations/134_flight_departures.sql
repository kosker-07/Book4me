-- FL1b + FL1g (S1-152): a dated departure of a fare, with its block, plus the bookings that consume it.
-- Charter: the block (allotment) is mandatory and never exceeds the aircraft capacity. Scheduled: no block.
-- allotment holds the REMAINING seats; a booking decrements it atomically. Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS flight_departures (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_fare_id uuid NOT NULL REFERENCES flight_fares(id) ON DELETE RESTRICT,
  flight_no      text NOT NULL CHECK (btrim(flight_no) <> ''),
  departs_at     timestamptz NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('charter','scheduled')),
  capacity       integer CHECK (capacity BETWEEN 1 AND 900),
  allotment      integer CHECK (allotment BETWEEN 0 AND 900),
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT flight_departures_charter_allotment
    CHECK (kind <> 'charter' OR allotment IS NOT NULL),
  CONSTRAINT flight_departures_scheduled_no_allotment
    CHECK (kind <> 'scheduled' OR allotment IS NULL),
  CONSTRAINT flight_departures_allotment_within_capacity
    CHECK (allotment IS NULL OR capacity IS NULL OR allotment <= capacity),
  UNIQUE (flight_fare_id, departs_at)
);
CREATE INDEX IF NOT EXISTS flight_departures_fare_idx ON flight_departures(flight_fare_id, departs_at);

CREATE TABLE IF NOT EXISTS flight_bookings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  departure_id uuid NOT NULL REFERENCES flight_departures(id) ON DELETE RESTRICT,
  agency_id    uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  seats        integer NOT NULL CHECK (seats BETWEEN 1 AND 900),
  status       text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flight_bookings_departure_idx ON flight_bookings(departure_id, created_at DESC);
