-- S4.8 (S4-028/029/031/033): supplier-side state of a platform booking.
--
-- A supplier submit is attempted exactly once. If the answer does not arrive in time the row stays
-- SUPPLIER_UNKNOWN and is never resent; a recovery poll by our client reference decides (S4-028/029).
-- The three references stay apart: client_reference is ours (sent to the supplier and searched on
-- recovery), supplier_ref is the supplier's (never shown to the buyer) and customer_ref is the buyer's.
--
-- Number 087: 082-086 are already claimed by feature branches that have not reached the base yet
-- (082 agency suspension, 083 dmc credit line, 084 hotel stop sales, 085 special offers, 086 supplier
-- content). Taking the next free number anywhere avoids a duplicate file name when they merge.

CREATE TABLE IF NOT EXISTS supplier_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  supplier_code text NOT NULL CHECK (btrim(supplier_code) <> ''),
  -- Ours, unique: a retried submit can never create a second supplier booking.
  client_reference text NOT NULL UNIQUE CHECK (client_reference LIKE 'B4B-%'),
  -- The supplier's confirmation number, known only after CONFIRMED.
  supplier_ref text,
  -- The buyer's own reference (shown on the voucher), independent of the other two.
  customer_ref text,
  state text NOT NULL DEFAULT 'SUPPLIER_CONFIRMING'
    CHECK (state IN ('SUPPLIER_CONFIRMING', 'CONFIRMED', 'FAILED', 'SUPPLIER_UNKNOWN',
                     'CANCEL_REQUESTED', 'CANCELLED', 'CANCEL_UNKNOWN')),
  -- SHA-256 of the raw supplier response: reconciliation without keeping credentials or guest data.
  raw_digest text,
  confirmed_at timestamptz,
  failed_at timestamptz,
  last_polled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- One platform booking per supplier: the platform layer books each supplier once.
  CONSTRAINT supplier_bookings_one_per_supplier UNIQUE (booking_id, supplier_code),
  -- A confirmed booking must carry the supplier's reference; cancelled rows keep the one they had.
  CONSTRAINT supplier_bookings_confirmed_ref CHECK (state <> 'CONFIRMED' OR supplier_ref IS NOT NULL)
);

-- The recovery poll reads only unknown rows.
CREATE INDEX IF NOT EXISTS supplier_bookings_recovery_idx
  ON supplier_bookings(state, created_at) WHERE state = 'SUPPLIER_UNKNOWN';

-- Operator queue: one row per supplier booking and reason, so a repeated poll cannot enqueue twice.
CREATE TABLE IF NOT EXISTS supplier_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_booking_id uuid NOT NULL REFERENCES supplier_bookings(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  detail jsonb,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_exceptions_once UNIQUE (supplier_booking_id, reason)
);
CREATE INDEX IF NOT EXISTS supplier_exceptions_open_idx
  ON supplier_exceptions(created_at) WHERE resolved_at IS NULL;

-- Append-only audit of every supplier state change (the supplier-side counterpart of
-- booking_status_history): a recovery job has no user actor, so it records here instead of audit_logs.
CREATE TABLE IF NOT EXISTS supplier_booking_events (
  id bigserial PRIMARY KEY,
  supplier_booking_id uuid NOT NULL REFERENCES supplier_bookings(id) ON DELETE CASCADE,
  from_state text,
  to_state text NOT NULL,
  reason text,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supplier_booking_events_booking_idx
  ON supplier_booking_events(supplier_booking_id, created_at);
