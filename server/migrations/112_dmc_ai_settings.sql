-- S1-218/S1-219 (AIC2): the operator assigns each DMC an AI package. The DMC is invoiced the package fee
-- only; the cap columns limit what the DMC's agents may spend and which model tier they may use.
CREATE TABLE IF NOT EXISTS dmc_ai_settings (
  agency_id uuid PRIMARY KEY REFERENCES agencies(id) ON DELETE CASCADE,
  package_name text,
  package_fee_eur numeric(12,2) NOT NULL DEFAULT 0 CHECK (package_fee_eur >= 0),
  monthly_token_quota bigint CHECK (monthly_token_quota IS NULL OR monthly_token_quota >= 0),
  max_model_tier smallint CHECK (max_model_tier IS NULL OR max_model_tier >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
