-- TRF-OPS-1 (S1.27 §2-§8; S1-262..S1-269): transfer operations panel.
--
-- One ops job per transfer: a sold transfer gets its job row from the transfer_bookings trigger,
-- operations can open a manual job without a sale. Vehicles, crew, pick-up suggestions, statuses,
-- outputs and the daily board all read this table. Tenant scope is owner_agency_id.

CREATE TABLE IF NOT EXISTS transfer_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  plate text NOT NULL CHECK (plate <> ''),
  vehicle_type text NOT NULL CHECK (vehicle_type <> ''),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transfer_vehicles_plate_key UNIQUE (owner_agency_id, plate)
);

CREATE TABLE IF NOT EXISTS transfer_crew (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('driver', 'greeter')),
  name text NOT NULL CHECK (name <> ''),
  phone text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transfer_crew_owner_idx ON transfer_crew(owner_agency_id, role);

-- S1.27 §5: minutes before flight per airport-region pair, used to suggest departure pick-up.
CREATE TABLE IF NOT EXISTS transfer_pickup_times (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  airport text NOT NULL CHECK (airport <> ''),
  region text NOT NULL CHECK (region <> ''),
  minutes_before integer NOT NULL CHECK (minutes_before BETWEEN 0 AND 720),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT transfer_pickup_times_key UNIQUE (owner_agency_id, airport, region)
);

