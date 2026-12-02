-- Migration 206 — allow routing_error as a crm_mail_triage reason and record the sender on triage rows (S1-186 complaint-mail routing).
--
-- Migration 192 created crm_mail_triage without routing_error; migrations are immutable once applied, so
-- the reason set is widened here instead of editing 192. The sender_address column (formerly migration 207)
-- and the sender_verified flag are added here so the operator sees the sender identity and whether it could
-- be verified on the triage list without joining email_inbox.

ALTER TABLE crm_mail_triage
  DROP CONSTRAINT crm_mail_triage_reason_check;
ALTER TABLE crm_mail_triage
  ADD CONSTRAINT crm_mail_triage_reason_check
  CHECK (reason IN ('unmatched', 'ambiguous', 'reference_not_authorized', 'sla_not_configured', 'no_owner', 'routing_error'));

ALTER TABLE crm_mail_triage
  ADD COLUMN IF NOT EXISTS sender_address text;
ALTER TABLE crm_mail_triage
  ADD COLUMN IF NOT EXISTS sender_verified boolean NOT NULL DEFAULT false;
