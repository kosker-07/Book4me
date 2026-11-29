-- S1.3 / S1-021 (P5-T3): date × room stop-sale.
-- A hotel's owner DMC stops sales for a whole room, or for every room of the hotel, over an inclusive
-- date range. It hides offers from search and is re-checked when a booking is created; it never writes
-- inventory_daily, so deleting a stop-sale restores exactly the previous availability.
--
-- Scope is hotel + room (or all rooms) + date range only. The per-rate-plan `active` toggle and its
-- `rate_plan.stop_sale` audit action are a separate, unchanged feature.
CREATE TABLE IF NOT EXISTS hotel_stop_sales (
  id uuid PRIMARY KEY,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  -- NULL means every room of the hotel. A room row wins for that room only.
  room_id uuid REFERENCES rooms(id) ON DELETE CASCADE,
  -- Inclusive range: both dates are stopped nights.
  from_date date NOT NULL,
  to_date date NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hotel_stop_sales_dates CHECK (from_date <= to_date)
);

CREATE INDEX IF NOT EXISTS hotel_stop_sales_hotel_idx ON hotel_stop_sales(hotel_id, from_date, to_date);
CREATE INDEX IF NOT EXISTS hotel_stop_sales_room_idx ON hotel_stop_sales(hotel_id, room_id) WHERE room_id IS NOT NULL;
