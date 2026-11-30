-- Migration 196 — CRM-OPP-VALUE (#922, S1-182): deal value and currency on a pipeline opportunity.
--
-- The pipeline card shows the deal amount (S1-182 "customer, value, owner, next step"). value stays NULL
-- for an opportunity whose amount is not known yet; currency is an ISO-4217 code from server/reference.ts.
-- The request layer also refuses a negative amount; this check is the last line of defence.
-- Three-decimal currencies (KWD, BHD, OMR, JOD) need numeric(15,3); other columns unchanged.

-- Ensure value column exists with correct precision (15,3) for three-decimal currencies
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'crm_opportunities' AND column_name = 'value') THEN
    -- Check if column is numeric(14,2) and needs to be changed to numeric(15,3)
    IF (SELECT numeric_precision FROM information_schema.columns WHERE table_name = 'crm_opportunities' AND column_name = 'value') = 14
       AND (SELECT numeric_scale FROM information_schema.columns WHERE table_name = 'crm_opportunities' AND column_name = 'value') = 2
    THEN
      ALTER TABLE crm_opportunities ALTER COLUMN value TYPE numeric(15,3);
    END IF;
  ELSE
    ALTER TABLE crm_opportunities ADD COLUMN value numeric(15,3);
  END IF;
END $$;

-- Add currency column if not exists
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS currency char(3);

-- Add constraints idempotently (safe to re-run)
ALTER TABLE crm_opportunities DROP CONSTRAINT IF EXISTS crm_opportunities_value_non_negative;
ALTER TABLE crm_opportunities ADD CONSTRAINT crm_opportunities_value_non_negative
  CHECK (value IS NULL OR value >= 0);

ALTER TABLE crm_opportunities DROP CONSTRAINT IF EXISTS crm_opportunities_currency_known;
ALTER TABLE crm_opportunities ADD CONSTRAINT crm_opportunities_currency_known
  CHECK (currency IS NULL OR currency IN (
    'EUR','USD','GBP','TRY','CHF','JPY','CNY','RUB','AED','SAR','QAR','KWD','BHD','OMR','JOD',
    'ILS','EGP','AZN','GEL','KZT','UAH','PLN','CZK','HUF','RON','BGN','SEK','NOK','DKK',
    'CAD','AUD','INR'
  ));

ALTER TABLE crm_opportunities DROP CONSTRAINT IF EXISTS crm_opportunities_value_needs_currency;
ALTER TABLE crm_opportunities ADD CONSTRAINT crm_opportunities_value_needs_currency
  CHECK (value IS NULL OR currency IS NOT NULL);
