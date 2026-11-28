-- #1198 S2 A2: a run reserves its share of the DMC monthly token quota before a model call.
-- Without the reservation every parallel run reads the same remaining allowance and all of them call
-- the provider. One row per model call: the budget is the share of the month the call may spend, and
-- the row is released when the call is metered (spent = its real tokens) or when the run ends without
-- a reply. A released row no longer holds anything.
CREATE TABLE IF NOT EXISTS ai_monthly_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES ai_runs(id) ON DELETE CASCADE,
  call_no int NOT NULL CHECK (call_no > 0),
  budget bigint NOT NULL CHECK (budget >= 0),
  spent bigint CHECK (spent IS NULL OR spent >= 0),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
-- One open hold per call: a retried reserve of the same call tops nothing up.
CREATE UNIQUE INDEX IF NOT EXISTS ai_monthly_reservations_run_call
  ON ai_monthly_reservations (run_id, call_no) WHERE state = 'reserved';
-- The open holds of one meter agency are what the next reserve subtracts from the month.
CREATE INDEX IF NOT EXISTS ai_monthly_reservations_open
  ON ai_monthly_reservations (agency_id, created_at DESC) WHERE state = 'reserved';
