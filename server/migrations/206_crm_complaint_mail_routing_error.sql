-- Migration 206 — allow routing_error as a crm_mail_triage reason (S1-186 complaint-mail routing).
--
-- Migration 192 created crm_mail_triage without routing_error; migrations are immutable once applied, so
-- the reason set is widened here instead of editing 192.

ALTER TABLE crm_mail_triage
  DROP CONSTRAINT crm_mail_triage_reason_check;
ALTER TABLE crm_mail_triage
  ADD CONSTRAINT crm_mail_triage_reason_check
  CHECK (reason IN ('unmatched', 'ambiguous', 'reference_not_authorized', 'sla_not_configured', 'no_owner', 'routing_error'));
