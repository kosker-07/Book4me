-- Migration 125 — AG4 4LEDGER (#332): register the finance agent.
-- Disabled by default like every other AI agent; the operator turns it on from the AI Center.
-- The DMC package gate is the `agent` module in package_modules, so no per-agency row is seeded here.
INSERT INTO ai_agents (id, name, function_name, model, enabled, daily_token_budget) VALUES
('4ledger','4LEDGER','accounting','claude-sonnet-5-5',false,200000)
ON CONFLICT (id) DO NOTHING;
