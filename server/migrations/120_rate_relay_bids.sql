-- RR2 (S1-131 immutable bid, S1-132 anonymity, S1-134 buyer lock, migration 120 / mutations M131, M132).
-- A rebooking request holds the buyer-facing snapshot; bids are appended against it and never change.
CREATE TABLE IF NOT EXISTS rate_relay_requests (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings(id),
  agency_id uuid NOT NULL REFERENCES agencies(id),
  hotel_id uuid NOT NULL REFERENCES hotels(id),
  booking_no text NOT NULL,
  buyer_total numeric(14,2) NOT NULL CHECK (buyer_total >= 0),
  buyer_currency char(3) NOT NULL,
  current_cost_minor bigint NOT NULL CHECK (current_cost_minor > 0),
  current_cost_currency char(3) NOT NULL,
  current_cost_digits smallint NOT NULL DEFAULT 2 CHECK (current_cost_digits >= 0 AND current_cost_digits <= 4),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','awarded')),
  winner_bid_id uuid,
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_relay_requests_agency_idx ON rate_relay_requests (agency_id, created_at DESC);

CREATE TABLE IF NOT EXISTS rate_relay_bids (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES rate_relay_requests(id),
  bidder_agency_id uuid NOT NULL REFERENCES agencies(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  digits smallint NOT NULL DEFAULT 2 CHECK (digits >= 0 AND digits <= 4),
  eligible boolean NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_relay_bids_request_idx ON rate_relay_bids (request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rate_relay_bids_bidder_idx ON rate_relay_bids (bidder_agency_id);

-- S1-131: a submitted bid can never be modified or withdrawn, not even by the API.
CREATE OR REPLACE FUNCTION rate_relay_bids_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'rate_relay_bids is append-only (% refused)', TG_OP USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS rate_relay_bids_append_only ON rate_relay_bids;
CREATE TRIGGER rate_relay_bids_append_only
  BEFORE UPDATE OR DELETE ON rate_relay_bids
  FOR EACH ROW EXECUTE FUNCTION rate_relay_bids_append_only();

-- S1-134: once a winner is chosen the buyer-facing record is frozen (sale price and booking number).
CREATE OR REPLACE FUNCTION rate_relay_requests_buyer_lock() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'awarded' AND (NEW.buyer_total <> OLD.buyer_total OR NEW.booking_no <> OLD.booking_no
                                OR NEW.buyer_currency <> OLD.buyer_currency OR NEW.booking_id <> OLD.booking_id) THEN
    RAISE EXCEPTION 'rate_relay_requests buyer record is locked (% refused)', TG_OP USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS rate_relay_requests_buyer_lock ON rate_relay_requests;
CREATE TRIGGER rate_relay_requests_buyer_lock
  BEFORE UPDATE ON rate_relay_requests
  FOR EACH ROW EXECUTE FUNCTION rate_relay_requests_buyer_lock();
