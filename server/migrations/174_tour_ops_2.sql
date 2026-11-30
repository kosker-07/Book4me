-- TOUR-OPS-2 (#1240, S1.29 §6): guide voucher sale and guide cash held on a departure.
-- Records only. No ledger entry is written for either one; the ledger stays owner-gated.
CREATE TABLE IF NOT EXISTS tour_guide_vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  departure_id uuid NOT NULL REFERENCES tour_departures(id) ON DELETE CASCADE,
  guide_id uuid REFERENCES transfer_crew(id) ON DELETE SET NULL,
  voucher_no text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  note text,
  sold_by uuid REFERENCES users(id) ON DELETE SET NULL,
  sold_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_agency_id, voucher_no)
);
CREATE INDEX IF NOT EXISTS tour_guide_vouchers_departure_idx ON tour_guide_vouchers(departure_id);

CREATE TABLE IF NOT EXISTS tour_guide_cash (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  departure_id uuid REFERENCES tour_departures(id) ON DELETE CASCADE,
  guide_id uuid NOT NULL REFERENCES transfer_crew(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('collected', 'handover')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'handed_over')),
  handover_ref text,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tour_guide_cash_guide_idx ON tour_guide_cash(guide_id, currency);
CREATE UNIQUE INDEX IF NOT EXISTS tour_guide_cash_one_open_handover
  ON tour_guide_cash(guide_id, currency) WHERE kind = 'handover' AND state = 'open';

CREATE TABLE IF NOT EXISTS tour_supplier_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_agency_id, email)
);
