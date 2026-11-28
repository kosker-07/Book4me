-- TRF-CANCEL-1 (S1.27 §6, S1.23; S1-261 cancellation, S1-266 cancelled job). Owner numbering: 158 was the
-- original name; renumbered to 186 so the trigger follows the transfer_ops tables (182/183) on a fresh DB.
--
-- A sold transfer is a `bookings` row (migration 146), so its cancellation must reuse the one cancellation
-- path the hotel sale already uses: `bookings_ledger` (092) reverses the posted journal and calls
-- `ledger_post_cancel_penalty`; that function reads `bed4book_cancel_quote`. Both are extended here with a
-- transfer branch instead of being copied, so the simulation and the charge cannot drift apart.
--
-- This file must not downgrade 181: it keeps 181's transfer parsing (the sale snapshots `freeUntilHours` +
-- `percents` from the upload) and its marketplace party structure, and only adds the cancel rules below.
--
-- Uploader's condition (S1.23, snapshotted on `transfer_bookings` at sale):
--   * `no_show`: no refund, the fee is the whole sale price;
--   * otherwise the policy's percent applies once the window closed (hours before the pickup, or
--     `freeUntilDays` before the transfer date on rows written with the normalised form). A `nights` penalty
--     on a transfer is pinned to the same percent of the sell price: a transfer has no room-nights.
-- The fee is the seller's money, so the party structure matches 092. A marketplace sale posts it in the
-- operator book and the buyer DMC's own book; a direct sale posts it in the seller's own book only.

CREATE OR REPLACE FUNCTION bed4book_cancel_quote(p_booking uuid, p_at timestamptz DEFAULT now(), p_timezone text DEFAULT 'Europe/Istanbul')
RETURNS TABLE(sell_total numeric, currency char(3), penalty_type text, penalty_value numeric,
              free_until_days integer, deadline timestamptz, deadline_text text, fee numeric)
LANGUAGE plpgsql STABLE AS $$
DECLARE
  b record; tr record; c jsonb; dl timestamptz; off interval; ofs text; sell numeric; nights int;
  days int; ptype text; pvalue numeric; mu int; tz text; is_transfer boolean; no_show boolean;
  free_hours int; pickup timestamptz;
