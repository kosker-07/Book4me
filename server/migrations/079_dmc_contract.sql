-- O2 (S1-041): the DMC contract — term, service scope, allowed currencies, extra terms, payment terms.
-- S1.5 step 2 names exactly these five parts. The contract is VERSIONED because S1-042 signing must
-- reference "the accepted contract version": a later edit creates a new version and leaves the old one
-- readable, so a signature can never drift onto terms it was not given.
--
-- O2 opens nothing: dmc_onboarding.panel_open is untouched here. The panel stays closed until two
-- signatures, four approved documents and the operator admin approval (O3/O4/O5).

CREATE TABLE IF NOT EXISTS dmc_contracts (
  id uuid PRIMARY KEY,
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  -- Monotonic per DMC. v1 is the first saved contract; a re-save appends v2 and keeps v1.
  version integer NOT NULL CHECK (version >= 1),
  -- Term (S1.5 step 2): inclusive start, exclusive end, start strictly before end.
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  -- Service scope, subset of the four services in S1.5 step 2.
  services text[] NOT NULL CHECK (
    cardinality(services) > 0
    AND services <@ ARRAY['Hotel','Transfer','Flight','Tour']::text[]
  ),
  -- Allowed currencies (ISO 4217 codes that exist in the platform currency table).
  currencies text[] NOT NULL CHECK (cardinality(currencies) > 0),
  extra_terms text,
  payment_terms text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users(id),
  CONSTRAINT dmc_contracts_term_order CHECK (starts_on < ends_on),
  CONSTRAINT dmc_contracts_version_unique UNIQUE (agency_id, version)
);

CREATE INDEX IF NOT EXISTS dmc_contracts_agency_idx ON dmc_contracts(agency_id, version DESC);
