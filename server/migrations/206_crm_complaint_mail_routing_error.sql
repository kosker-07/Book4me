-- Migration 206 — allow routing_error and sender_unverified as crm_mail_triage reasons, record the sender on
-- triage rows, and persist the authenticated sender signal on the inbound mail itself (S1-186 complaint-mail routing).
--
-- Migration 192 created crm_mail_triage without routing_error; migrations are immutable once applied, so
-- the reason set is widened here instead of editing 192. The sender_address column and the sender_verified
-- flag are added here so the operator sees the sender identity and whether it could be verified on the triage
-- list without joining email_inbox. email_inbox.sender_verified lives here (the lead reserved 206 for this
-- change; migration 207 is deleted) and is set from Authentication-Results (dkim/spf pass, domain = From
-- domain) at intake by handleInbound().

ALTER TABLE email_inbox
  ADD COLUMN IF NOT EXISTS sender_verified boolean NOT NULL DEFAULT false;

ALTER TABLE crm_mail_triage
  DROP CONSTRAINT crm_mail_triage_reason_check;
ALTER TABLE crm_mail_triage
  ADD CONSTRAINT crm_mail_triage_reason_check
  CHECK (reason IN ('unmatched', 'ambiguous', 'reference_not_authorized', 'sla_not_configured', 'no_owner', 'routing_error', 'sender_unverified'));

ALTER TABLE crm_mail_triage
  ADD COLUMN IF NOT EXISTS sender_address text;
ALTER TABLE crm_mail_triage
  ADD COLUMN IF NOT EXISTS sender_verified boolean NOT NULL DEFAULT false;
