-- TRF-OPS-1 (S1.27 §5, S1-265; decision 26 Nov): the region of a sold transfer.
--
-- The pick-up suggestion is keyed by airport + region. A sale job now takes the region of the
-- hotel the sale priced the route to/from: the hotel of the parent hotel booking when the
-- transfer is attached to one, else the selling DMC's hotel whose name matches the route point.
-- No hotel and no airport-region value -> the pick-up stays empty (it shows in the "pick-up
-- missing" filter); the flight time is never used as a departure pick-up.

CREATE OR REPLACE FUNCTION transfer_ops_job_from_sale() RETURNS trigger AS $$
DECLARE
  b bookings%ROWTYPE;
  pickup_hotel text;
  job_airport text;
  job_region text;
  m integer;
  suggested timestamptz;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = NEW.booking_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  pickup_hotel := CASE NEW.direction WHEN 'arrival' THEN NEW.to_point ELSE NEW.from_point END;
  job_airport := CASE NEW.direction WHEN 'arrival' THEN NEW.from_point WHEN 'departure' THEN NEW.to_point ELSE '' END;

  IF NEW.parent_booking_id IS NOT NULL THEN
    SELECT h.location INTO job_region
      FROM bookings pb JOIN hotels h ON h.id = pb.hotel_id
     WHERE pb.id = NEW.parent_booking_id;
  END IF;
  IF coalesce(btrim(job_region), '') = '' AND coalesce(btrim(pickup_hotel), '') <> '' THEN
    SELECT h.location INTO job_region
      FROM transfer_contracts tc
      JOIN hotels h ON h.owner_agency_id = tc.owner_agency_id
                   AND lower(h.name) = lower(btrim(pickup_hotel))
     WHERE tc.id = NEW.transfer_contract_id
     ORDER BY (h.status = 'active') DESC, h.created_at DESC
     LIMIT 1;
  END IF;
  job_region := upper(btrim(coalesce(job_region, '')));

  SELECT minutes_before INTO m FROM transfer_pickup_times
    WHERE owner_agency_id = b.agency_id AND airport = job_airport AND region = job_region;

  IF NEW.pickup_at IS NOT NULL THEN
    suggested := NEW.pickup_at;
  ELSIF NEW.direction = 'departure' AND NEW.flight_at IS NOT NULL AND m IS NOT NULL THEN
    suggested := NEW.flight_at - make_interval(mins => m);
  ELSE
    suggested := NULL;
  END IF;

  INSERT INTO transfer_ops_jobs(
    owner_agency_id, source, booking_id, transfer_booking_id, direction, airport, region, service_date, hotel_name,
    flight_number, flight_at, pickup_at, pickup_source, from_point, to_point,
    pax_adult, pax_child, pax_infant, service_class, guest_name)
  VALUES (
    b.agency_id, 'sale', b.id, NEW.booking_id,
    CASE NEW.direction WHEN 'transfer' THEN 'inter_hotel' ELSE NEW.direction END,
    job_airport,
    job_region,
    NEW.transfer_date,
    CASE WHEN NEW.direction = 'arrival' THEN NEW.to_point ELSE NEW.from_point END,
    NEW.flight_number, NEW.flight_at, suggested,
    CASE WHEN NEW.pickup_at IS NOT NULL THEN 'manual' ELSE 'suggested' END,
    NEW.from_point, NEW.to_point,
    NEW.pax_adult, NEW.pax_child, NEW.pax_infant, NEW.service_class,
    btrim(b.guest_first_name || ' ' || b.guest_last_name))
  ON CONFLICT (transfer_booking_id) DO NOTHING;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

-- S1-265: a departure with no airport-region value keeps its empty pick-up on a flight change
-- instead of falling back to the flight time.
CREATE OR REPLACE FUNCTION transfer_ops_job_from_sale_flight() RETURNS trigger AS $$
DECLARE j transfer_ops_jobs%ROWTYPE; m integer;
BEGIN
  SELECT * INTO j FROM transfer_ops_jobs WHERE transfer_booking_id = NEW.booking_id;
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
             WHEN j.direction = 'departure' THEN
               CASE WHEN m IS NOT NULL THEN NEW.flight_at - make_interval(mins => m) ELSE pickup_at END
             ELSE NEW.flight_at END,
           pickup_source = 'suggested', pickup_review = false,
           updated_at = now(), flight_updated_at = now()
     WHERE id = j.id;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
