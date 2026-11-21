-- Migration 091 — AI operating cost and owner-only approvals (MA1, PR #322).
-- Reservation (Claude, 20 Nov 2026): 088 is reserved for #309 (Hotelbeds); 089/090 stay free for the
-- in-flight PRs ahead of this one. MA1 therefore takes 091, and its mutation id is M93.
--  * ledger_entries.kind gains 'ai_cost': the Anthropic spend of every model call is booked on the operator's book
--    (book_owner_id NULL), never on a DMC's book, so the owner can read one AI cost line.
--  * ledger_lines.party_kind gains 'expense' and 'ai_provider_payable' (TECH LEAD decision, 20 Nov 2026, S2 A2):
--    both are platform-level party kinds, like platform_revenue, and carry no agency id.
--    An ai_cost entry debits 'expense' and credits 'ai_provider_payable' (cost incurred, owed to the AI provider),
--    so it stays balanced by the 050 trigger. It never touches platform_revenue: AI spend is not revenue.
--  * approval_queue.owner_only marks money-out (loss-making) approvals: only the owner (system_admin) may approve.
ALTER TABLE approval_queue ADD COLUMN IF NOT EXISTS owner_only boolean NOT NULL DEFAULT false;

-- Replace the kind checks without depending on the auto-generated constraint name.
-- Existing installs spell them either 'kind IN (...)' or 'kind = ANY (ARRAY[...])', so match both forms.
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.ledger_entries'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%kind%'
              AND pg_get_constraintdef(oid) NOT LIKE '%reverses_id%' LOOP
    EXECUTE format('ALTER TABLE public.ledger_entries DROP CONSTRAINT %I', c.conname);
  END LOOP;
  -- Covers the party-kind check and the older 'platform_revenue iff no agency' check it is replaced by.
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.ledger_lines'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%party_kind%' LOOP
    EXECUTE format('ALTER TABLE public.ledger_lines DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_kind_check
  CHECK (kind IN ('booking','reversal','ai_cost'));
ALTER TABLE ledger_lines ADD CONSTRAINT ledger_lines_party_kind_check
  CHECK (party_kind IN ('dmc','sub','platform_revenue','expense','ai_provider_payable'));
-- Platform-level parties carry no agency id; DMC and sub-agency lines always name their agency.
ALTER TABLE ledger_lines ADD CONSTRAINT ledger_lines_party_scope_check
  CHECK (CASE WHEN party_kind IN ('platform_revenue','expense','ai_provider_payable') THEN party_agency_id IS NULL ELSE party_agency_id IS NOT NULL END);

CREATE INDEX IF NOT EXISTS ledger_entries_ai_cost_idx ON ledger_entries(posted_at DESC) WHERE kind = 'ai_cost';
CREATE INDEX IF NOT EXISTS approval_queue_owner_only_idx ON approval_queue(owner_only, state) WHERE owner_only;
