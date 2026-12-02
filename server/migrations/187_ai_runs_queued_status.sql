-- S2-A4-AC04: a run with no eligible provider waits in the queue instead of failing.
-- Every value 112 already allowed stays allowed; only "queued_no_provider" is new.
ALTER TABLE ai_runs DROP CONSTRAINT IF EXISTS ai_runs_status_check;
ALTER TABLE ai_runs ADD CONSTRAINT ai_runs_status_check
  CHECK (status IN ('running','done','failed','budget_exceeded','step_limit','platform_budget_exceeded','queued_no_provider'));
