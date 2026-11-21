-- AG7 4YIELD: same-hotel price benchmark and margin/discount suggestions.
-- Starts disabled like every platform agent (033).
INSERT INTO ai_agents (id, name, function_name, model, enabled, daily_token_budget) VALUES
('4yield','4YIELD — Price & Margin Suggestions','pricing','claude-sonnet-5-5',false,200000)
ON CONFLICT (id) DO NOTHING;

-- Operator grants an agent per DMC. No row means no access, so a new DMC is locked out by default.
CREATE TABLE IF NOT EXISTS ai_agent_grants (
  agent_id text NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  granted_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agent_id, tenant_id)
);
CREATE INDEX IF NOT EXISTS ai_agent_grants_tenant_idx ON ai_agent_grants(tenant_id);
