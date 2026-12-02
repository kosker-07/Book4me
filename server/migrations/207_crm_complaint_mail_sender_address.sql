-- Migration 207 — crm_mail_triage: record sender_address on triage rows (S1-186 complaint-mail routing).
--
-- Migration 206 widened the crm_mail_triage reason CHECK to include routing_error; this file adds the
-- sender_address column so the operator sees the sender identity on the triage list without joining
-- email_inbox. IF NOT EXISTS keeps it idempotent where migration 206 on a fresh database already added
-- the column.

ALTER TABLE crm_mail_triage
  ADD COLUMN IF NOT EXISTS sender_address text;
