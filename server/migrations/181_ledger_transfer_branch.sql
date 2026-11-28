-- TRF-SALE-1 step 3 (S1-261 "credit, ledger, proforma and voucher are reused"): a transfer sale must post
-- a journal and, when cancelled inside its penalty window, a penalty. 050/154 join `hotels` for the seller and
-- sum `booking_nights` for the amounts; a transfer booking has neither, so approval posted nothing and the
-- cancellation path could not price a fee.
--
-- This migration replaces three functions with kind-aware versions:
--   * bed4book_cancel_quote (092) — a transfer branch prices the fee from the terms snapshotted on the sale
--     (transfer_bookings.cancellation_policy): free until `freeUntilHours` before the pickup, then the first
--     `percents` entry of the sale price.
--   * ledger_post_booking (050, redefined in 154) — a transfer branch takes the seller from transfer_contracts
--     and the amounts from booking_price_snapshots.markup (net / platformMargin / buyerMarkup), then posts the
--     same marketplace journal as a hotel sale.
--   * ledger_post_cancel_penalty (092, redefined in 154) — the same transfer seller, so the shared posting body
--     runs unchanged.
-- Hotel rows keep their exact behaviour. Re-runnable.

CREATE OR REPLACE FUNCTION bed4book_cancel_quote(p_booking uuid, p_at timestamptz DEFAULT now(), p_timezone text DEFAULT 'Europe/Istanbul')
RETURNS TABLE(sell_total numeric, currency char(3), penalty_type text, penalty_value numeric,
              free_until_days integer, deadline timestamptz, deadline_text text, fee numeric)
LANGUAGE plpgsql STABLE AS $$
DECLARE
  b record; c jsonb; dl timestamptz; off interval; ofs text; sell numeric; nights int;
  days int; ptype text; pvalue numeric; mu int;
  pickup timestamptz; free_hours int;
