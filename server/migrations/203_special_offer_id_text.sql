-- INV-CAL-API-1 (#1542): combinable offers stack, so special_offer_id may hold
-- multiple comma-separated offer IDs. Change from uuid to text.
ALTER TABLE public.booking_price_snapshots ALTER COLUMN special_offer_id TYPE text;
