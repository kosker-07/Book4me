-- Migration 207 — record the authenticated sender signal on the inbound mail itself (S1-186 complaint-mail routing).
--
-- Migration 206 records sender_address/sender_verified on crm_mail_triage triage rows. The lead requires the
-- authenticated sender signal to be persisted on email_inbox at intake and enforced before either automatic
-- linking path (booking reference, or sender + stay dates), so an unverified sender never opens a case.
-- handleInbound() computes and stores this flag when the mail is received; routeComplaintMail() reads it and
-- refuses to link (triage instead) when the sender is not verified.
ALTER TABLE email_inbox
  ADD COLUMN IF NOT EXISTS sender_verified boolean NOT NULL DEFAULT false;
