-- TOUR-1 (S1.29 §1; S1-300..302): tour product loading.
--
-- A tour is a product in the same sense a transfer is: whoever loads it owns it (S1.26), the owner
-- is never accepted from the request body, and the price/cancellation terms belong to the loader
-- (S1.23 principle). There is no regions table on this trunk: a region is free text, exactly like
-- hotels.location and the contract importer's region column, so `region` is text here too.
--
-- Departures, capacity and the sale itself are a separate migration (165) in the second TOUR-1 PR.

CREATE TABLE IF NOT EXISTS tours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id),
  name text NOT NULL CHECK (btrim(name) <> ''),
  region text NOT NULL CHECK (btrim(region) <> ''),
  kind text NOT NULL DEFAULT 'half_day' CHECK (kind IN ('half_day', 'full_day', 'multi_day')),
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  operating_days integer[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}',
  start_time time,
  languages text[] NOT NULL DEFAULT '{}',
  included text NOT NULL DEFAULT '',
  excluded text NOT NULL DEFAULT '',
  min_pax integer NOT NULL DEFAULT 1 CHECK (min_pax >= 1),
  max_pax integer NOT NULL DEFAULT 50 CHECK (max_pax >= min_pax),
  private_tour boolean NOT NULL DEFAULT false,
  -- S1.26 item 9: the owner's own tour carries the "Special Offer" seal for its own sub-agencies.
  special_offer boolean NOT NULL DEFAULT false,
  sale_open boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tours_owner_active_idx ON tours(owner_agency_id, active);
CREATE INDEX IF NOT EXISTS tours_region_idx ON tours(lower(region));

CREATE TABLE IF NOT EXISTS tour_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  from_date date NOT NULL,
  to_date date NOT NULL,
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency ~ '^[A-Z]{3}$'),
  adult_price numeric(12,2) NOT NULL CHECK (adult_price >= 0),
  infant_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (infant_price >= 0),
  -- Child age bands are configured by the loader: [{ minAge, maxAge, price }].
  child_bands jsonb NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT tour_periods_range CHECK (to_date >= from_date)
);
CREATE INDEX IF NOT EXISTS tour_periods_tour_idx ON tour_periods(tour_id, from_date);

CREATE TABLE IF NOT EXISTS tour_pickups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  hotel_id uuid REFERENCES hotels(id) ON DELETE CASCADE,
  region text,
  pickup_time time NOT NULL,
  CHECK ((hotel_id IS NOT NULL) <> (region IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS tour_pickups_tour_idx ON tour_pickups(tour_id);

CREATE TABLE IF NOT EXISTS tour_cancellation_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  days_before integer NOT NULL CHECK (days_before >= 0),
  fee_percent numeric(5,2) NOT NULL CHECK (fee_percent >= 0 AND fee_percent <= 100),
  UNIQUE (tour_id, days_before)
);

-- Excel import, preview + confirm, same two-step shape as contract_imports: a bad row never
-- reaches `tours` (S1.29 §1, S1-301).
CREATE TABLE IF NOT EXISTS tour_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id),
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  file_name text NOT NULL DEFAULT '',
  file_sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'preview' CHECK (status IN ('preview', 'confirmed')),
  preview jsonb NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);
CREATE INDEX IF NOT EXISTS tour_imports_owner_idx ON tour_imports(owner_agency_id, created_at DESC);
