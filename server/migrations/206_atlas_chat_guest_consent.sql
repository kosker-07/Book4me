CREATE TABLE IF NOT EXISTS ai_atlas_chat_consents (
  actor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  policy_fingerprint text NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id,policy_fingerprint)
);
CREATE TABLE IF NOT EXISTS ai_atlas_chat_consent_requests (
  id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  policy_fingerprint text NOT NULL,
  question_fingerprint text NOT NULL,
  expires_at timestamptz NOT NULL,
  decision text CHECK (decision IN ('approved','cancelled'))
);
CREATE INDEX IF NOT EXISTS ai_atlas_chat_consent_actor_expiry
  ON ai_atlas_chat_consent_requests(actor_id,expires_at);
