-- Preserve the original workbook for exact re-download; existing previews have no recoverable bytes.
CREATE TABLE IF NOT EXISTS contract_import_originals (
  import_id uuid PRIMARY KEY REFERENCES contract_imports(id) ON DELETE CASCADE,
  workbook bytea NOT NULL CHECK (octet_length(workbook) BETWEEN 1 AND 10485760)
);
