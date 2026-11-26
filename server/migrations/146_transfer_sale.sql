-- TRF-SALE-1 (S1.27 §1, §8; S1-260..S1-262): transfer sale on the shared booking ledger.
--
-- S1-261 says credit, ledger, proforma and voucher are reused, not copied. All of them key on
-- bookings.id, so a transfer sale is a bookings row with kind='transfer'; the transfer facts live
-- in the 1:1 transfer_bookings table. Hotel rows keep every field they had, enforced by the
-- kind-aware CHECK below, so no existing hotel query changes meaning.

ALTER TABLE transfer_products
  ADD COLUMN IF NOT EXISTS service_class text NOT NULL DEFAULT 'private'
    CHECK (service_class IN ('private', 'shared', 'vip'));

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'hotel'
    CHECK (kind IN ('hotel', 'transfer'));

ALTER TABLE bookings
  ALTER COLUMN hotel_id DROP NOT NULL,
  ALTER COLUMN rate_plan_id DROP NOT NULL,
  ALTER COLUMN check_in DROP NOT NULL,
  ALTER COLUMN check_out DROP NOT NULL;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_check;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_kind_fields_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_kind_fields_check CHECK (
  (kind = 'hotel' AND hotel_id IS NOT NULL AND rate_plan_id IS NOT NULL
     AND check_in IS NOT NULL AND check_out IS NOT NULL AND check_out > check_in)
  OR (kind = 'transfer' AND hotel_id IS NULL AND rate_plan_id IS NULL));

CREATE INDEX IF NOT EXISTS bookings_kind_idx ON bookings(kind, agency_id, created_at DESC);

CREATE TABLE IF NOT EXISTS transfer_bookings (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  transfer_product_id uuid NOT NULL REFERENCES transfer_products(id) ON DELETE RESTRICT,
  transfer_contract_id uuid NOT NULL REFERENCES transfer_contracts(id) ON DELETE RESTRICT,
  direction text NOT NULL DEFAULT 'arrival' CHECK (direction IN ('arrival', 'departure', 'transfer')),
  transfer_date date NOT NULL,
  pickup_at timestamptz,
  from_point text NOT NULL CHECK (from_point <> ''),
  to_point text NOT NULL CHECK (to_point <> ''),
  vehicle_type text NOT NULL CHECK (vehicle_type <> ''),
  service_class text NOT NULL CHECK (service_class IN ('private', 'shared', 'vip')),
  pax_adult integer NOT NULL CHECK (pax_adult >= 1),
  pax_child integer NOT NULL DEFAULT 0 CHECK (pax_child >= 0),
  pax_infant integer NOT NULL DEFAULT 0 CHECK (pax_infant >= 0),
  -- S1.23: the cancellation terms of the upload that priced the product, snapshotted at sale time.
  cancellation_type text NOT NULL CHECK (cancellation_type IN
    ('no_show', 'cancellable', 'partially_cancellable')),
  cancellation_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- S1.27 §1: every airport transfer carries a flight number and date/time. The agency may add or
  -- change them after the sale; flight_required marks the sold transfers the operation screen watches.
  flight_number text,
  flight_at timestamptz,
  flight_required boolean NOT NULL DEFAULT true,
  flight_updated_at timestamptz,
  flight_updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  -- S1-261: a transfer may be sold attached to an existing hotel booking.
  parent_booking_id uuid REFERENCES bookings(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transfer_bookings_flight_pair CHECK (
    (flight_number IS NULL AND flight_at IS NULL) OR (flight_number IS NOT NULL AND flight_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS transfer_bookings_flight_missing_idx
  ON transfer_bookings(transfer_date) WHERE flight_required AND flight_number IS NULL;
CREATE INDEX IF NOT EXISTS transfer_bookings_date_idx ON transfer_bookings(transfer_date);

-- S1-261: credit exposure is read from booking_price_snapshots (creditExceeded), so a transfer sale
-- writes the same snapshot row. Its contract and rate plan columns belong to hotels and stay NULL.
ALTER TABLE booking_price_snapshots
  ALTER COLUMN contract_id DROP NOT NULL,
  ALTER COLUMN rate_plan_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS transfer_product_id uuid REFERENCES transfer_products(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS transfer_contract_id uuid REFERENCES transfer_contracts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS markup jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE booking_price_snapshots DROP CONSTRAINT IF EXISTS booking_price_snapshots_source_check;
ALTER TABLE booking_price_snapshots ADD CONSTRAINT booking_price_snapshots_source_check
  CHECK (contract_id IS NOT NULL OR transfer_product_id IS NOT NULL);
