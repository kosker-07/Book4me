-- Migration 150 — FIN-PAY-1 follow-up (#880): a refused or expired pay-out approval closes its payment.
--
-- 143 let a pay-out over the threshold wait in approval_queue as 'pending_approval'. When the owner
-- rejected it, or the window expired, only the approval row changed: the payment waited forever and
-- /approve answered 409. 'rejected' is that terminal state — no ledger entry, no state change later.
--
-- 143 also guarded the financial facts of a payment but not method/reference, so they could be edited
-- after posting while the ledger entry kept the old text. Both are part of the record now.

DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.payments'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%pending_approval%' LOOP
    EXECUTE format('ALTER TABLE public.payments DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE payments ADD CONSTRAINT payments_state_check
  CHECK (state IN ('posted','pending_approval','reversed','rejected'));

CREATE OR REPLACE FUNCTION payment_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.book_owner_id IS DISTINCT FROM OLD.book_owner_id OR NEW.party_agency_id IS DISTINCT FROM OLD.party_agency_id
     OR NEW.direction IS DISTINCT FROM OLD.direction OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.prepayment IS DISTINCT FROM OLD.prepayment
     OR NEW.method IS DISTINCT FROM OLD.method OR NEW.reference IS DISTINCT FROM OLD.reference THEN
    RAISE EXCEPTION 'payment is append-only; post a reversing payment instead';
  END IF;
  -- The state machine is one-way: posted -> reversed, pending_approval -> posted | rejected.
  IF NEW.state IS DISTINCT FROM OLD.state
     AND NOT ((OLD.state = 'posted' AND NEW.state = 'reversed')
           OR (OLD.state = 'pending_approval' AND NEW.state IN ('posted','rejected'))) THEN
    RAISE EXCEPTION 'payment state % cannot move to %', OLD.state, NEW.state;
  END IF;
  RETURN NEW;
END $$;