BEGIN
  SELECT bk.kind, bk.check_in, bk.currency, bk.total, rp.cancellation_policy INTO b
    FROM public.bookings bk LEFT JOIN public.rate_plans rp ON rp.id = bk.rate_plan_id
   WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN; END IF;

  is_transfer := b.kind = 'transfer';
  tz := coalesce(nullif(p_timezone, ''), 'Europe/Istanbul');

  IF is_transfer THEN
    SELECT tb.cancellation_type, tb.cancellation_policy, tb.transfer_date, tb.pickup_at INTO tr
      FROM public.transfer_bookings tb WHERE tb.booking_id = p_booking;
    IF NOT FOUND THEN RETURN; END IF;
    c := coalesce(tr.cancellation_policy, '{}'::jsonb);
    sell := coalesce(b.total, 0);
    nights := 0;
    no_show := tr.cancellation_type = 'no_show';
    -- The sale snapshots the uploader's condition verbatim (freeUntilHours + percents); older rows carry a
    -- normalised freeUntilDays + penaltyValue. Both forms price the same window.
    free_hours := coalesce((c->>'freeUntilHours')::int, (c->>'deadlineHours')::int);
    pickup := coalesce(tr.pickup_at, (tr.transfer_date::timestamp) AT TIME ZONE tz);
  ELSE
    c := coalesce(b.cancellation_policy, '{}'::jsonb);
    SELECT coalesce(sum(n.sell_price * n.rooms), 0), count(DISTINCT n.stay_date) INTO sell, nights
      FROM public.booking_nights n WHERE n.booking_id = p_booking;
    no_show := false;
  END IF;

  SELECT coalesce(minor_units, 2) INTO mu FROM public.currencies WHERE code = b.currency;
  mu := coalesce(mu, 2);
  days  := coalesce((c->>'freeUntilDays')::int, coalesce(free_hours, 0) / 24);
  ptype := coalesce(nullif(c->>'penaltyType', ''), 'percent');
  -- An upload carries one flat percent list; the first entry is the penalty that applies inside the window.
  pvalue := coalesce((c->>'penaltyValue')::numeric, (c->'percents'->>0)::numeric,
                     (c->>'penaltyPercent')::numeric, 0);
  IF no_show THEN ptype := 'percent'; pvalue := 100; days := 0; END IF;

  IF is_transfer THEN
    dl := CASE WHEN free_hours IS NOT NULL AND NOT no_show THEN pickup - make_interval(hours => free_hours)
               ELSE ((tr.transfer_date - days)::timestamp) AT TIME ZONE tz END;
  ELSE
    dl := ((b.check_in::date - days)::timestamp) AT TIME ZONE tz;
  END IF;
  -- Session time zones make to_char(dl,'OF') unreliable; derive the offset from the two wall clocks.
  off := (dl AT TIME ZONE tz) - (dl AT TIME ZONE 'UTC');
  ofs := (CASE WHEN off < interval '0' THEN '-' ELSE '+' END)
         || lpad(abs(extract(hour FROM off))::int::text, 2, '0') || ':'
         || lpad(abs(extract(minute FROM off))::int::text, 2, '0');

  sell_total := round(sell, mu);
  currency := b.currency;
  penalty_type := ptype;
  penalty_value := pvalue;
  free_until_days := days;
  deadline := dl;
  deadline_text := to_char(dl AT TIME ZONE tz, 'YYYY-MM-DD"T"HH24:MI:SS') || ofs;
  fee := CASE
    WHEN pvalue <= 0 OR (NOT is_transfer AND nights = 0) THEN 0
    WHEN no_show THEN round(sell, mu)                        -- no-show upload: no refund at all
    WHEN p_at < dl THEN 0                                    -- still inside the free window
    WHEN ptype = 'nights' AND is_transfer THEN round(sell * pvalue / 100, mu)  -- no nights on a transfer
    WHEN ptype = 'nights' THEN (                             -- price of the first N calendar nights, all rooms
      SELECT round(coalesce(sum(t.sell_price), 0), mu) FROM (
        SELECT n.sell_price * n.rooms AS sell_price FROM public.booking_nights n
         WHERE n.booking_id = p_booking
           AND n.stay_date < b.check_in::date + least(pvalue, nights)::int
      ) t)
    ELSE round(sell * pvalue / 100, mu)                      -- percent of the sell price
  END;
  RETURN NEXT;
END $$;

