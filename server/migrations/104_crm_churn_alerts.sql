-- CRM1 (S1-181, spec S1.21 §1): churn-risk alerts for a customer (sub-)agency.
-- One alert per agency and detection window, so a repeated scan cannot duplicate an alert.
-- Money is stored in minor units (integers), matching the rest of the CRM read side.
CREATE TABLE IF NOT EXISTS crm_churn_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('sales_drop','search_drop','sales_and_search_drop')),
  window_days integer NOT NULL CHECK (window_days BETWEEN 1 AND 365),
  window_start date NOT NULL,
  window_end date NOT NULL,
  current_turnover_minor bigint NOT NULL,
  previous_turnover_minor bigint NOT NULL,
  current_search_count integer NOT NULL,
  previous_search_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agency_id, window_days, window_start)
);
CREATE INDEX IF NOT EXISTS crm_churn_alerts_agency_idx
  ON crm_churn_alerts (agency_id, created_at DESC);
