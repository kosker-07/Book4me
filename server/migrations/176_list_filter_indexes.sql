-- S1-111 / FILTER_INVENTORY sections 4-5 (#1286): the reservation list filters on the
-- check-in and check-out dates. Those two columns carry no index today. The id and status
-- filters are already served by bookings_agency_idx, bookings_hotel_idx and
-- bookings_status_idx, so nothing else is added here. Re-runnable on purpose.
CREATE INDEX IF NOT EXISTS bookings_check_in_idx ON bookings(check_in DESC);
CREATE INDEX IF NOT EXISTS bookings_check_out_idx ON bookings(check_out DESC);

-- Step 3: the hotel list's openTo=<agency> filter looks publications up by hotel.
CREATE INDEX IF NOT EXISTS agency_hotel_sales_hotel_active_idx ON agency_hotel_sales(hotel_id) WHERE active;
