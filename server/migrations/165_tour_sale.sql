-- TOUR-1 part 2 (S1.29 §2/§3; S1-303..307, S1-311): departures, capacity and the tour sale.
--
-- A tour sale is a `bookings` row with kind = 'tour', exactly like the transfer sale on the
-- transfer line: credit (booking_price_snapshots), the ledger, the status history, proforma and
-- voucher all key on bookings.id, so nothing is duplicated. The tour facts live in
-- tour_bookings (1:1). `bookings.kind` therefore accepts hotel, transfer and tour; when the
-- transfer branch's 146 and this migration meet, the later one must keep all three kinds.
--
-- Capacity is held with one atomic conditional UPDATE on tour_departures.booked, the same
-- no-lock approach as inventory_daily.reserved, so concurrent sales can never oversell.

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'hotel';
ALTER TABLE bookings
  ALTER COLUMN hotel_id DROP NOT NULL,
  ALTER COLUMN rate_plan_id DROP NOT NULL,
  ALTER COLUMN check_in DROP NOT NULL,
  ALTER COLUMN check_out DROP NOT NULL;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_kind_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_kind_check CHECK (kind IN ('hotel', 'transfer', 'tour'));
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_check;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_kind_fields_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_kind_fields_check CHECK (
  (kind = 'hotel' AND hotel_id IS NOT NULL AND rate_plan_id IS NOT NULL
     AND check_in IS NOT NULL AND check_out IS NOT NULL AND check_out > check_in)
  OR (kind = 'transfer' AND hotel_id IS NULL AND rate_plan_id IS NULL)
  OR (kind = 'tour' AND hotel_id IS NULL AND rate_plan_id IS NULL
     AND check_in IS NULL AND check_out IS NULL)
);
CREATE INDEX IF NOT EXISTS bookings_kind_idx ON bookings(kind, agency_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tour_departures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  depart_date date NOT NULL,
  capacity integer NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  booked integer NOT NULL DEFAULT 0 CHECK (booked >= 0),
  sale_open boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tour_id, depart_date),
  CHECK (booked <= capacity)
);
CREATE INDEX IF NOT EXISTS tour_departures_date_idx ON tour_departures(depart_date) WHERE sale_open;

CREATE TABLE IF NOT EXISTS tour_bookings (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  tour_id uuid NOT NULL REFERENCES tours(id) ON DELETE RESTRICT,
  departure_id uuid NOT NULL REFERENCES tour_departures(id) ON DELETE RESTRICT,
  tour_date date NOT NULL,
  pax_adult integer NOT NULL CHECK (pax_adult >= 1),
  pax_child integer NOT NULL DEFAULT 0 CHECK (pax_child >= 0),
  pax_infant integer NOT NULL DEFAULT 0 CHECK (pax_infant >= 0),
  child_ages integer[] NOT NULL DEFAULT '{}',
  language text,
  pickup_hotel_id uuid REFERENCES hotels(id) ON DELETE SET NULL,
  pickup_region text,
  pickup_time text,
  parent_booking_id uuid REFERENCES bookings(id) ON DELETE SET NULL,
  -- Money split of the hotel-style chain, in the contract currency's minor units.
  currency char(3) NOT NULL,
  minor_units smallint NOT NULL DEFAULT 2,
  net_minor bigint NOT NULL CHECK (net_minor >= 0),
  platform_margin_minor bigint NOT NULL DEFAULT 0 CHECK (platform_margin_minor >= 0),
  buyer_markup_minor bigint NOT NULL DEFAULT 0 CHECK (buyer_markup_minor >= 0),
  platform_fee_minor bigint NOT NULL DEFAULT 0 CHECK (platform_fee_minor >= 0),
  platform_margin_percent numeric(6,3) NOT NULL DEFAULT 0,
  buyer_markup_percent numeric(6,3) NOT NULL DEFAULT 0,
  -- The cancellation terms of the upload that priced the tour, snapshotted at sale time (S1.23).
  cancellation_terms jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((pickup_hotel_id IS NULL) OR (pickup_region IS NULL))
);
CREATE INDEX IF NOT EXISTS tour_bookings_date_idx ON tour_bookings(tour_date);
CREATE INDEX IF NOT EXISTS tour_bookings_tour_idx ON tour_bookings(tour_id, tour_date);

