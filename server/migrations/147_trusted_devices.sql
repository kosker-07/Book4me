-- S1-129: after a second step, the same browser is not asked again for 72 h.
-- Only a SHA-256 hash of the device token is stored; the token itself lives in the cookie.
CREATE TABLE IF NOT EXISTS trusted_devices (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trusted_devices_user_idx ON trusted_devices(user_id);
CREATE INDEX IF NOT EXISTS trusted_devices_expiry_idx ON trusted_devices(expires_at);
