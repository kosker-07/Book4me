-- AG2 4GUARD: allotment and credit guard. Starts disabled like every platform agent (033).
INSERT INTO ai_agents (id, name, function_name, model, enabled, daily_token_budget) VALUES
('4guard','4GUARD — Allotment & Credit Guard','operations','claude-sonnet-5-5',false,200000)
ON CONFLICT (id) DO NOTHING;

-- One alert per breach per UTC day. The unique key makes concurrent runs raise a single alert.
CREATE TABLE IF NOT EXISTS ai_guard_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL,
  dedupe_day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('allotment_low','credit_over_threshold')),
  agency_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (dedupe_key, dedupe_day)
);
CREATE INDEX IF NOT EXISTS ai_guard_alerts_created_idx ON ai_guard_alerts(created_at DESC);
