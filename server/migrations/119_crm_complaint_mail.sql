-- Migration 119 — CRM4b complaint-mail routing (S1-186, reserved 119 by #489).
--
-- An inbound complaint e-mail either becomes a CRM case on exactly one booking or lands on the operator
-- triage list. The case remembers the inbox row it came from (origin_inbox_id) so the same mail can never
-- open a second case. Nothing is ever attached to a guessed booking: no reference, more than one candidate,
-- or a reference the sender is not entitled to all go to crm_mail_triage with the reason and the candidates.

ALTER TABLE crm_cases ADD COLUMN IF NOT EXISTS origin_inbox_id uuid REFERENCES email_inbox(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_cases_origin_inbox_idx ON crm_cases(origin_inbox_id) WHERE origin_inbox_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS crm_mail_triage (
  inbox_id uuid PRIMARY KEY REFERENCES email_inbox(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('unmatched', 'ambiguous', 'reference_not_authorized', 'sla_not_configured')),
  candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
