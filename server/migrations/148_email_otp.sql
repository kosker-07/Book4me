-- Migration 148 — OTP-1 (#890): e-mail OTP as the second factor next to TOTP (S1.12 / S1-127, S1-128).
-- second_factor is the user's preferred method; it only decides the default the login screen offers.
ALTER TABLE users ADD COLUMN IF NOT EXISTS second_factor text NOT NULL DEFAULT 'totp';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_second_factor_supported;
ALTER TABLE users ADD CONSTRAINT users_second_factor_supported CHECK (second_factor IN ('totp', 'email'));

-- One row per sent code: only the SHA-256 hash is kept, never the code itself.
CREATE TABLE IF NOT EXISTS email_otp_challenges (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  text NOT NULL,
  attempts   integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_otp_challenges_user_idx ON email_otp_challenges (user_id, created_at DESC);

-- The last send per user. The upsert on this row serializes concurrent sends, so two requests cannot both
-- pass the resend window or the hourly limit. No explicit row lock is used anywhere in server code.
CREATE TABLE IF NOT EXISTS email_otp_send_claims (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_sent_at timestamptz NOT NULL
);
