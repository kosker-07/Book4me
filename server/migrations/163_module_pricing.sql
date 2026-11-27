-- S1.6 module pricing (S1-054, S1-055, S1-056).
--
-- Price data lives on the existing F2 matrix: `package_modules` gains the four price columns, and
-- `agency_module_prices` holds the per-DMC override of those columns. There is no second module
-- matrix: a price row only exists for a package x module cell, or for one agency's cell.
--
-- `module_price_catalogue` is the seeded default (S1-055): every module starts free except
-- RateRelay/rebooking, which starts as `success_fee` and off. No amount is seeded: the owner sets
-- monthly amounts and success-fee percentages through the panel/API.
--
-- S1-056 needs one more ledger kind. Keep every earlier kind (091 `ai_cost`, 092
-- `booking_cancel_penalty`, 143 `payment` from #913) by matching the check by definition, exactly
-- like 092 does. 'payment' is listed even though 143 is not on this branch yet: 143 runs before
-- 163 on a merged base, and dropping it here would break every payment posting.

CREATE TABLE IF NOT EXISTS module_price_catalogue (
  module text PRIMARY KEY,
  price_type text NOT NULL DEFAULT 'free',
  monthly_amount numeric(14,2),
  success_fee_pct numeric(5,2),
  currency char(3) NOT NULL DEFAULT 'EUR',
  enabled_default boolean NOT NULL DEFAULT true,
  CHECK (price_type IN ('free','monthly','success_fee','monthly_plus_success_fee')),
  CHECK ((price_type IN ('monthly','monthly_plus_success_fee')) = (monthly_amount IS NOT NULL)),
  CHECK (monthly_amount IS NULL OR monthly_amount > 0),
  CHECK (price_type IN ('success_fee','monthly_plus_success_fee') OR success_fee_pct IS NULL),
  CHECK (success_fee_pct IS NULL OR (success_fee_pct > 0 AND success_fee_pct <= 100))
);

INSERT INTO module_price_catalogue(module, price_type, enabled_default) VALUES
  ('hotel','free',true), ('transfer','free',true), ('flight','free',true), ('tour','free',true),
  ('finance','free',true), ('reservations','free',true), ('reports','free',true), ('agent','free',true),
  ('crm','free',false), ('hr','free',false), ('benchmark','free',false),
  ('rate_relay','success_fee',false)
ON CONFLICT (module) DO NOTHING;

ALTER TABLE package_modules ADD COLUMN IF NOT EXISTS price_type text NOT NULL DEFAULT 'free';
ALTER TABLE package_modules ADD COLUMN IF NOT EXISTS monthly_amount numeric(14,2);
ALTER TABLE package_modules ADD COLUMN IF NOT EXISTS success_fee_pct numeric(5,2);
ALTER TABLE package_modules ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'EUR';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'package_modules_price_type_check') THEN
    ALTER TABLE package_modules ADD CONSTRAINT package_modules_price_type_check
      CHECK (price_type IN ('free','monthly','success_fee','monthly_plus_success_fee'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'package_modules_price_shape_check') THEN
    ALTER TABLE package_modules ADD CONSTRAINT package_modules_price_shape_check CHECK (
      (price_type IN ('monthly','monthly_plus_success_fee')) = (monthly_amount IS NOT NULL)
      AND (monthly_amount IS NULL OR monthly_amount > 0)
      AND (price_type IN ('success_fee','monthly_plus_success_fee') OR success_fee_pct IS NULL)
      AND (success_fee_pct IS NULL OR (success_fee_pct > 0 AND success_fee_pct <= 100)));
  END IF;
END $$;

-- Per-DMC override. A row here replaces the package price for that agency; it never changes access,
-- so it is kept apart from `agency_module_toggles` (which owns the enable flag).
CREATE TABLE IF NOT EXISTS agency_module_prices (
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  module text NOT NULL,
  price_type text NOT NULL DEFAULT 'free',
  monthly_amount numeric(14,2),
  success_fee_pct numeric(5,2),
  currency char(3) NOT NULL DEFAULT 'EUR',
  PRIMARY KEY (agency_id, module),
  CHECK (price_type IN ('free','monthly','success_fee','monthly_plus_success_fee')),
  CHECK ((price_type IN ('monthly','monthly_plus_success_fee')) = (monthly_amount IS NOT NULL)),
  CHECK (monthly_amount IS NULL OR monthly_amount > 0),
  CHECK (price_type IN ('success_fee','monthly_plus_success_fee') OR success_fee_pct IS NULL),
  CHECK (success_fee_pct IS NULL OR (success_fee_pct > 0 AND success_fee_pct <= 100))
);

ALTER TABLE ledger_entries ADD COLUMN IF NOT EXISTS rebooking_ref uuid;
CREATE UNIQUE INDEX IF NOT EXISTS ledger_entries_rebooking_once
  ON ledger_entries(rebooking_ref) WHERE kind = 'rebooking_success_fee';

DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.ledger_entries'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%kind%'
              AND pg_get_constraintdef(oid) NOT LIKE '%reverses_id%' LOOP
    EXECUTE format('ALTER TABLE public.ledger_entries DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_kind_check
  CHECK (kind IN ('booking','reversal','ai_cost','booking_cancel_penalty','payment','rebooking_success_fee'));
