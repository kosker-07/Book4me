-- Migration 135 — S1-031/S1-032 (#662): per-sub payment terms and the owner of a credit decision.
-- A sub-agency's own limit is decided by its DMC; the DMC's operator-set line covers the DMC plus every
-- sub-agency below it and is decided by the operator. NULL terms mean "not configured".
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS payment_terms_days smallint
  CHECK (payment_terms_days BETWEEN 0 AND 365);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS credit_approval_scope text
  CHECK (credit_approval_scope IN ('sub', 'dmc'));

-- Requests already waiting were sub-agency requests decided by their DMC.
UPDATE bookings SET credit_approval_scope = 'sub'
 WHERE status = 'awaiting_credit_approval' AND credit_approval_scope IS NULL;
