-- Migration 143 — FIN-PAY-1 (#880): collections and pay-outs in the finance ledger.
-- The ledger could only grow: booking postings and their reversals. This adds money that actually
-- arrives or leaves, so the credit chain works in the pilot (S1.9 / S1-104..107).
--
--  * ledger_entries.kind gains 'payment'. A payment posts one balanced entry; a wrong payment is
--    corrected by a 'reversal' entry (the existing immutability trigger forbids edits).
--  * ledger_lines.party_kind gains 'cash': the book owner's cash/bank account. It is platform-level
--    like platform_revenue, so it carries no agency id; the book (operator or DMC) says whose cash.
--    Collection (money in):  debit cash, credit the paying party.
--    Pay-out  (money out):   debit the paid party, credit cash.
--  * payments keeps the business facts of each movement, linked to its ledger entry. It is the row
--    that a reversal points at, and the row a payment approval queue item refers to.
--  * The operator may set a pay-out approval threshold (EUR); a pay-out above it waits for the owner.
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS payout_approval_threshold_eur numeric(14,2) NOT NULL DEFAULT 1000 CHECK (payout_approval_threshold_eur >= 0);

--  * A payment row is append-only in its financial fields; only state, reversal link and the
--    approval decision may change.
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_owner_id uuid REFERENCES agencies(id),            -- NULL = operator (BED4BOOK) book
  party_agency_id uuid NOT NULL REFERENCES agencies(id), -- the party that pays or is paid
  direction text NOT NULL CHECK (direction IN ('in','out')),
  amount numeric NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL REFERENCES currencies(code),
  method text CHECK (method IS NULL OR method IN ('transfer','cash','card')),
  reference text,
  prepayment boolean NOT NULL DEFAULT false,             -- allow an amount above the open balance
  state text NOT NULL DEFAULT 'posted' CHECK (state IN ('posted','pending_approval','reversed')),
  entry_id uuid REFERENCES ledger_entries(id),
  reversal_entry_id uuid REFERENCES ledger_entries(id),
  approval_id uuid REFERENCES approval_queue(id),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  CHECK ((state = 'reversed') = (reversal_entry_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS payments_book_party_idx ON payments(book_owner_id, party_agency_id, created_at);
CREATE INDEX IF NOT EXISTS payments_entry_idx ON payments(entry_id);

ALTER TABLE ledger_entries ADD COLUMN IF NOT EXISTS payment_id uuid REFERENCES payments(id);
CREATE INDEX IF NOT EXISTS ledger_entries_payment_idx ON ledger_entries(payment_id) WHERE payment_id IS NOT NULL;

-- Replace the kind checks without depending on the auto-generated constraint names (same pattern as 091).
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.ledger_entries'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%kind%'
              AND pg_get_constraintdef(oid) NOT LIKE '%reverses_id%' LOOP
    EXECUTE format('ALTER TABLE public.ledger_entries DROP CONSTRAINT %I', c.conname);
  END LOOP;
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.ledger_lines'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%party_kind%' LOOP
    EXECUTE format('ALTER TABLE public.ledger_lines DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_kind_check
  CHECK (kind IN ('booking','reversal','ai_cost','booking_cancel_penalty','payment'));
ALTER TABLE ledger_lines ADD CONSTRAINT ledger_lines_party_kind_check
  CHECK (party_kind IN ('dmc','sub','platform_revenue','expense','ai_provider_payable','cash'));
-- Platform-level parties carry no agency id; DMC and sub-agency lines always name their agency.
ALTER TABLE ledger_lines ADD CONSTRAINT ledger_lines_party_scope_check
  CHECK (CASE WHEN party_kind IN ('platform_revenue','expense','ai_provider_payable','cash') THEN party_agency_id IS NULL ELSE party_agency_id IS NOT NULL END);

-- The financial facts of a payment never change; a correction is a reversal entry.
CREATE OR REPLACE FUNCTION payment_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.book_owner_id IS DISTINCT FROM OLD.book_owner_id OR NEW.party_agency_id IS DISTINCT FROM OLD.party_agency_id
     OR NEW.direction IS DISTINCT FROM OLD.direction OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.prepayment IS DISTINCT FROM OLD.prepayment THEN
    RAISE EXCEPTION 'payment is append-only; post a reversing payment instead';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payments_immutable ON payments;
CREATE TRIGGER payments_immutable BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION payment_immutable();
DROP TRIGGER IF EXISTS payments_no_delete ON payments;
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments FOR EACH ROW EXECUTE FUNCTION ledger_immutable();
