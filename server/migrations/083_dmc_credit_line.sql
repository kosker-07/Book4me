-- C2b (S1-030): the operator sets the DMC (master agency) credit line — limit, currency and due days.
--
-- S1.4 level 1, "Operator → DMC": "the operator sets the DMC credit limit, available balance, currency
-- and payment due date." The available balance is derived from open exposure at read time, so it has no
-- column here. credit_limit_eur stays the SUB-agency column (030_credit_limit_approval.sql) and is not
-- touched by this slice: the DMC-level limit is a separate column, not a rename.
--
-- Additive only: three nullable/defaulted columns and their checks. Existing rows read as
-- credit_limit NULL (no limit), credit_currency 'EUR', payment_due_days NULL (no due date).
-- credit_currency uses the same char(3) type as currencies.code and fx_rates.currency.

ALTER TABLE agencies
  ADD COLUMN IF NOT EXISTS credit_limit numeric(14,2),
  ADD COLUMN IF NOT EXISTS credit_currency char(3) NOT NULL DEFAULT 'EUR',
  ADD COLUMN IF NOT EXISTS payment_due_days integer;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_credit_limit_non_negative') THEN
    ALTER TABLE agencies ADD CONSTRAINT agencies_credit_limit_non_negative
      CHECK (credit_limit IS NULL OR credit_limit >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_payment_due_days_non_negative') THEN
    ALTER TABLE agencies ADD CONSTRAINT agencies_payment_due_days_non_negative
      CHECK (payment_due_days IS NULL OR payment_due_days >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agencies_credit_currency_fk') THEN
    ALTER TABLE agencies ADD CONSTRAINT agencies_credit_currency_fk
      FOREIGN KEY (credit_currency) REFERENCES currencies(code);
  END IF;
END $$;
