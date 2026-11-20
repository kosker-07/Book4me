-- S4-010 / S4-019 / S4-020 (#318 step 2): one row per external supplier call.
-- Reservation 090 / M91 on Issue #60 (Claude, 20 Nov 2026).
--
-- The row keeps only operational metadata. Credentials, the Api-key, the secret,
-- X-Signature, request/response bodies, guest names and rateKeys are never stored (S4-010).

CREATE TABLE IF NOT EXISTS supplier_call_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier text NOT NULL,
  operation text NOT NULL,
  method text,
  path text,
  outcome text NOT NULL CHECK (outcome IN ('ok', 'error', 'timeout')),
  status_code integer,
  duration_ms integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS supplier_call_log_created_at_idx ON supplier_call_log(created_at);

-- S4-020: an operator platform setting; 20 % late calls in a day raises the alert.
ALTER TABLE platform_settings
  ADD COLUMN IF NOT EXISTS supplier_late_call_threshold_percent numeric NOT NULL DEFAULT 20;
