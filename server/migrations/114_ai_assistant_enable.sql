-- S1-172/S1-173 (AI2): the operator enables AI for a DMC and sets the package, quota, allowed scope
-- and seat limit. A DMC admin may then enable the assistant only for its own users inside those limits.
ALTER TABLE dmc_ai_settings
  ADD COLUMN IF NOT EXISTS assistant_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allowed_scope text NOT NULL DEFAULT 'read'
    CHECK (allowed_scope IN ('read','read_draft','read_action')),
  ADD COLUMN IF NOT EXISTS seat_quota integer
    CHECK (seat_quota IS NULL OR seat_quota >= 0);

CREATE TABLE IF NOT EXISTS ai_assistant_users (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  agency_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  scope text NOT NULL DEFAULT 'read' CHECK (scope IN ('read','read_draft','read_action')),
  enabled_by uuid REFERENCES users(id) ON DELETE SET NULL,
  enabled_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_assistant_users_agency_enabled_idx
  ON ai_assistant_users(agency_id) WHERE enabled;
