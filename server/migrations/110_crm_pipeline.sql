-- CRM2 (S1.21 §2, S1-182/S1-183): sales pipeline per DMC book.
--
-- An opportunity always belongs to one DMC book (agency_id) and to one account (account_agency_id),
-- which is either a sub-agency of that DMC or the DMC itself. Stages move forward only:
-- lead → meeting → offer → agreement → active_customer, or lost from any non-terminal stage.
-- Moving a stage restarts stage_since, the clock the stall escalation reads.
--
-- Number 110: the reservation on #361 first named 099, which is taken by #382/PR #397.
-- The DMC's CRM module opens through the normal permission matrix (contract ∩ package ∩ role ∩ toggle).

CREATE TABLE IF NOT EXISTS crm_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The DMC book that owns the account; a DMC only ever reads rows with its own agency_id.
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  account_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> ''),
  stage text NOT NULL DEFAULT 'lead'
    CHECK (stage IN ('lead', 'meeting', 'offer', 'agreement', 'active_customer', 'lost')),
  owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
  next_step text,
  -- When the row entered its current stage; a stage move resets it.
  stage_since timestamptz NOT NULL DEFAULT now(),
  lost_reason text CHECK (lost_reason IN ('price', 'no_product', 'competitor', 'no_answer', 'other')),
  lost_note text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- A lost item always carries its reason; 'other' always carries the note.
  CONSTRAINT crm_opportunities_lost_reason_required CHECK (stage <> 'lost' OR lost_reason IS NOT NULL),
  CONSTRAINT crm_opportunities_lost_note_required CHECK (lost_reason <> 'other' OR lost_note IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS crm_opportunities_book_idx ON crm_opportunities(agency_id, stage, stage_since);
CREATE INDEX IF NOT EXISTS crm_opportunities_account_idx ON crm_opportunities(account_agency_id);

-- Operator-set stall duration per DMC (days an item may stay in one stage before it is flagged).
CREATE TABLE IF NOT EXISTS crm_settings (
  agency_id uuid PRIMARY KEY REFERENCES agencies(id) ON DELETE CASCADE,
  stall_days integer NOT NULL DEFAULT 14 CHECK (stall_days >= 1 AND stall_days <= 365),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One escalation per opportunity and level (owner first, then the owner's manager), so a repeated run
-- never escalates the same item twice.
CREATE TABLE IF NOT EXISTS crm_stall_escalations (
  id bigserial PRIMARY KEY,
  opportunity_id uuid NOT NULL REFERENCES crm_opportunities(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('owner', 'manager')),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  escalated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crm_stall_escalations_once UNIQUE (opportunity_id, level)
);

-- S1-183: an opportunity's owner has a manager who is the second escalation step.
ALTER TABLE users ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES users(id) ON DELETE SET NULL;
