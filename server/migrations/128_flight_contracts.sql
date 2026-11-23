-- FL1a (S1-150, S1-152 kind, S1-153 API): one uploaded flight contract per DMC and its sellable fares.
-- Model: docs/analysis/FL1_flight.md §2.2 and §2.3. One row per (flight no, route, cabin class); charter
-- and scheduled rows share the fare table because their contract fields are identical.
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS flight_contracts (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id     uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  dmc_contract_id     uuid REFERENCES dmc_contracts(id) ON DELETE RESTRICT,
  loaded_by_agency_id uuid NOT NULL REFERENCES agencies(id),
  code                text NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,40}$'),
  name                text NOT NULL CHECK (btrim(name) <> ''),
  currency            char(3) NOT NULL REFERENCES currencies(code),
  valid_from          date,
  valid_to            date,
  cancellation_type   text NOT NULL CHECK (cancellation_type IN
                        ('no_show','cancellable','partially_cancellable')),
  cancellation_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','inactive')),
  import_meta         jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_agency_id, code),
  CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS flight_contracts_owner_idx
  ON flight_contracts(owner_agency_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS flight_fares (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_contract_id uuid NOT NULL REFERENCES flight_contracts(id) ON DELETE RESTRICT,
  kind               text NOT NULL CHECK (kind IN ('charter','scheduled')),
  flight_no          text NOT NULL CHECK (btrim(flight_no) <> ''),
  airline_name       text NOT NULL DEFAULT '',
  origin_iata        char(3) NOT NULL,
  destination_iata   char(3) NOT NULL,
  aircraft_type      text,
  capacity           integer CHECK (capacity BETWEEN 1 AND 900),
  baggage_kg         smallint CHECK (baggage_kg BETWEEN 0 AND 100),
  cabin_class        text NOT NULL CHECK (cabin_class <> ''),
  net_fare_minor     bigint NOT NULL CHECK (net_fare_minor >= 0),
  release_days       smallint CHECK (release_days BETWEEN 0 AND 365),
  status             text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','inactive')),
  import_meta        jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (origin_iata <> destination_iata),
  UNIQUE (flight_contract_id, flight_no, origin_iata, destination_iata, cabin_class)
);
CREATE INDEX IF NOT EXISTS flight_fares_route_idx
  ON flight_fares(origin_iata, destination_iata, kind) WHERE status = 'active';
