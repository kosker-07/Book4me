-- AG3 4DESK (#331): register the reservations follow-up agent.
-- Disabled by default like every other AI agent; the operator turns it on from the AI Center.
-- The DMC package gate is the `agent` module in package_modules, so no per-agency row is seeded here.
INSERT INTO ai_agents (id, name, function_name, model, enabled, daily_token_budget) VALUES
('4desk','4DESK','desk','claude-sonnet-5-5',false,200000)
ON CONFLICT (id) DO NOTHING;