-- booking_price_snapshots is the credit input (creditExceeded) and the proforma source; a tour sale
-- writes the same row. hotel_contracts/rate_plans do not describe a tour, so those columns stay NULL.
ALTER TABLE booking_price_snapshots
  ALTER COLUMN contract_id DROP NOT NULL,
  ALTER COLUMN rate_plan_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS tour_booking_id uuid REFERENCES bookings(id) ON DELETE CASCADE;

-- Ledger: reuse the existing tables and reversing function, and dispatch the posting on kind.
CREATE OR REPLACE FUNCTION ledger_post_tour_booking(p_booking uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  b record; seller uuid; buyer_dmc uuid; cur char(3);
  scale numeric; mu integer;
  sell numeric; net numeric; margin numeric; markup numeric; fee numeric; market boolean; e uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking'
             AND NOT EXISTS (SELECT 1 FROM public.ledger_entries r WHERE r.reverses_id = ledger_entries.id)) THEN RETURN; END IF;
  SELECT bk.id, bk.booking_no, bk.agency_id, bk.currency, t.owner_agency_id, a.parent_agency_id, a.type,
         tb.net_minor, tb.platform_margin_minor, tb.buyer_markup_minor, tb.platform_fee_minor, tb.minor_units
    INTO b FROM public.bookings bk
    JOIN public.tour_bookings tb ON tb.booking_id = bk.id
    JOIN public.tours t ON t.id = tb.tour_id
    JOIN public.agencies a ON a.id = bk.agency_id
   WHERE bk.id = p_booking;
  IF b.id IS NULL THEN RETURN; END IF;
  seller := b.owner_agency_id; cur := b.currency;
  buyer_dmc := CASE WHEN b.type = 'sub' THEN b.parent_agency_id ELSE b.agency_id END;
  -- ledger_lines hold major units; the tour chain is snapshotted in minor units (S1.29 §3).
  mu := greatest(coalesce(b.minor_units, 2), 0);
  scale := power(10::numeric, mu);
  net := round(b.net_minor / scale, mu);
  margin := round(b.platform_margin_minor / scale, mu);
  markup := round(b.buyer_markup_minor / scale, mu);
  fee := round(b.platform_fee_minor / scale, mu);
  sell := round((b.net_minor + b.platform_margin_minor + b.buyer_markup_minor) / scale, mu);
  -- Marketplace or own sale is ownership (S1.26), never the margin: a zero-margin cross-DMC
  -- sale still moves the buyer and the seller, and an own sale posts nothing to the operator book.
  market := seller IS DISTINCT FROM buyer_dmc;
  IF net + margin + markup = 0 AND fee = 0 THEN RETURN; END IF;

  IF market THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking', cur, 'Marketplace tour sale ' || b.booking_no) RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'dmc', buyer_dmc, net + margin, 0), (e, 'dmc', seller, 0, net);
    IF margin > 0 THEN INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES (e, 'platform_revenue', NULL, 0, margin); END IF;
  ELSIF fee > 0 THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking', cur, 'Platform fee ' || b.booking_no) RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'dmc', seller, fee, 0), (e, 'platform_revenue', NULL, 0, fee);
  END IF;

  IF b.type = 'sub' THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (buyer_dmc, p_booking, 'booking', cur, 'Sale ' || b.booking_no) RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, sell, 0), (e, 'dmc', buyer_dmc, 0, sell);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION bookings_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
    IF NEW.kind = 'tour' THEN PERFORM public.ledger_post_tour_booking(NEW.id);
    ELSE PERFORM public.ledger_post_booking(NEW.id); END IF;
  ELSIF OLD.status = 'approved' AND NEW.status IN ('cancelled','rejected') THEN
    PERFORM public.ledger_reverse_booking(NEW.id, NEW.status);
    -- Keep 092/154's penalty: replacing this function must not drop a cancellation charge.
    IF NEW.status = 'cancelled' THEN
      IF NEW.kind = 'tour' THEN PERFORM public.ledger_post_tour_cancel_penalty(NEW.id, now());
      ELSE PERFORM public.ledger_post_cancel_penalty(NEW.id, now()); END IF;
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- A tour booking has no hotel_id and no booking_nights, so 154's penalty function finds nothing to charge.
-- Same parties and books as 154: marketplace charges the buyer DMC in the operator book, an own sub sale
-- charges the sub in the seller's book; the fee comes from the snapshotted terms, never the live tour.
CREATE OR REPLACE FUNCTION ledger_post_tour_cancel_penalty(p_booking uuid, p_at timestamptz DEFAULT now())
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  b record; pct numeric; fee numeric; mu integer; e uuid; market boolean;
  seller_is_platform boolean; buyer uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking_cancel_penalty') THEN
    RETURN NULL;   -- one penalty per booking
  END IF;
  SELECT bk.booking_no, bk.currency, bk.total, bk.agency_id, tb.tour_date, tb.cancellation_terms, tb.minor_units,
         t.owner_agency_id, a.type, a.parent_agency_id
    INTO b
    FROM public.bookings bk
    JOIN public.tour_bookings tb ON tb.booking_id = bk.id
    JOIN public.tours t ON t.id = tb.tour_id
    JOIN public.agencies a ON a.id = bk.agency_id
   WHERE bk.id = p_booking AND bk.kind = 'tour';
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- Same rule as cancellationFeePercent(): the first snapshotted term at or beyond the days left wins.
  SELECT (c->>'feePercent')::numeric INTO pct
    FROM jsonb_array_elements(coalesce(b.cancellation_terms, '[]'::jsonb)) c
   WHERE (c->>'daysBefore')::int >= ceil(extract(epoch FROM (b.tour_date::timestamp AT TIME ZONE 'UTC' - p_at)) / 86400)
   ORDER BY (c->>'daysBefore')::int
   LIMIT 1;
  mu := greatest(coalesce(b.minor_units, 2), 0);
  fee := round(coalesce(b.total, 0) * coalesce(pct, 0) / 100, mu);
  IF fee <= 0 THEN RETURN NULL; END IF;   -- outside every term: nothing to charge

  buyer := CASE WHEN b.type = 'sub' THEN b.parent_agency_id ELSE b.agency_id END;
  IF buyer IS NULL THEN RETURN NULL; END IF;   -- orphan sub-agency: no party to charge, keep the cancellation working
  SELECT coalesce(is_platform_owner, false) INTO seller_is_platform FROM public.agencies WHERE id = b.owner_agency_id;
  market := b.owner_agency_id IS DISTINCT FROM buyer;

  IF market THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    IF seller_is_platform THEN
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer, fee, 0), (e, 'platform_revenue', NULL, 0, fee);
    ELSE
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer, fee, 0), (e, 'dmc', b.owner_agency_id, 0, fee);
    END IF;
  ELSIF b.type = 'sub' THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (b.owner_agency_id, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, fee, 0), (e, 'dmc', b.owner_agency_id, 0, fee);
  ELSE
    RETURN NULL;   -- direct master sale: buyer and seller are the same agency, nothing moves
  END IF;

  -- A marketplace buyer that books through a sub-agency also books the fee in its own book.
  IF market AND b.type = 'sub' THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (buyer, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, fee, 0), (e, 'dmc', buyer, 0, fee);
  END IF;
  RETURN e;
END $$;
