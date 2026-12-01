-- Migration 198 — S4-016 special offer amount (recorded in DB but missing from filesystem).
-- A special offer can be either a percentage (pct) or a flat amount (amount_minor).
-- The amount_minor is in the hotel's currency minor units; it applies per room per night
-- and is combined with the net price the same way a percentage is (net + amount).
-- The 'combinable' flag marks an amount offer as stackable with other active offers
-- on the same room/night (a percentage offer is never combinable).
-- Only one of pct or amount_minor may be non-null; the DB enforces this.

ALTER TABLE public.special_offers
  ADD COLUMN IF NOT EXISTS amount_minor bigint,
  ADD COLUMN IF NOT EXISTS combinable boolean NOT NULL DEFAULT false;

-- amount_minor must be positive when set
ALTER TABLE public.special_offers
  DROP CONSTRAINT IF EXISTS special_offers_amount_minor_check;
ALTER TABLE public.special_offers
  ADD CONSTRAINT special_offers_amount_minor_check
  CHECK (((amount_minor IS NULL) OR (amount_minor > 0)));

-- exactly one of pct or amount_minor must be set
ALTER TABLE public.special_offers
  DROP CONSTRAINT IF EXISTS special_offers_one_discount;
ALTER TABLE public.special_offers
  ADD CONSTRAINT special_offers_one_discount
  CHECK ((((pct IS NOT NULL) AND (amount_minor IS NULL)) OR ((pct IS NULL) AND (amount_minor IS NOT NULL))));
