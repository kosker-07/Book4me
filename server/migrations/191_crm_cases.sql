-- Migration 100 — CRM4a booking cases (S1.21 §4, S1-185/S1-187).
--
-- A case is always tied to one booking. The DMC that sold the booking (the booking agency's parent DMC)
-- is the buyer; the DMC that owns the hotel is the seller. Stages move forward only:
--   opened → investigating → supplier_informed → resolved → closed
-- The SLA target per priority is an operator setting (crm_case_sla); a case past due_at is escalated by
-- a job, first to the assignee's manager ("authorised"), then to the DMC owner at the top of the
-- reporting line. No duration is hard-coded in code.
--
-- Reserved number 100 by #362; 110 is the CRM2 pipeline.

CREATE TABLE IF NOT EXISTS crm_case_sla (
  -- NULL agency_id is the platform default; a row per agency overrides it.
  agency_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  priority text NOT NULL CHECK (priority IN ('low', 'normal', 'high')),
  hours integer NOT NULL CHECK (hours BETWEEN 1 AND 720),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_case_sla_platform_idx ON crm_case_sla(priority) WHERE agency_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_case_sla_tenant_idx ON crm_case_sla(agency_id, priority) WHERE agency_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS crm_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The buyer DMC book; a DMC only ever reads its own cases and the ones it sells.
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  -- The seller DMC (owner of the booked hotel).
  counterpart_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (btrim(subject) <> ''),
  description text,
  priority text NOT NULL CHECK (priority IN ('low', 'normal', 'high')),
  stage text NOT NULL DEFAULT 'opened'
    CHECK (stage IN ('opened', 'investigating', 'supplier_informed', 'resolved', 'closed')),
  sla_hours integer NOT NULL CHECK (sla_hours > 0),
  due_at timestamptz NOT NULL,
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  escalation_level text NOT NULL DEFAULT 'none' CHECK (escalation_level IN ('none', 'authorised', 'owner')),
  escalation_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_cases_book_idx ON crm_cases(agency_id, stage);
CREATE INDEX IF NOT EXISTS crm_cases_counterpart_idx ON crm_cases(counterpart_agency_id);
CREATE INDEX IF NOT EXISTS crm_cases_booking_idx ON crm_cases(booking_id);
CREATE INDEX IF NOT EXISTS crm_cases_open_due_idx ON crm_cases(due_at)
  WHERE stage IN ('opened', 'investigating', 'supplier_informed');

CREATE TABLE IF NOT EXISTS crm_case_events (
  id bigserial PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES crm_cases(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('created', 'stage_changed', 'escalated')),
  from_stage text,
  to_stage text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_case_events_case_idx ON crm_case_events(case_id, created_at);

CREATE TABLE IF NOT EXISTS crm_case_escalations (
  id bigserial PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES crm_cases(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('authorised', 'owner')),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  escalated_at timestamptz NOT NULL DEFAULT now(),
  -- One escalation per level per case: the job never repeats a level.
  UNIQUE (case_id, level)
);
