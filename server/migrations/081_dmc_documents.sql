-- O4 (S1-043): the four DMC documents of S1.5 step 4.
-- "DMC, sözleşmesini imzaladıktan sonra imzalı sözleşme, şirket bilgileri, vergi levhası ve banka bilgisi
--  belgelerini yükler. Operatör her belgeyi ayrı ayrı onaylar veya gerekçesiyle reddeder."
--
-- Exactly four slots per DMC: the unique (agency_id, type) key means a re-upload after a rejection
-- updates the same row instead of creating a fifth one. Each slot has its own status, so a rejection
-- touches one document and never the others.
--
-- O4 opens nothing: dmc_onboarding.panel_open still needs the operator admin approval (O5). This slice
-- only fills dmc_onboarding.documents_approved.

CREATE TABLE IF NOT EXISTS dmc_documents (
  id uuid PRIMARY KEY,
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('signed_contract', 'company_info', 'tax_certificate', 'bank_info')),
  -- Each document is decided on its own.
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  -- A rejection is never anonymous: the operator must say why (S1-043b).
  reason text,
  -- Reference to the uploaded file (storage key). Upload metadata lives outside this slice.
  file_ref text,
  uploaded_by uuid REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- One slot per document type per DMC: a re-upload fills the rejected slot, it never adds a new one.
  CONSTRAINT dmc_documents_one_per_type UNIQUE (agency_id, type),
  -- A rejection needs a non-blank reason; pending and approved carry none.
  CONSTRAINT dmc_documents_rejection_reason CHECK (
    (status = 'rejected' AND reason IS NOT NULL AND btrim(reason) <> '')
    OR (status <> 'rejected' AND reason IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS dmc_documents_agency_idx ON dmc_documents(agency_id, type);
