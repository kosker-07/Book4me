-- J22: document language per agency (voucher/proforma PDF language, independent of UI language).
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS document_language text NOT NULL DEFAULT 'en';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='agencies_document_language_check') THEN
    ALTER TABLE agencies ADD CONSTRAINT agencies_document_language_check
      CHECK (document_language IN ('en', 'tr', 'ar', 'ru'));
  END IF;
END $$;
