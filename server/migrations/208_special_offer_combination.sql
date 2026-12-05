-- 208: S1-380 (#1581) — the contract's discount order and combination rule on special offers.
-- Backward compatible, re-runnable: every new column is nullable or defaulted, so existing offers keep
-- "the single best one wins".
-- combine_group: offers of one group do not accumulate (best one only). apply_order: calculation step.
-- amount: a fixed amount off one room night, instead of pct. cascades_on: only on top of that offer.
ALTER TABLE special_offers ADD COLUMN IF NOT EXISTS combine_group text;
ALTER TABLE special_offers ADD COLUMN IF NOT EXISTS apply_order integer NOT NULL DEFAULT 0;
ALTER TABLE special_offers ADD COLUMN IF NOT EXISTS amount numeric(12,2);
ALTER TABLE special_offers ADD COLUMN IF NOT EXISTS cascades_on uuid;
ALTER TABLE special_offers ALTER COLUMN pct DROP NOT NULL;

-- contract_id: the offer prices only that contract's rate plans; NULL = every contract, as before.
ALTER TABLE special_offers ADD COLUMN IF NOT EXISTS contract_id uuid REFERENCES hotel_contracts(id) ON DELETE CASCADE;
-- Every offer applied to the booking, in calculation order: [{id, pct|amount, order}].
ALTER TABLE booking_price_snapshots ADD COLUMN IF NOT EXISTS special_offer_stack jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'special_offers'::regclass AND conname = 'special_offers_value_check') THEN
    ALTER TABLE special_offers ADD CONSTRAINT special_offers_value_check
      CHECK ((pct IS NULL) <> (amount IS NULL) AND (amount IS NULL OR amount > 0) AND apply_order >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'special_offers'::regclass AND conname = 'special_offers_cascades_on_fk') THEN
    ALTER TABLE special_offers ADD CONSTRAINT special_offers_cascades_on_fk
      FOREIGN KEY (cascades_on, hotel_id) REFERENCES special_offers(id, hotel_id);
  END IF;
END;
$$;
