-- TR2a (S1.23): transfer contract schema and import staging kind.
-- Reserved by Claude (Issue #359, TR1 build order row 1). Design: docs/analysis/TR1_transfer_loading.md §2.1-2.3.
--
-- transfer_contracts — one uploaded transfer contract per DMC, one cancellation type per upload.
-- transfer_products  — priced (route x vehicle type x validity window) tuples; no nightly inventory.
-- contract_imports   — gains `kind`, and the confirmed-once index becomes per kind so the same
--                      file bytes can be uploaded once as a hotel file and once as a transfer file.

CREATE TABLE IF NOT EXISTS transfer_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  -- S1.5 scope evidence: the signed DMC contract whose services contain 'Transfer'. Nullable so a
  -- system_admin upload or a backfill is possible (TR1 QUESTION 5).
  dmc_contract_id uuid REFERENCES dmc_contracts(id) ON DELETE RESTRICT,
  code text NOT NULL CHECK (code ~ '^[A-Z0-9_-]{1,40}$'),
  name text NOT NULL,
  currency char(3) NOT NULL REFERENCES currencies(code),
  valid_from date,
  valid_to date,
  cancellation_type text NOT NULL CHECK (cancellation_type IN
    ('no_show', 'cancellable', 'partially_cancellable')),
  cancellation_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'inactive')),
  import_meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transfer_contracts_owner_code_key UNIQUE (owner_agency_id, code),
  CONSTRAINT transfer_contracts_valid_order CHECK (
    valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS transfer_contracts_owner_idx
  ON transfer_contracts(owner_agency_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS transfer_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_contract_id uuid NOT NULL REFERENCES transfer_contracts(id) ON DELETE RESTRICT,
  from_point text NOT NULL CHECK (from_point <> ''),
  to_point text NOT NULL CHECK (to_point <> ''),
  vehicle_type text NOT NULL CHECK (vehicle_type <> ''),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  price_minor bigint NOT NULL CHECK (price_minor >= 0),
  -- The demo and the spec only sell per vehicle ("arac basi"). The column exists so a per-person
  -- contract does not need a migration later (TR1 QUESTION 6).
  price_basis text NOT NULL DEFAULT 'per_vehicle'
    CHECK (price_basis IN ('per_vehicle', 'per_person')),
  valid_from date NOT NULL,
  valid_to date NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'inactive')),
  import_meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transfer_products_valid_order CHECK (valid_to >= valid_from),
  CONSTRAINT transfer_products_route_key
    UNIQUE (transfer_contract_id, from_point, to_point, vehicle_type, valid_from)
);

CREATE INDEX IF NOT EXISTS transfer_products_lookup_idx
  ON transfer_products(from_point, to_point, vehicle_type) WHERE status = 'active';

ALTER TABLE contract_imports ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'hotel'
  CHECK (kind IN ('hotel', 'transfer'));

DROP INDEX IF EXISTS contract_imports_confirmed_once;
CREATE UNIQUE INDEX contract_imports_confirmed_once
  ON contract_imports(owner_agency_id, kind, file_sha256) WHERE status = 'confirmed';