CREATE TABLE IF NOT EXISTS transfer_ops_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('sale', 'manual')),
  booking_id uuid REFERENCES bookings(id) ON DELETE SET NULL,
  transfer_booking_id uuid UNIQUE REFERENCES transfer_bookings(booking_id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('arrival', 'departure', 'inter_hotel')),
  service_date date NOT NULL DEFAULT CURRENT_DATE,
  airport text NOT NULL DEFAULT '',
  region text NOT NULL DEFAULT '',
  hotel_name text NOT NULL DEFAULT '',
  flight_number text,
  flight_at timestamptz,
  flight_updated_at timestamptz,
  flight_updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  pickup_at timestamptz,
  pickup_source text NOT NULL DEFAULT 'suggested' CHECK (pickup_source IN ('suggested', 'manual')),
  pickup_review boolean NOT NULL DEFAULT false,
  from_point text NOT NULL DEFAULT '',
  to_point text NOT NULL DEFAULT '',
  pax_adult integer NOT NULL DEFAULT 1 CHECK (pax_adult >= 1),
  pax_child integer NOT NULL DEFAULT 0 CHECK (pax_child >= 0),
  pax_infant integer NOT NULL DEFAULT 0 CHECK (pax_infant >= 0),
  luggage integer NOT NULL DEFAULT 0 CHECK (luggage >= 0),
  service_class text NOT NULL DEFAULT 'private' CHECK (service_class IN ('private', 'shared', 'vip')),
  guest_name text NOT NULL DEFAULT '',
  guest_phone text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planned' CHECK (status IN
    ('planned', 'vehicle_assigned', 'en_route', 'picked_up', 'completed', 'no_show', 'cancelled')),
  vehicle_id uuid REFERENCES transfer_vehicles(id) ON DELETE SET NULL,
  driver_id uuid REFERENCES transfer_crew(id) ON DELETE SET NULL,
  greeter_id uuid REFERENCES transfer_crew(id) ON DELETE SET NULL,
  supplier_name text NOT NULL DEFAULT '',
  supplier_contact text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transfer_ops_jobs_source_link CHECK (
    (source = 'manual' AND transfer_booking_id IS NULL)
    OR (source = 'sale' AND transfer_booking_id IS NOT NULL)),
  CONSTRAINT transfer_ops_jobs_flight_pair CHECK (
    (flight_number IS NULL AND flight_at IS NULL)
    OR (flight_number IS NOT NULL AND flight_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS transfer_ops_jobs_board_idx
  ON transfer_ops_jobs(owner_agency_id, (coalesce(flight_at, pickup_at)), airport, direction);
CREATE INDEX IF NOT EXISTS transfer_ops_jobs_vehicle_idx ON transfer_ops_jobs(vehicle_id, flight_at);
ALTER TABLE transfer_ops_jobs ADD COLUMN IF NOT EXISTS service_date date NOT NULL DEFAULT CURRENT_DATE;
CREATE INDEX IF NOT EXISTS transfer_ops_jobs_service_date_idx ON transfer_ops_jobs(owner_agency_id, service_date, direction);

CREATE TABLE IF NOT EXISTS transfer_job_status_history (
  id bigserial PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES transfer_ops_jobs(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transfer_job_status_history_job_idx ON transfer_job_status_history(job_id, created_at);

-- A sold transfer (TRF-SALE-1) is an operation job from the moment it is booked.
CREATE OR REPLACE FUNCTION transfer_ops_job_from_sale() RETURNS trigger AS $$
DECLARE b bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = NEW.booking_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  INSERT INTO transfer_ops_jobs(
    owner_agency_id, source, booking_id, transfer_booking_id, direction, airport, service_date, hotel_name,
    flight_number, flight_at, pickup_at, from_point, to_point,
    pax_adult, pax_child, pax_infant, service_class, guest_name)
  VALUES (
    b.agency_id, 'sale', b.id, NEW.booking_id,
    CASE NEW.direction WHEN 'transfer' THEN 'inter_hotel' ELSE NEW.direction END,
    CASE NEW.direction WHEN 'arrival' THEN NEW.from_point WHEN 'departure' THEN NEW.to_point ELSE '' END,
    NEW.transfer_date,
    CASE WHEN NEW.direction = 'arrival' THEN NEW.to_point ELSE NEW.from_point END,
    NEW.flight_number, NEW.flight_at, NEW.pickup_at, NEW.from_point, NEW.to_point,
    NEW.pax_adult, NEW.pax_child, NEW.pax_infant, NEW.service_class,
    btrim(b.guest_first_name || ' ' || b.guest_last_name))
  ON CONFLICT (transfer_booking_id) DO NOTHING;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS transfer_ops_job_from_sale ON transfer_bookings;
CREATE TRIGGER transfer_ops_job_from_sale AFTER INSERT ON transfer_bookings
  FOR EACH ROW EXECUTE FUNCTION transfer_ops_job_from_sale();

-- S1-265: a flight change on a sold transfer (TRF-SALE-1 route) reaches the operations job at once:
-- the suggestion is recomputed, a manual pick-up is flagged "review" and never overwritten.
CREATE OR REPLACE FUNCTION transfer_ops_job_from_sale_flight() RETURNS trigger AS $$
DECLARE j transfer_ops_jobs%ROWTYPE; m integer;
BEGIN
  SELECT * INTO j FROM transfer_ops_jobs WHERE transfer_booking_id = NEW.booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT minutes_before INTO m FROM transfer_pickup_times
    WHERE owner_agency_id = j.owner_agency_id AND airport = j.airport AND region = j.region;
  IF j.pickup_source = 'manual' THEN
    UPDATE transfer_ops_jobs
       SET flight_number = NEW.flight_number, flight_at = NEW.flight_at, pickup_review = true,
           updated_at = now(), flight_updated_at = now()
     WHERE id = j.id;
  ELSE
    UPDATE transfer_ops_jobs
       SET flight_number = NEW.flight_number, flight_at = NEW.flight_at,
           pickup_at = CASE
             WHEN NEW.flight_at IS NULL THEN pickup_at
             WHEN j.direction = 'departure' AND m IS NOT NULL THEN NEW.flight_at - make_interval(mins => m)
             ELSE NEW.flight_at END,
           pickup_source = 'suggested', pickup_review = false,
           updated_at = now(), flight_updated_at = now()
     WHERE id = j.id;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS transfer_ops_job_from_sale_flight ON transfer_bookings;
CREATE TRIGGER transfer_ops_job_from_sale_flight AFTER UPDATE OF flight_number, flight_at ON transfer_bookings
  FOR EACH ROW EXECUTE FUNCTION transfer_ops_job_from_sale_flight();
