-- J22: document language per agency (voucher/proforma PDF language, independent of UI language).
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS document_language text NOT NULL DEFAULT 'en';
ALTER TABLE agencies ADD CONSTRAINT agencies_document_language_check
  CHECK (document_language IN ('en', 'tr', 'ar', 'ru'));
CREATE INDEX IF NOT EXISTS agencies_document_language_idx ON agencies(document_language);
