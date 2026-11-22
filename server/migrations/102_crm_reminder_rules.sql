-- CRM3 (S1-184, S1.21 §3): rule-based follow-up and reminder e-mails.
-- Rules are owned by one scope: owner_agency_id NULL = the operator's platform CRM; a DMC id = that DMC's own CRM.
-- One rule per trigger per scope. Durations are data (days_before), never hard-coded.
CREATE TABLE IF NOT EXISTS crm_reminder_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  trigger text NOT NULL CHECK (trigger IN ('contract_ending','payment_due')),
  days_before integer NOT NULL CHECK (days_before BETWEEN 1 AND 365),
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_reminder_rules_scope_uq
  ON crm_reminder_rules ((COALESCE(owner_agency_id::text, 'platform')), trigger);

-- One row per subject and period. The unique index is what makes "never twice for the same subject/period" true
-- even when the planner runs repeatedly or two workers race.
CREATE TABLE IF NOT EXISTS crm_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES crm_reminder_rules(id) ON DELETE CASCADE,
  owner_agency_id uuid REFERENCES agencies(id),
  subject_type text NOT NULL CHECK (subject_type IN ('contract','booking')),
  subject_id uuid NOT NULL,
  recipient_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  period_key date NOT NULL,
  send_on date NOT NULL,
  state text NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled','sent','skipped')),
  skip_reason text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rule_id, subject_type, subject_id, period_key)
);
CREATE INDEX IF NOT EXISTS crm_reminders_due_idx ON crm_reminders (state, send_on);
CREATE INDEX IF NOT EXISTS crm_reminders_owner_idx ON crm_reminders (owner_agency_id, created_at DESC);
CREATE INDEX IF NOT EXISTS crm_reminders_rule_idx ON crm_reminders (rule_id, send_on DESC);
