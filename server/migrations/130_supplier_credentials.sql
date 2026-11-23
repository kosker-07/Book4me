-- S4-010a (#571): supplier credentials encrypted at rest.
-- The table has one value column only: credentials_enc holds base64(iv | tag | ciphertext).
-- There is no plaintext key/secret column, and no API returns the stored values.

CREATE TABLE IF NOT EXISTS supplier_credentials (
  supplier text PRIMARY KEY,
  credentials_enc text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
