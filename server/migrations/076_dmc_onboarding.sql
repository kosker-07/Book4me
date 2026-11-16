-- O1 (S1-040): DMC onboarding header and the panel access gate.
-- S1.5 step 1: the operator opens a DMC with company name, admin e-mail and package; the standard
-- address is firma.bed4book.com. Creating the account does NOT grant panel access.
-- S1.5 step 5: the panel stays CLOSED until two signatures + four approved documents + operator admin
-- approval. Those three gates are filled in by O2/O3/O4; this table holds the state they resolve into,
-- so a DMC opened through O1 can never be reachable by accident.

CREATE TABLE IF NOT EXISTS dmc_onboarding (
  agency_id uuid PRIMARY KEY REFERENCES agencies(id) ON DELETE CASCADE,
  admin_email text NOT NULL,
  -- Standard address: <slug>.bed4book.com (S1.5 step 1).
  subdomain text NOT NULL UNIQUE,
  -- Signature gate (S1-042 / O3).
  contract_signed_bed4book boolean NOT NULL DEFAULT false,
  contract_signed_dmc boolean NOT NULL DEFAULT false,
  -- Document gate (S1-043 / O4): four documents, each approved or rejected with a reason.
  documents_approved smallint NOT NULL DEFAULT 0 CHECK (documents_approved BETWEEN 0 AND 4),
  -- Final operator gate (S1-044 / O5).
  admin_approved boolean NOT NULL DEFAULT false,
  -- Derived gate: the panel is open only when every gate above is satisfied.
  panel_open boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A closed panel must never be flippable without the gates; enforce the invariant in the database too,
-- so no code path (or future migration) can open a panel with a missing gate.
ALTER TABLE dmc_onboarding DROP CONSTRAINT IF EXISTS dmc_onboarding_panel_open_gate;
ALTER TABLE dmc_onboarding ADD CONSTRAINT dmc_onboarding_panel_open_gate CHECK (
  NOT panel_open OR (contract_signed_bed4book AND contract_signed_dmc
                     AND documents_approved = 4 AND admin_approved)
);
