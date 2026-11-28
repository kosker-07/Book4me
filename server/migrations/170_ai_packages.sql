-- Migration 170 — S2 A1/A2 (#1198): per-DMC AI package, usage meter and quota alerts.
-- One row per agency that bought an AI package. A missing row means "no package": the DMC sees no AI
-- and its AI routes answer 404, while booking, voucher and documents keep working.
CREATE TABLE IF NOT EXISTS ai_packages (
  agency_id uuid PRIMARY KEY REFERENCES agencies(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  package text CHECK (package IS NULL OR char_length(package) <= 40),
  allowed_agents text[] NOT NULL DEFAULT '{}',
  monthly_quota bigint CHECK (monthly_quota IS NULL OR monthly_quota >= 0),
  max_tier text CHECK (max_tier IS NULL OR max_tier IN ('economy','standard','premium')),
  price_amount numeric(12,2) CHECK (price_amount IS NULL OR price_amount >= 0),
  price_currency text NOT NULL DEFAULT 'EUR',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id)
);

-- A2: one record per model call. The call rows carry run_id + call_no and the unique pair is the retry
-- guard: a repeated write of the same call is a no-op, and no key text is scanned to find the next number.
-- Usage that the provider did not report is NULL, never zero, so an unknown call is not shown as a free one.
CREATE TABLE IF NOT EXISTS ai_usage_records (
  id bigserial PRIMARY KEY,
  agency_id uuid REFERENCES agencies(id) ON DELETE SET NULL,
  agent_id text,
  job text,
  provider text,
  model text,
  tokens_in bigint CHECK (tokens_in IS NULL OR tokens_in >= 0),
  tokens_out bigint CHECK (tokens_out IS NULL OR tokens_out >= 0),
  cost_eur numeric(14,6) CHECK (cost_eur IS NULL OR cost_eur >= 0),
  billable_eur numeric(14,6) CHECK (billable_eur IS NULL OR billable_eur >= 0),
  status text NOT NULL CHECK (status IN ('done','failed','timeout','quota_exceeded')),
  idempotency_key text NOT NULL UNIQUE,
  run_id uuid,
  call_no int,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- The file is re-runnable: a database that applied the first version of it gets the two call columns here.
ALTER TABLE ai_usage_records ADD COLUMN IF NOT EXISTS run_id uuid;
ALTER TABLE ai_usage_records ADD COLUMN IF NOT EXISTS call_no int;
ALTER TABLE ai_usage_records DROP CONSTRAINT IF EXISTS ai_usage_records_call_no_check;
ALTER TABLE ai_usage_records ADD CONSTRAINT ai_usage_records_call_no_check CHECK (call_no IS NULL OR call_no > 0);
CREATE UNIQUE INDEX IF NOT EXISTS ai_usage_records_run_call ON ai_usage_records (run_id, call_no);
CREATE INDEX IF NOT EXISTS ai_usage_records_agency_time ON ai_usage_records (agency_id, created_at DESC);

-- One 80 % and one 100 % alert per agency per month: the primary key is the duplicate guard.
CREATE TABLE IF NOT EXISTS ai_quota_alerts (
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  threshold int NOT NULL CHECK (threshold IN (80,100)),
  period text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, threshold, period)
);

-- A halted run is visible in the run history, so the status must be a legal value (as in 112).
ALTER TABLE ai_runs DROP CONSTRAINT IF EXISTS ai_runs_status_check;
ALTER TABLE ai_runs ADD CONSTRAINT ai_runs_status_check
  CHECK (status IN ('running','done','failed','budget_exceeded','step_limit','platform_budget_exceeded','quota_exceeded'));
