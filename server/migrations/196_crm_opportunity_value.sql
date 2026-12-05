-- Migration 196 — CRM-OPP-VALUE (#873, S1-182): deal value and currency on a pipeline opportunity.
--
-- The pipeline card shows the deal amount (S1-182 "customer, value, owner, next step"). value stays NULL
-- for an opportunity whose amount is not known yet; currency is an ISO-4217 code from server/reference.ts.
-- A deal amount only means something with a currency, so the two columns move together (B.1 CHECK).
-- numeric(15,3) holds the 3-decimal currencies (KWD/BHD/OMR/JOD); the request layer caps the decimals
-- at the currency's minor units and this check is the last line of defence.
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS value numeric(15,3);
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS currency char(3);
ALTER TABLE crm_opportunities ALTER COLUMN value TYPE numeric(15,3);

ALTER TABLE crm_opportunities DROP CONSTRAINT IF EXISTS crm_opportunities_value_non_negative;
ALTER TABLE crm_opportunities ADD CONSTRAINT crm_opportunities_value_non_negative
  CHECK (value IS NULL OR value >= 0);

ALTER TABLE crm_opportunities DROP CONSTRAINT IF EXISTS crm_opportunities_value_currency;
ALTER TABLE crm_opportunities ADD CONSTRAINT crm_opportunities_value_currency
  CHECK (value IS NULL OR currency IS NOT NULL);

ALTER TABLE crm_opportunities DROP CONSTRAINT IF EXISTS crm_opportunities_currency_format;
ALTER TABLE crm_opportunities ADD CONSTRAINT crm_opportunities_currency_format
  CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$');
