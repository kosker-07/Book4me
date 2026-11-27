-- ATLAS-EXPORT-1 (#1121, S1-118/119): a report the assistant builds as a file.
-- The row is the file itself, bound to the user who asked for it and to a short expiry.
-- Only the download route reads it, and only for that user while it is unexpired.
CREATE TABLE IF NOT EXISTS export_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_digest text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agency_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  name text NOT NULL,
  format text NOT NULL CHECK (format IN ('csv', 'xlsx', 'pdf')),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  row_count integer NOT NULL CHECK (row_count >= 0),
  content_type text NOT NULL,
  body bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS export_files_expires_idx ON export_files (expires_at);
CREATE INDEX IF NOT EXISTS export_files_user_idx ON export_files (user_id, created_at DESC);
