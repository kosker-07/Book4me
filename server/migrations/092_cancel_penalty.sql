-- Migration 092 / mutation M94. Numbering (owner order 20 Nov 2026): 088 stays reserved for #309
-- (Hotelbeds), 089/090 are in flight on other branches; S4.10 therefore lands as 092. M93 belongs to the
-- MA1 AI cost line (#322) and is not used here.
--
-- S4.10 (S4-034): a cancellation after approval reverses the posted journal in full (050) and, when the
-- cancellation falls inside the rate plan's penalty window, adds one separate `booking_cancel_penalty`
-- entry. The ledger stays append-only: nothing is ever updated, only new entries are inserted.
--
-- The free-cancel deadline is the hotel's local midnight. BED4BOOK hotels have no time zone column yet, so
-- the function defaults to Europe/Istanbul and takes the zone as an argument, ready for a later column.

ALTER TABLE ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_kind_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_kind_check
  CHECK (kind IN ('booking','reversal','booking_cancel_penalty'));

-- Single implementation for the quote API and for posting, so the simulation and the charge never disagree.
CREATE OR REPLACE FUNCTION bed4book_cancel_quote(p_booking uuid, p_at timestamptz DEFAULT now(), p_timezone text DEFAULT 'Europe/Istanbul')
RETURNS TABLE(sell_total numeric, currency char(3), penalty_type text, penalty_value numeric,
              free_until_days integer, deadline timestamptz, deadline_text text, fee numeric)
LANGUAGE plpgsql STABLE AS $$
DECLARE
  b record; c jsonb; dl timestamptz; off interval; ofs text; sell numeric; nights int;
  days int; ptype text; pvalue numeric;
BEGIN
  SELECT bk.check_in, bk.currency, rp.cancellation_policy INTO b
    FROM public.bookings bk JOIN public.rate_plans rp ON rp.id = bk.rate_plan_id
   WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN; END IF;

  c := coalesce(b.cancellation_policy, '{}'::jsonb);
  SELECT coalesce(sum(n.sell_price * n.rooms), 0), count(*) INTO sell, nights
    FROM public.booking_nights n WHERE n.booking_id = p_booking;
  days  := coalesce((c->>'freeUntilDays')::int, 0);
  ptype := coalesce(nullif(c->>'penaltyType', ''), 'percent');
  pvalue := coalesce((c->>'penaltyValue')::numeric, 0);

  dl := ((b.check_in::date - days)::timestamp) AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul');
  -- Session time zones make to_char(dl,'OF') unreliable; derive the offset from the two wall clocks.
  off := (dl AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul')) - (dl AT TIME ZONE 'UTC');
  ofs := (CASE WHEN off < interval '0' THEN '-' ELSE '+' END)
         || lpad(abs(extract(hour FROM off))::int::text, 2, '0') || ':'
         || lpad(abs(extract(minute FROM off))::int::text, 2, '0');

  sell_total := round(sell, 2);
  currency := b.currency;
  penalty_type := ptype;
  penalty_value := pvalue;
  free_until_days := days;
  deadline := dl;
  deadline_text := to_char(dl AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul'), 'YYYY-MM-DD"T"HH24:MI:SS')
                   || ofs;
  fee := CASE
    WHEN pvalue <= 0 OR nights = 0 THEN 0
    WHEN p_at < dl THEN 0                                    -- still inside the free window
    WHEN ptype = 'nights' THEN round(sell * least(pvalue, nights) / nights, 2)
    ELSE round(sell * pvalue / 100, 2)                       -- percent of the sell price
  END;
  RETURN NEXT;
END $$;

-- Charges the penalty to the buyer DMC in the operator book; BED4BOOK keeps the fee as revenue.
CREATE OR REPLACE FUNCTION ledger_post_cancel_penalty(p_booking uuid, p_at timestamptz DEFAULT now())
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  b record; q record; buyer uuid; e uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking_cancel_penalty') THEN
    RETURN NULL;   -- one penalty per booking
  END IF;
  SELECT bk.booking_no, bk.currency, bk.agency_id, a.type, a.parent_agency_id INTO b
    FROM public.bookings bk JOIN public.agencies a ON a.id = bk.agency_id
   WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT * INTO q FROM public.bed4book_cancel_quote(p_booking, p_at);
  IF q.fee IS NULL OR q.fee <= 0 THEN RETURN NULL; END IF;

  buyer := CASE WHEN b.type = 'sub' THEN b.parent_agency_id ELSE b.agency_id END;

  INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
    VALUES (NULL, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
    RETURNING id INTO e;
  INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
    (e, 'dmc', buyer, q.fee, 0), (e, 'platform_revenue', NULL, 0, q.fee);
  RETURN e;
END $$;

CREATE OR REPLACE FUNCTION bookings_ledger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
    PERFORM public.ledger_post_booking(NEW.id);
  ELSIF OLD.status = 'approved' AND NEW.status IN ('cancelled','rejected') THEN
    PERFORM public.ledger_reverse_booking(NEW.id, NEW.status);
    IF NEW.status = 'cancelled' THEN PERFORM public.ledger_post_cancel_penalty(NEW.id, now()); END IF;
  END IF;
  RETURN NULL;
END $$;
