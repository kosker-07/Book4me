-- CRM5 (S1-188, S1.21 §S1.21): post-stay satisfaction surveys, the score events they fan out,
-- the low-score alerts, and the thresholds that decide them.
-- Slice A is the scoring core (responses -> score events -> aggregates -> alerts + visibility).
-- Slice B is the trigger and the mail (invitations). Both live in this one migration so the
-- scoring contract and its trigger cannot be deployed apart.
-- Issue #381 overrides docs/analysis/CRM5_surveys.md on one point: the scale is 1-5, not the doc's 0-10 NPS.
-- Numbering: the issue reserves 113, but 113_dmc_ai_settings.sql already exists on the open branches
-- feature/ai2-assistant-enable and feature/aic2-package-fee-model-cap, so this slice takes the next free
-- number above the global maximum (135_credit_chain_terms.sql). Reported on #381.

-- The guest has to agree to be asked at all. Default false: no consent column value means no guest mail.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS guest_survey_consent boolean NOT NULL DEFAULT false;

-- One active template per audience per language. Body/subject are data so the wording can change without a
-- deploy. The language is the buyer agency's agencies.document_language; 'en' is the fallback.
CREATE TABLE IF NOT EXISTS survey_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL CHECK (audience IN ('buyer','guest')),
  lang text NOT NULL DEFAULT 'en' CHECK (lang IN ('tr','en','ar','ru')),
  subject text NOT NULL,
  body text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (audience, lang)
);

-- One invitation per (booking, audience). The UNIQUE key is what makes the planner idempotent even
-- when two workers race; `token` is the only credential the answer link carries, so it is unique too.
-- `expires_at` closes the answer link after 30 days so old submissions cannot change current scores.
-- PostgreSQL does not allow column references in DEFAULT expressions, so `expires_at` is added as a
-- plain column and backfilled separately; the planner sets it explicitly on insert.
CREATE TABLE IF NOT EXISTS survey_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  audience text NOT NULL CHECK (audience IN ('buyer','guest')),
  template_id uuid REFERENCES survey_templates(id) ON DELETE SET NULL,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  recipient_email text,
  send_on date NOT NULL,
  expires_at date,
  state text NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled','sent','failed')),
  skip_reason text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, audience)
);
-- Add `expires_at` to existing tables created before this column existed (send_on + 30 days).
ALTER TABLE survey_invitations ADD COLUMN IF NOT EXISTS expires_at date;
UPDATE survey_invitations SET expires_at = (send_on + interval '30 days')::date WHERE expires_at IS NULL;
ALTER TABLE survey_invitations ALTER COLUMN expires_at SET NOT NULL;
CREATE INDEX IF NOT EXISTS survey_invitations_due_idx ON survey_invitations (state, send_on);

-- One answer per invitation: the UNIQUE on invitation_id is what turns a second submit into a no-op
-- at the database level, so the 409 does not depend on the route remembering to check first.
CREATE TABLE IF NOT EXISTS survey_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid NOT NULL UNIQUE REFERENCES survey_invitations(id) ON DELETE CASCADE,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment text,
  comment_consent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per (response, subject). A subject exists only if the booking really has it, so a direct
-- stay writes no supplier row. subject_id is text because a supplier subject is a supplier code.
CREATE TABLE IF NOT EXISTS crm_score_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES survey_responses(id) ON DELETE CASCADE,
  subject_kind text NOT NULL CHECK (subject_kind IN ('hotel','supplier','dmc','agency')),
  subject_id text NOT NULL,
  score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (response_id, subject_kind, subject_id)
);
CREATE INDEX IF NOT EXISTS crm_score_events_subject_idx ON crm_score_events (subject_kind, subject_id, occurred_at DESC);

-- Thresholds are data, in one row, editable by the operator later. docs/analysis/CRM5_surveys.md §7
-- puts them in platform_settings; that table has fixed columns and no key/value slot, so per the
-- tech lead's ruling on #381 this slice uses its own one-row table and leaves platform_settings alone.
CREATE TABLE IF NOT EXISTS crm_score_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  thresholds jsonb NOT NULL DEFAULT '{"singleLow": 3, "windowDays": 90, "minResponsesPerPeriod": 3}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO crm_score_settings(id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- The alert itself. event_key carries subject and UTC day, so its UNIQUE index is the whole dedupe
-- rule (one alert per subject per day) and a re-evaluation is a no-op rather than a second alert.
CREATE TABLE IF NOT EXISTS crm_score_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_kind text NOT NULL CHECK (subject_kind IN ('hotel','supplier','dmc','agency')),
  subject_id text NOT NULL,
  rule text NOT NULL CHECK (rule IN ('single_low','persistent_low')),
  score numeric NOT NULL,
  responses integer,
  period_key date,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','ack','dismissed')),
  event_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  ack_by uuid REFERENCES users(id),
  ack_at timestamptz
);
CREATE INDEX IF NOT EXISTS crm_score_alerts_subject_idx ON crm_score_alerts (subject_kind, subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS crm_score_alerts_state_idx ON crm_score_alerts (state, created_at DESC);
