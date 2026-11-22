-- S1-175: an assistant action names the acting user, and AI spend is attributable per user.
-- actor_user_id stays nullable: system-triggered runs (mail jobs) have no human actor.
ALTER TABLE ai_runs ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES users(id);
ALTER TABLE ai_runs ADD COLUMN IF NOT EXISTS cost_eur numeric(14,6) NOT NULL DEFAULT 0;
ALTER TABLE ai_audit ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES users(id);
CREATE INDEX IF NOT EXISTS ai_runs_actor_idx ON ai_runs (actor_user_id, started_at DESC);
