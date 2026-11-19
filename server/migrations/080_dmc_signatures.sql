-- O3 (S1-042): the two signatures of S1.5 step 3.
-- "BED4BOOK yetkilisi imzalar; DMC yetkilisi sözleşmeyi kendi seçtiği dilde okuyup kabul kutusunu
--  işaretleyerek imzalar. İmzacı, zaman ve kabul edilen sözleşme sürümü denetlenebilir."
--
-- The version is the contract row itself: contract_id -> dmc_contracts is the link, so a signature can
-- never drift onto a different version. One signature per side per version; a new contract version
-- needs its own pair and leaves the old pair untouched.
--
-- O3 opens nothing: dmc_onboarding.panel_open is still gated by the four documents (O4) and the
-- operator admin approval (O5).

CREATE TABLE IF NOT EXISTS dmc_signatures (
  id uuid PRIMARY KEY,
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  -- The accepted contract version. Immutable, so "which version was signed" is always answerable.
  contract_id uuid NOT NULL REFERENCES dmc_contracts(id) ON DELETE CASCADE,
  side text NOT NULL CHECK (side IN ('bed4book', 'dmc')),
  signer_user_id uuid NOT NULL REFERENCES users(id),
  -- DMC side only: the language the signatory chose to read the contract in (S1.5 step 3).
  language text,
  accepted boolean NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dmc_signatures_one_per_side UNIQUE (contract_id, side),
  -- The DMC signature is an acceptance: it cannot exist without the checkbox and a reading language.
  CONSTRAINT dmc_signatures_dmc_acceptance CHECK (
    side <> 'dmc' OR (accepted AND language IN ('en', 'tr', 'ar', 'ru'))
  )
);

CREATE INDEX IF NOT EXISTS dmc_signatures_agency_idx ON dmc_signatures(agency_id, signed_at DESC);
