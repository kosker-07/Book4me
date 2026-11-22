-- AG6 (#334): register the 4SCOUT search analytics agent, disabled by default.
-- Idempotent, same shape as 033_ai_agents.sql.
INSERT INTO ai_agents (id, name, function_name, model, enabled, daily_token_budget) VALUES
  ('4scout','4SCOUT','scout','claude-sonnet-5-5',false,200000)
ON CONFLICT (id) DO NOTHING;
