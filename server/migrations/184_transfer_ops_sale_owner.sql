-- TRF-OPS-1 (S1.27 §5, S1-265; review 27 Nov): who owns a sold transfer's job.
--
-- The job used to be owned by the buying agency. A sub-agency may buy a transfer, but the
-- operations routes accept only system_admin, back_office and master_agency, so the job of a
-- sub-agency sale was reachable by nobody but a platform-wide caller. The job now belongs to
-- the agency that sells and runs the transfer (transfer_contracts.owner_agency_id), which is
-- the buyer's parent DMC when a sub-agency purchases. Unchanged for a DMC that buys its own
-- product. The pick-up time settings are read from the same owner.

CREATE OR REPLACE FUNCTION transfer_ops_job_from_sale() RETURNS trigger AS $$
DECLARE
  b bookings%ROWTYPE;
  owner uuid;
  pickup_hotel text;
  job_airport text;
  job_region text;
  m integer;
  suggested timestamptz;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = NEW.booking_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT tc.owner_agency_id INTO owner FROM transfer_contracts tc WHERE tc.id = NEW.transfer_contract_id;
  owner := coalesce(owner, b.agency_id);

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
    WHERE owner_agency_id = owner AND airport = job_airport AND region = job_region;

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
    owner, 'sale', b.id, NEW.booking_id,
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

DROP TRIGGER IF EXISTS transfer_ops_job_from_sale ON transfer_bookings;
CREATE TRIGGER transfer_ops_job_from_sale AFTER INSERT ON transfer_bookings
  FOR EACH ROW EXECUTE FUNCTION transfer_ops_job_from_sale();
