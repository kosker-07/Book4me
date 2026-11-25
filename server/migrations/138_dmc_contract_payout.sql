-- S1-102 (PAYSCHED-2): a DMC contract may move its payout date away from the default
-- (first Friday on/after check-out + 14 days). The contract keeps the rule in two fields so the
-- default stays a single, implicit convention: both NULL means "use the default".
--
-- due date = first `payout_weekday` (ISO 1 = Monday .. 7 = Sunday) on/after
--             check_out + `payout_offset_days`
--
-- The two fields are set together or not at all; the database refuses a half-set pair so no
-- code path can store a rule the payment schedule cannot read.

ALTER TABLE dmc_contracts ADD COLUMN IF NOT EXISTS payout_offset_days integer;
ALTER TABLE dmc_contracts ADD COLUMN IF NOT EXISTS payout_weekday integer;

ALTER TABLE dmc_contracts DROP CONSTRAINT IF EXISTS dmc_contracts_payout_pair;
ALTER TABLE dmc_contracts ADD CONSTRAINT dmc_contracts_payout_pair
  CHECK ((payout_offset_days IS NULL) = (payout_weekday IS NULL));

ALTER TABLE dmc_contracts DROP CONSTRAINT IF EXISTS dmc_contracts_payout_offset_range;
ALTER TABLE dmc_contracts ADD CONSTRAINT dmc_contracts_payout_offset_range
  CHECK (payout_offset_days IS NULL OR payout_offset_days BETWEEN 0 AND 180);

ALTER TABLE dmc_contracts DROP CONSTRAINT IF EXISTS dmc_contracts_payout_weekday_range;
ALTER TABLE dmc_contracts ADD CONSTRAINT dmc_contracts_payout_weekday_range
  CHECK (payout_weekday IS NULL OR payout_weekday BETWEEN 1 AND 7);
