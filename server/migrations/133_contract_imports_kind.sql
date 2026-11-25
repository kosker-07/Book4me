-- FL1c (S1-151): contract_imports also stores flight imports, so one table serves both readers.
-- Existing rows are hotel imports. Idempotent: safe to re-run.
ALTER TABLE contract_imports ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'hotel'
  CHECK (kind IN ('hotel','flight'));
CREATE INDEX IF NOT EXISTS contract_imports_kind_idx ON contract_imports(kind, owner_agency_id, created_at DESC);
