-- F7 (S1-063): opaque operator credentials scoped to one DMC.
CREATE TABLE IF NOT EXISTS operator_support_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_digest text NOT NULL UNIQUE,
  operator_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  token_version integer NOT NULL,
  expires_at timestamptz NOT NULL
);
