-- S2 A4 — paid, provider-neutral Model Router catalogue.
-- Only BED4BOOK's contracted paid providers can be stored. A free model or a BYOK provider id never fits
-- the CHECK, so it can neither be configured nor chosen by the router. No key column: keys stay in env.
CREATE TABLE IF NOT EXISTS ai_providers (
  id text PRIMARY KEY CHECK (id IN ('anthropic','deepseek')),
  model text NOT NULL,
  tier int NOT NULL DEFAULT 1 CHECK (tier >= 1),
  cost_rank int NOT NULL CHECK (cost_rank >= 0),
  sort_order int NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Both current contracted providers start enabled; the operator owns the final list and order.
INSERT INTO ai_providers(id, model, tier, cost_rank, sort_order, enabled) VALUES
  ('deepseek',  'deepseek-chat',      1, 1, 1, true),
  ('anthropic', 'claude-sonnet-5-5',  2, 2, 2, true)
ON CONFLICT (id) DO NOTHING;

-- The router records the chosen provider and the full escalation trail on the run, so no second log table.
ALTER TABLE ai_runs ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE ai_runs ADD COLUMN IF NOT EXISTS attempts jsonb NOT NULL DEFAULT '[]'::jsonb;
