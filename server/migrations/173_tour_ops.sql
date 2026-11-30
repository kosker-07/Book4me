-- TOUR-OPS-1 (S1.29 §4-§6; S1-308..S1-310): daily tour board, assignment and statuses.
--
-- Tour operations reuse the transfer resource store (S1.27 §4): a tour guide is a transfer_crew row
-- with role 'greeter' that also carries languages and a licence number, so one person can be both a
-- transfer greeter and a tour guide. No second vehicle/crew store is created here.
--
-- Assignment and status are additive: `tour_departures` gains the operations status, the assignment
-- rows live in tour_ops_assignments (one per kind) and every transition is appended to
-- tour_ops_status_history (the 111 system actor makes the actor column nullable-safe).

ALTER TABLE transfer_crew ADD COLUMN IF NOT EXISTS languages text[] NOT NULL DEFAULT '{}';
ALTER TABLE transfer_crew ADD COLUMN IF NOT EXISTS licence_no text NOT NULL DEFAULT '';

ALTER TABLE tour_departures ADD COLUMN IF NOT EXISTS ops_status text NOT NULL DEFAULT 'planned';
ALTER TABLE tour_departures DROP CONSTRAINT IF EXISTS tour_departures_ops_status_check;
ALTER TABLE tour_departures ADD CONSTRAINT tour_departures_ops_status_check
  CHECK (ops_status IN ('planned', 'guide_assigned', 'started', 'completed', 'no_show', 'cancelled'));

CREATE TABLE IF NOT EXISTS tour_ops_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  departure_id uuid NOT NULL REFERENCES tour_departures(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('guide', 'vehicle', 'driver', 'supplier')),
  crew_id uuid REFERENCES transfer_crew(id) ON DELETE SET NULL,
  vehicle_id uuid REFERENCES transfer_vehicles(id) ON DELETE SET NULL,
  supplier_name text NOT NULL DEFAULT '',
  supplier_contact text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tour_ops_assignments_ref CHECK (
    (kind = 'guide' AND crew_id IS NOT NULL AND vehicle_id IS NULL)
    OR (kind = 'driver' AND crew_id IS NOT NULL AND vehicle_id IS NULL)
    OR (kind = 'vehicle' AND vehicle_id IS NOT NULL AND crew_id IS NULL)
    OR (kind = 'supplier' AND crew_id IS NULL AND vehicle_id IS NULL AND btrim(supplier_name) <> '')
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS tour_ops_assignments_kind_key ON tour_ops_assignments(departure_id, kind);
CREATE INDEX IF NOT EXISTS tour_ops_assignments_crew_idx ON tour_ops_assignments(crew_id) WHERE crew_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS tour_ops_assignments_vehicle_idx ON tour_ops_assignments(vehicle_id) WHERE vehicle_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS tour_ops_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  departure_id uuid NOT NULL REFERENCES tour_departures(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tour_ops_status_history_dep_idx ON tour_ops_status_history(departure_id, created_at);

-- A tour booking has no contract and no transfer product, so the price-snapshot source check
-- (146) must accept a tour_booking_id as the third source.
ALTER TABLE booking_price_snapshots DROP CONSTRAINT IF EXISTS booking_price_snapshots_source_check;
ALTER TABLE booking_price_snapshots ADD CONSTRAINT booking_price_snapshots_source_check
  CHECK (contract_id IS NOT NULL OR transfer_product_id IS NOT NULL OR tour_booking_id IS NOT NULL);
