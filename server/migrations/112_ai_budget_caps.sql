-- Migration 112 — GL5 (#415): platform AI budget caps.
-- Operator-set daily aggregate ceiling (tokens) and spending cap (EUR). NULL means "not configured":
-- the platform gate is then open and only per-agent budgets apply.
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_daily_token_ceiling bigint
  CHECK (ai_daily_token_ceiling > 0);
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_daily_eur_cap numeric(14,2)
  CHECK (ai_daily_eur_cap > 0);

-- One owner alert per level per day; the level is 70, 90 or 100 percent of a configured cap.
CREATE TABLE IF NOT EXISTS ai_budget_events (
  id bigserial PRIMARY KEY,
  day date NOT NULL DEFAULT current_date,
  level text NOT NULL CHECK (level IN ('70','90','100')),
  pct numeric(8,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (day, level)
);

-- A halted run is visible in the run history, so the status must be a legal value.
ALTER TABLE ai_runs DROP CONSTRAINT IF EXISTS ai_runs_status_check;
ALTER TABLE ai_runs ADD CONSTRAINT ai_runs_status_check
  CHECK (status IN ('running','done','failed','budget_exceeded','step_limit','platform_budget_exceeded'));
