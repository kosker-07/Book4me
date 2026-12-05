-- INV-CAL-API-1 (#1542): special offers can be a fixed amount instead of a percentage,
-- and can be marked as combinable with other offers.
-- Exactly one of pct / amount_minor must be provided (pct is now nullable).
-- Migration 085 had: pct numeric NOT NULL CHECK (pct > 0 AND pct <= 100)

ALTER TABLE public.special_offers
  ADD COLUMN IF NOT EXISTS amount_minor bigint,
  ADD COLUMN IF NOT EXISTS combinable boolean NOT NULL DEFAULT false;

-- Make pct nullable so we can have amount-only offers
ALTER TABLE public.special_offers ALTER COLUMN pct DROP NOT NULL;

-- Drop the old CHECK and add the new one: exactly one of pct / amount_minor
ALTER TABLE public.special_offers DROP CONSTRAINT IF EXISTS special_offers_pct_check;
ALTER TABLE public.special_offers DROP CONSTRAINT IF EXISTS special_offers_pct_or_amount_check;
ALTER TABLE public.special_offers ADD CONSTRAINT special_offers_pct_or_amount_check
  CHECK (
    (pct IS NOT NULL AND amount_minor IS NULL AND pct > 0 AND pct <= 100)
    OR (pct IS NULL AND amount_minor IS NOT NULL AND amount_minor > 0)
  );
