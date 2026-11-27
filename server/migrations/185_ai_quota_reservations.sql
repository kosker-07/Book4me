-- #1291 ASSIST-TENANT-1: a tenant run reserves its share of the DMC daily token quota before the
-- first model call. Without the reservation two parallel DMC/sub-agency runs each read the same
-- remaining allowance and both spend it. A reservation is released when its run ends (done, budget,
-- step limit or failure), so finished runs are counted by their real tokens in ai_runs.
CREATE TABLE IF NOT EXISTS ai_quota_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quota_owner_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  budget integer NOT NULL CHECK (budget > 0),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE INDEX IF NOT EXISTS ai_quota_reservations_open_idx
  ON ai_quota_reservations (quota_owner_id, created_at DESC) WHERE state = 'reserved';
