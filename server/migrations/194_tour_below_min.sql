-- TOUR-MINPAX-1 (#1470, S1.29 §3.3): operations may cancel a departure that did not reach its
-- minimum pax. The fee follows the uploader's condition, expressed as a percentage of the booking
-- total. It defaults to 0, so a tour that never set one cancels without a fee.
ALTER TABLE tours
  ADD COLUMN IF NOT EXISTS below_min_fee_percent numeric NOT NULL DEFAULT 0
    CHECK (below_min_fee_percent >= 0 AND below_min_fee_percent <= 100);
