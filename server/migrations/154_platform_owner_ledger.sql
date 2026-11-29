-- S1.26 (owner decision 26 Nov, S1-255): a BED4BOOK-owned product settles with BED4BOOK, not with a DMC.
-- Whenever the seller is the platform owner row (migration 153), the seller's side of a marketplace entry is
-- BED4BOOK revenue instead of a DMC credit, so the operator book never shows the platform as its own counterparty.
-- Both functions are replacements of 050/092; nothing else changes. Re-runnable.
CREATE OR REPLACE FUNCTION ledger_post_booking(p_booking uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  b record; seller uuid; buyer_dmc uuid; cur char(3);
  sell numeric; net numeric; margin numeric; buyer_cost numeric; fee numeric; market boolean; e uuid;
  seller_is_platform boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking'
             AND NOT EXISTS (SELECT 1 FROM public.ledger_entries r WHERE r.reverses_id = ledger_entries.id)) THEN RETURN; END IF;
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
  market boolean; e uuid; seller_is_platform boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ledger_entries WHERE booking_id = p_booking AND kind = 'booking_cancel_penalty') THEN
    RETURN NULL;   -- one penalty per booking
  END IF;
  SELECT bk.booking_no, bk.currency, bk.agency_id, h.owner_agency_id, a.type, a.parent_agency_id
    INTO b
    FROM public.bookings bk
    JOIN public.hotels h ON h.id = bk.hotel_id
    JOIN public.agencies a ON a.id = bk.agency_id
   WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT * INTO q FROM public.bed4book_cancel_quote(p_booking, p_at);
  IF q.fee IS NULL OR q.fee <= 0 THEN RETURN NULL; END IF;

  seller := b.owner_agency_id;
  SELECT coalesce(is_platform_owner, false) INTO seller_is_platform FROM public.agencies WHERE id = seller;
  buyer_type := b.type;
  buyer_parent := b.parent_agency_id;
  buyer := CASE WHEN buyer_type = 'sub' THEN buyer_parent ELSE b.agency_id END;
  IF buyer IS NULL THEN RETURN NULL; END IF;   -- orphan sub-agency: no party to charge, keep the cancellation working
  SELECT coalesce(bool_or(marketplace_buyer_cost IS NOT NULL), false) INTO market
    FROM public.booking_nights WHERE booking_id = p_booking;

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
