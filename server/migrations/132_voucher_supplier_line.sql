-- S4.14: the supplier line on the voucher is a per-supplier setting (white-label permission tied to the
-- supplier contract). It defaults to OFF: a supplier is named on the voucher only after the platform operator
-- switches it on for that supplier connection.
--
-- `code` is the supplier code the booking layer already stores in supplier_bookings.supplier_code (the adapter
-- key, e.g. "hotelbeds"). It is separate from `name` so the pdf can print a readable name. Existing rows get the
-- lower-cased name as their code, which is the supplier code used by the current adapters.
ALTER TABLE supplier_connections
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS voucher_supplier_line boolean NOT NULL DEFAULT false;

UPDATE supplier_connections SET code = lower(btrim(name)) WHERE code IS NULL;

DO $$ BEGIN
  ALTER TABLE supplier_connections
    ADD CONSTRAINT supplier_connections_code_present CHECK (code IS NULL OR btrim(code) <> '');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS supplier_connections_code_idx ON supplier_connections (lower(btrim(code)));
