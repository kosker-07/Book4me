-- AG8 slice C (#568): register the 4CARE CRM agent so the AI Center can list it.
-- Disabled by default, like every other AI agent. The DMC package gate is the `agent` module in
-- package_modules; the daily brief queues one job per gated master agency per Istanbul day.
INSERT INTO ai_agents (id, name, function_name, model, enabled, daily_token_budget) VALUES
('4care','4CARE','crm','claude-sonnet-5-5',false,200000)
ON CONFLICT (id) DO NOTHING;