BEGIN
  -- Transfer sale: no rate plan and no nights, so the terms come from the snapshot taken at sale time.
  SELECT bk.total, bk.currency, tb.transfer_date, tb.pickup_at, tb.cancellation_policy INTO b
    FROM public.bookings bk JOIN public.transfer_bookings tb ON tb.booking_id = bk.id
   WHERE bk.id = p_booking AND bk.kind = 'transfer';
  IF FOUND THEN
    c := coalesce(b.cancellation_policy, '{}'::jsonb);
    SELECT coalesce(minor_units, 2) INTO mu FROM public.currencies WHERE code = b.currency;
    mu := coalesce(mu, 2);
    pickup := coalesce(b.pickup_at,
      (b.transfer_date::timestamp) AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul'));
    free_hours := coalesce((c->>'freeUntilHours')::int, (c->>'deadlineHours')::int, 0);
    ptype := coalesce(nullif(c->>'penaltyType', ''), 'percent');
    -- An upload carries one flat percent list; the first entry is the penalty that applies inside the window.
    pvalue := coalesce((c->'percents'->>0)::numeric, (c->>'penaltyPercent')::numeric, (c->>'penaltyValue')::numeric, 0);
    dl := pickup - make_interval(hours => free_hours);
    off := (dl AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul')) - (dl AT TIME ZONE 'UTC');
    ofs := (CASE WHEN off < interval '0' THEN '-' ELSE '+' END)
           || lpad(abs(extract(hour FROM off))::int::text, 2, '0') || ':'
           || lpad(abs(extract(minute FROM off))::int::text, 2, '0');

    sell_total := round(coalesce(b.total, 0), mu);
    currency := b.currency;
    penalty_type := ptype;
    penalty_value := pvalue;
    free_until_days := free_hours / 24;
    deadline := dl;
    deadline_text := to_char(dl AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul'), 'YYYY-MM-DD"T"HH24:MI:SS')
                     || ofs;
    fee := CASE
      WHEN pvalue <= 0 THEN 0
      WHEN p_at < dl THEN 0                                  -- still inside the free window
      WHEN ptype = 'percent' THEN round(coalesce(b.total, 0) * pvalue / 100, mu)
      ELSE 0
    END;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT bk.check_in, bk.currency, rp.cancellation_policy INTO b
    FROM public.bookings bk JOIN public.rate_plans rp ON rp.id = bk.rate_plan_id
   WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN; END IF;

  c := coalesce(b.cancellation_policy, '{}'::jsonb);
  SELECT coalesce(sum(n.sell_price * n.rooms), 0), count(DISTINCT n.stay_date) INTO sell, nights
    FROM public.booking_nights n WHERE n.booking_id = p_booking;
  SELECT coalesce(minor_units, 2) INTO mu FROM public.currencies WHERE code = b.currency;
  mu := coalesce(mu, 2);
  days  := coalesce((c->>'freeUntilDays')::int, 0);
  ptype := coalesce(nullif(c->>'penaltyType', ''), 'percent');
  pvalue := coalesce((c->>'penaltyValue')::numeric, 0);

  dl := ((b.check_in::date - days)::timestamp) AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul');
  -- Session time zones make to_char(dl,'OF') unreliable; derive the offset from the two wall clocks.
  off := (dl AT TIME ZONE coalesce(nullif(p_timezone, ''), 'Europe/Istanbul')) - (dl AT TIME ZONE 'UTC');
  ofs := (CASE WHEN off < interval '0' THEN '-' ELSE '+' END)
         || lpad(abs(extract(hour FROM off))::int::text, 2, '0') || ':'
         || lpad(abs(extract(minute FROM off))::int::text, 2, '0');

  sell_total := round(sell, mu);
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

CREATE OR REPLACE FUNCTION ledger_post_booking(p_booking uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  b record; seller uuid; buyer_dmc uuid; cur char(3);
  sell numeric; net numeric; margin numeric; buyer_cost numeric; fee numeric; market boolean; e uuid;
  seller_is_platform boolean; m jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking'
             AND NOT EXISTS (SELECT 1 FROM public.ledger_entries r WHERE r.reverses_id = ledger_entries.id)) THEN RETURN; END IF;

  -- Transfer sale: the seller is the contract owner; the amounts are the sale's own price snapshot.
  IF EXISTS (SELECT 1 FROM public.bookings WHERE id = p_booking AND kind = 'transfer') THEN
    SELECT bk.booking_no, bk.agency_id, bk.currency, bk.total, a.type, a.parent_agency_id,
           tc.owner_agency_id, s.markup
      INTO b
      FROM public.bookings bk
      JOIN public.agencies a ON a.id = bk.agency_id
      JOIN public.transfer_bookings tb ON tb.booking_id = bk.id
      JOIN public.transfer_contracts tc ON tc.id = tb.transfer_contract_id
      LEFT JOIN public.booking_price_snapshots s ON s.booking_id = bk.id
     WHERE bk.id = p_booking;
    IF NOT FOUND THEN RETURN; END IF;
    seller := b.owner_agency_id;
    m := coalesce(b.markup, '{}'::jsonb);
    net := (m->>'net')::numeric;
    margin := (m->>'platformMargin')::numeric;
    cur := b.currency;
    buyer_dmc := CASE WHEN b.type = 'sub' THEN b.parent_agency_id ELSE b.agency_id END;
    buyer_cost := coalesce(net, 0) + coalesce(margin, 0);
    sell := coalesce(b.total, buyer_cost + coalesce((m->>'buyerMarkup')::numeric, 0), 0);
    IF sell <= 0 THEN RETURN; END IF;   -- nothing priced: nothing to post

    SELECT coalesce(is_platform_owner, false) INTO seller_is_platform FROM public.agencies WHERE id = seller;
    -- Operator book: the buying DMC owes the buyer cost; the seller earns the net, the platform the margin.
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking', cur, 'Marketplace sale ' || b.booking_no) RETURNING id INTO e;
    IF seller_is_platform THEN
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer_dmc, buyer_cost, 0), (e, 'platform_revenue', NULL, 0, buyer_cost);
    ELSE
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer_dmc, buyer_cost, 0), (e, 'dmc', seller, 0, net);
      IF margin > 0 THEN INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES (e, 'platform_revenue', NULL, 0, margin); END IF;
    END IF;

    -- Buyer DMC's own book: its sub-agency owes it the sale price.
    IF b.type = 'sub' THEN
      INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
        VALUES (buyer_dmc, p_booking, 'booking', cur, 'Sale ' || b.booking_no) RETURNING id INTO e;
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'sub', b.agency_id, sell, 0), (e, 'dmc', buyer_dmc, 0, sell);
    END IF;
    RETURN;
  END IF;

  SELECT bk.id, bk.booking_no, bk.agency_id, bk.currency, h.owner_agency_id, a.parent_agency_id, a.type
    INTO b FROM public.bookings bk JOIN public.hotels h ON h.id = bk.hotel_id JOIN public.agencies a ON a.id = bk.agency_id WHERE bk.id = p_booking;
  seller := b.owner_agency_id; cur := b.currency;
  SELECT coalesce(is_platform_owner, false) INTO seller_is_platform FROM public.agencies WHERE id = seller;
  buyer_dmc := CASE WHEN b.type = 'sub' THEN b.parent_agency_id ELSE b.agency_id END;
  SELECT coalesce(sum(sell_price * rooms),0), coalesce(sum(net_price * rooms),0),
         coalesce(sum(marketplace_platform_margin * rooms),0), coalesce(sum(marketplace_buyer_cost * rooms),0),
         coalesce(sum(marketplace_platform_fee * rooms),0), bool_or(marketplace_buyer_cost IS NOT NULL)
    INTO sell, net, margin, buyer_cost, fee, market FROM public.booking_nights WHERE booking_id = p_booking;
  IF sell = 0 THEN RETURN; END IF;   -- nothing priced (e.g. no nights): nothing to post

  -- Operator book
  IF coalesce(market, false) THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking', cur, 'Marketplace sale ' || b.booking_no) RETURNING id INTO e;
    IF seller_is_platform THEN
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer_dmc, buyer_cost, 0), (e, 'platform_revenue', NULL, 0, buyer_cost);
    ELSE
      INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
        (e, 'dmc', buyer_dmc, buyer_cost, 0), (e, 'dmc', seller, 0, net);
      IF margin > 0 THEN INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES (e, 'platform_revenue', NULL, 0, margin); END IF;
    END IF;
  ELSIF fee > 0 AND NOT seller_is_platform THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (NULL, p_booking, 'booking', cur, 'Platform fee ' || b.booking_no) RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'dmc', seller, fee, 0), (e, 'platform_revenue', NULL, 0, fee);
  END IF;

  -- Buyer DMC's own book: its sub-agency owes it the sale price.
  IF b.type = 'sub' THEN
    INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
      VALUES (buyer_dmc, p_booking, 'booking', cur, 'Sale ' || b.booking_no) RETURNING id INTO e;
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, sell, 0), (e, 'dmc', buyer_dmc, 0, sell);
  END IF;
END $$;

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
    market := true;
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
