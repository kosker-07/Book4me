-- Migration 139 — SPO-PRICE (#803): record which special offer priced a booking.
-- No foreign key: an offer deleted later must not touch the immutable history.
ALTER TABLE booking_price_snapshots ADD COLUMN IF NOT EXISTS special_offer_id uuid;
ALTER TABLE booking_price_snapshots ADD COLUMN IF NOT EXISTS special_offer_pct numeric;
