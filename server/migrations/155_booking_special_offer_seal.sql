-- S1-259: "Special Offer" seal frozen on the booking at creation.
-- The seal marks a product the selling DMC owns itself and published to its own sub-agencies. The server
-- decides it (source = publication AND hotel owner = buyer's parent DMC AND owner is not the platform), so the
-- proforma/voucher are printed from this immutable booking column and never from client input. Re-runnable.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS special_offer_seal boolean NOT NULL DEFAULT false;
