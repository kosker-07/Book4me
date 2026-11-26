-- Migration 125 — AI6 (#518, S1.20 / S1-177): development request box (talep kutusu).
-- An assistant that meets a missing capability records what/why/module here. It never writes code,
-- never performs the action and never tasks the developer agent. Only the operator decides: an
-- approval records that a docs PR is required first (R1), a rejection carries a mandatory reason.
CREATE TABLE IF NOT EXISTS ai_dev_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  what text NOT NULL CHECK (length(btrim(what)) BETWEEN 1 AND 200),
  why text NOT NULL CHECK (length(btrim(why)) BETWEEN 1 AND 1000),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected')),
  docs_pr_required boolean NOT NULL DEFAULT false,
  decision_reason text CHECK (decision_reason IS NULL OR length(btrim(decision_reason)) BETWEEN 1 AND 1000),
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'pending') = (decided_at IS NULL AND decided_by IS NULL)),
  CHECK (state <> 'rejected' OR decision_reason IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ai_dev_requests_tenant_idx ON ai_dev_requests(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_dev_requests_module_idx ON ai_dev_requests(module);

-- The requester is notified of the operator decision: one event row per request and decision.
CREATE TABLE IF NOT EXISTS ai_dev_request_events (
  id bigserial PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES ai_dev_requests(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created','decision')),
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  body text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_dev_request_events_request_idx ON ai_dev_request_events(request_id, id);
