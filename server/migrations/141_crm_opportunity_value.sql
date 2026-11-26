-- Migration 141 — CRM-OPP-VALUE (#873, S1-182): deal value and currency on a pipeline opportunity.
--
-- The pipeline card shows the deal amount (S1-182 "customer, value, owner, next step"). value stays NULL
-- for an opportunity whose amount is not known yet; currency is an ISO-4217 code from server/reference.ts.
-- The request layer also refuses a negative amount; this check is the last line of defence.
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS value numeric(14,2);
ALTER TABLE crm_opportunities ADD COLUMN IF NOT EXISTS currency char(3);

ALTER TABLE crm_opportunities DROP CONSTRAINT IF EXISTS crm_opportunities_value_non_negative;
ALTER TABLE crm_opportunities ADD CONSTRAINT crm_opportunities_value_non_negative
  CHECK (value IS NULL OR value >= 0);
