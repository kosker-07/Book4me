-- TRF-CANCEL-1 (S1.27 §6, S1.23; S1-261 cancellation, S1-266 cancelled job). Numbering (owner order 26 Nov
-- 2026): 158 is reserved for this task.
--
-- A sold transfer is a `bookings` row (migration 146), so its cancellation must reuse the one cancellation
-- path the hotel sale already uses: `bookings_ledger` (092) reverses the posted journal and calls
-- `ledger_post_cancel_penalty`; that function reads `bed4book_cancel_quote`. Both are extended here with a
-- transfer branch instead of being copied, so the simulation and the charge cannot drift apart.
--
-- Uploader's condition (S1.23, snapshotted on `transfer_bookings` at sale):
--   * `no_show`: no refund, the fee is the whole sale price;
--   * otherwise the policy's `freeUntilDays` / `penaltyValue` (percent) apply, anchored to the
--     transfer date's local midnight, just like the hotel's check-in midnight.
-- The fee is the seller's money, so the party structure matches 092: sub-agency debit / DMC credit.

CREATE OR REPLACE FUNCTION bed4book_cancel_quote(p_booking uuid, p_at timestamptz DEFAULT now(), p_timezone text DEFAULT 'Europe/Istanbul')
RETURNS TABLE(sell_total numeric, currency char(3), penalty_type text, penalty_value numeric,
              free_until_days integer, deadline timestamptz, deadline_text text, fee numeric)
LANGUAGE plpgsql STABLE AS $$
DECLARE
  b record; tr record; c jsonb; dl timestamptz; off interval; ofs text; sell numeric; nights int;
  days int; ptype text; pvalue numeric; mu int; anchor date; is_transfer boolean; no_show boolean; tz text;
BEGIN
  SELECT bk.kind, bk.check_in, bk.currency, bk.total, rp.cancellation_policy INTO b
    FROM public.bookings bk LEFT JOIN public.rate_plans rp ON rp.id = bk.rate_plan_id
   WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN; END IF;

  is_transfer := b.kind = 'transfer';
  tz := coalesce(nullif(p_timezone, ''), 'Europe/Istanbul');

  IF is_transfer THEN
    SELECT tb.cancellation_type, tb.cancellation_policy, tb.transfer_date INTO tr
      FROM public.transfer_bookings tb WHERE tb.booking_id = p_booking;
    IF NOT FOUND THEN RETURN; END IF;
    c := coalesce(tr.cancellation_policy, '{}'::jsonb);
    sell := coalesce(b.total, 0);
    nights := 0;
    anchor := tr.transfer_date;
    no_show := tr.cancellation_type = 'no_show';
  ELSE
    c := coalesce(b.cancellation_policy, '{}'::jsonb);
    SELECT coalesce(sum(n.sell_price * n.rooms), 0), count(DISTINCT n.stay_date) INTO sell, nights
      FROM public.booking_nights n WHERE n.booking_id = p_booking;
    anchor := b.check_in::date;
    no_show := false;
  END IF;

  SELECT coalesce(minor_units, 2) INTO mu FROM public.currencies WHERE code = b.currency;
  mu := coalesce(mu, 2);
  days  := coalesce((c->>'freeUntilDays')::int, 0);
  ptype := coalesce(nullif(c->>'penaltyType', ''), 'percent');
  pvalue := coalesce((c->>'penaltyValue')::numeric, 0);
  IF no_show THEN ptype := 'percent'; pvalue := 100; days := 0; END IF;

  dl := ((anchor - days)::timestamp) AT TIME ZONE tz;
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
    WHEN pvalue <= 0 THEN 0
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
  market boolean; e uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking_cancel_penalty') THEN
    RETURN NULL;   -- one penalty per booking
  END IF;
  SELECT bk.booking_no, bk.currency, bk.agency_id, bk.kind, h.owner_agency_id AS hotel_owner,
         a.type, a.parent_agency_id
    INTO b
    FROM public.bookings bk
    LEFT JOIN public.hotels h ON h.id = bk.hotel_id
    JOIN public.agencies a ON a.id = bk.agency_id
   WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF b.kind = 'transfer' THEN
    SELECT tc.owner_agency_id INTO seller
      FROM public.transfer_bookings tb
      JOIN public.transfer_contracts tc ON tc.id = tb.transfer_contract_id
     WHERE tb.booking_id = p_booking;
    market := false;
  ELSE
    seller := b.hotel_owner;
    SELECT coalesce(bool_or(marketplace_buyer_cost IS NOT NULL), false) INTO market
      FROM public.booking_nights WHERE booking_id = p_booking;
  END IF;
  IF seller IS NULL THEN RETURN NULL; END IF;

  SELECT * INTO q FROM public.bed4book_cancel_quote(p_booking, p_at);
  IF q.fee IS NULL OR q.fee <= 0 THEN RETURN NULL; END IF;

  buyer_type := b.type;
  buyer_parent := b.parent_agency_id;
  buyer := CASE WHEN buyer_type = 'sub' THEN buyer_parent ELSE b.agency_id END;
  IF buyer IS NULL THEN RETURN NULL; END IF;   -- orphan sub-agency: no party to charge, keep the cancellation working

  IF market THEN
    -- Operator book: the buyer DMC owes the seller DMC the fee.
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'dmc', buyer, q.fee, 0), (e, 'dmc', seller, 0, q.fee);
  ELSIF buyer_type = 'sub' THEN
    -- Own sale: the sub-agency owes its DMC the fee, in the DMC's own book.
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (seller, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, q.fee, 0), (e, 'dmc', seller, 0, q.fee);
  ELSIF buyer IS DISTINCT FROM seller THEN
    -- A master buyer of another agency's sale: same party structure as the marketplace operator book.
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking_cancel_penalty', b.currency, 'Cancellation penalty ' || b.booking_no)
      RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'dmc', buyer, q.fee, 0), (e, 'dmc', seller, 0, q.fee);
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
  SELECT id, status INTO j.id, j.status FROM transfer_ops_jobs WHERE transfer_booking_id = NEW.id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- A performed job is final: refuse the cancellation so a cancelled booking can never sit on a completed job,
  -- even for a writer that bypasses the route (the route locks the same row and answers 409 first).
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