-- Same party structure as 092. A transfer has no hotel row, so the seller is the transfer contract's owner;
-- the sale route only sells the buyer's own DMC products, so a direct master sale moves no money.
CREATE OR REPLACE FUNCTION ledger_post_cancel_penalty(p_booking uuid, p_at timestamptz DEFAULT now())
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  b record; q record; seller uuid; buyer uuid; buyer_type text; buyer_parent uuid;
  market boolean; e uuid; seller_is_platform boolean; is_transfer boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking_cancel_penalty') THEN
    RETURN NULL;   -- one penalty per booking
  END IF;

  SELECT bk.kind = 'transfer' INTO is_transfer FROM public.bookings bk WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF is_transfer THEN
    -- The seller is the contract owner; a transfer is always priced through the marketplace chain.
    SELECT bk.booking_no, bk.currency, bk.agency_id, a.type, a.parent_agency_id, tc.owner_agency_id
      INTO b
      FROM public.bookings bk
      JOIN public.agencies a ON a.id = bk.agency_id
      JOIN public.transfer_bookings tb ON tb.booking_id = bk.id
      JOIN public.transfer_contracts tc ON tc.id = tb.transfer_contract_id
     WHERE bk.id = p_booking;
    IF NOT FOUND THEN RETURN NULL; END IF;
    -- Mirror the sale's own books: a marketplace sale posted an operator-book entry, a direct sale did not.
    SELECT EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking
                     AND kind = 'booking' AND book_owner_id IS NULL) INTO market;
  ELSE
    SELECT bk.booking_no, bk.currency, bk.agency_id, h.owner_agency_id, a.type, a.parent_agency_id
      INTO b
      FROM public.bookings bk
      JOIN public.hotels h ON h.id = bk.hotel_id
      JOIN public.agencies a ON a.id = bk.agency_id
     WHERE bk.id = p_booking;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT coalesce(bool_or(marketplace_buyer_cost IS NOT NULL), false) INTO market
      FROM public.booking_nights WHERE booking_id = p_booking;
  END IF;

  SELECT * INTO q FROM public.bed4book_cancel_quote(p_booking, p_at);
  IF q.fee IS NULL OR q.fee <= 0 THEN RETURN NULL; END IF;

  seller := b.owner_agency_id;
  SELECT coalesce(is_platform_owner, false) INTO seller_is_platform FROM public.agencies WHERE id = seller;
  buyer_type := b.type;
  buyer_parent := b.parent_agency_id;
  buyer := CASE WHEN buyer_type = 'sub' THEN buyer_parent ELSE b.agency_id END;
  IF buyer IS NULL THEN RETURN NULL; END IF;   -- orphan sub-agency: no party to charge, keep the cancellation working

  IF market THEN
    -- Operator book: the buyer DMC owes the fee to the seller, or to BED4BOOK when it sells its own product.
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    IF seller_is_platform THEN
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer, q.fee, 0), (e, 'platform_revenue', NULL, 0, q.fee);
    ELSE
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer, q.fee, 0), (e, 'dmc', seller, 0, q.fee);
    END IF;
  ELSIF buyer_type = 'sub' THEN
    -- Own sale: the sub-agency owes its DMC the fee, in the DMC's own book.
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (seller, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, q.fee, 0), (e, 'dmc', seller, 0, q.fee);
  ELSE
    RETURN NULL;   -- direct master sale: buyer and seller are the same agency, nothing moves
  END IF;

  -- A marketplace buyer that books through a sub-agency also books the fee in its own book.
  IF market AND buyer_type = 'sub' THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (buyer, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, q.fee, 0), (e, 'dmc', buyer, 0, q.fee);
  END IF;
  RETURN e;
END $$;

-- S1-266: the operations job follows the sale's cancellation and records why. A performed job (`completed`)
-- is final: the route refuses the cancellation before this trigger can run, and this guard keeps the same
-- rule for any other writer. Re-syncing a job the operations team already cancelled is a no-op.
CREATE OR REPLACE FUNCTION transfer_ops_job_from_cancel() RETURNS trigger AS $$
DECLARE j transfer_ops_jobs%ROWTYPE;
BEGIN
  IF NEW.status <> 'cancelled' OR OLD.status IS NOT DISTINCT FROM 'cancelled' THEN RETURN NULL; END IF;
  SELECT id, status INTO j.id, j.status FROM transfer_ops_jobs WHERE transfer_booking_id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- A performed job is final: refuse the cancellation so a cancelled booking can never sit on a completed job,
  -- even for a writer that bypasses the route (the route's compare-and-set answers 409 first).
  IF j.status = 'completed' THEN
    RAISE EXCEPTION 'transfer operations job % is already completed', j.id USING ERRCODE = 'check_violation';
  END IF;
  IF j.status = 'cancelled' THEN RETURN NULL; END IF;
  UPDATE transfer_ops_jobs SET status = 'cancelled', updated_at = now() WHERE id = j.id AND status = j.status;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO transfer_job_status_history(job_id, from_status, to_status, note)
    VALUES (j.id, j.status, 'cancelled', 'Transfer sale cancelled');
  RETURN NULL;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS transfer_ops_job_from_cancel ON bookings;
CREATE TRIGGER transfer_ops_job_from_cancel AFTER UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION transfer_ops_job_from_cancel();
