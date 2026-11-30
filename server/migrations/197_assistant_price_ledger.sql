-- AI3 (#549, S1-174): an assistant price change must reconcile the ledger, not only bookings.total.
-- The change posts one adjusting entry (kind 'booking_price_adjust') in the book that carries the
-- receivable, so the party balance always equals bookings.total:
--   * a sub-agency sale: the buyer DMC's book, sub debit / DMC credit;
--   * a marketplace sale by a DMC itself: the operator book, buyer DMC debit / seller DMC credit;
--   * a DMC's own direct sale posts no receivable, so there is nothing to adjust.
-- The amount comes from the posted sale lines, not from bookings.total, so an earlier drift is corrected too.
-- No row is locked: the caller's conditional UPDATE on the price it read is the guard.

-- Add the new kind; every kind earlier migrations allow must keep working.
ALTER TABLE public.ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_kind_check;
ALTER TABLE public.ledger_entries ADD CONSTRAINT ledger_entries_kind_check
  CHECK (kind IN ('booking','reversal','ai_cost','booking_cancel_penalty','booking_price_adjust'));

CREATE OR REPLACE FUNCTION public.ledger_post_price_adjust(p_booking uuid, p_new_total numeric) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  b record; book uuid; posted numeric; has_sale boolean; delta numeric; amt numeric; dr numeric; cr numeric; e uuid;
BEGIN
  IF p_new_total IS NULL OR p_new_total < 0 THEN RAISE EXCEPTION 'INVALID_PRICE'; END IF;
  SELECT bk.booking_no, bk.currency, bk.agency_id, h.owner_agency_id, a.type, a.parent_agency_id
    INTO b FROM public.bookings bk JOIN public.hotels h ON h.id = bk.hotel_id
     JOIN public.agencies a ON a.id = bk.agency_id WHERE bk.id = p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF b.type = 'sub' THEN
    book := b.parent_agency_id;
    IF book IS NULL THEN RETURN NULL; END IF;
    SELECT coalesce(sum(l.debit - l.credit), 0), coalesce(bool_or(en.kind = 'booking'), false) INTO posted, has_sale
      FROM public.ledger_entries en JOIN public.ledger_lines l ON l.entry_id = en.id
     WHERE en.booking_id = p_booking AND en.book_owner_id = book AND en.kind IN ('booking','booking_price_adjust')
       AND l.party_kind = 'sub' AND l.party_agency_id = b.agency_id
       AND NOT EXISTS (SELECT 1 FROM public.ledger_entries r WHERE r.reverses_id = en.id);
  ELSIF EXISTS (SELECT 1 FROM public.booking_nights n WHERE n.booking_id = p_booking AND n.marketplace_buyer_cost IS NOT NULL) THEN
    book := NULL;
    SELECT coalesce(sum(l.debit - l.credit), 0), coalesce(bool_or(en.kind = 'booking'), false) INTO posted, has_sale
      FROM public.ledger_entries en JOIN public.ledger_lines l ON l.entry_id = en.id
     WHERE en.booking_id = p_booking AND en.book_owner_id IS NULL AND en.kind IN ('booking','booking_price_adjust')
       AND l.party_kind = 'dmc' AND l.party_agency_id = b.agency_id
       AND NOT EXISTS (SELECT 1 FROM public.ledger_entries r WHERE r.reverses_id = en.id);
  ELSE
    RETURN NULL;   -- nothing was posted for this booking: no receivable to reconcile
  END IF;
  -- A zero posted balance must still post: an earlier price change (or a fully reversed sale) can drive the
  -- receivable to zero, and skipping here would leave every later change out of the ledger. Skip only when the
  -- booking has no posted sale line at all.
  IF NOT coalesce(has_sale, false) THEN RETURN NULL; END IF;

  delta := p_new_total - posted;
  IF delta = 0 THEN RETURN NULL; END IF;
  amt := abs(delta);
  dr := CASE WHEN delta > 0 THEN amt ELSE 0 END;
  cr := CASE WHEN delta > 0 THEN 0 ELSE amt END;
  INSERT INTO public.ledger_entries(book_owner_id, booking_id, kind, currency, description)
    VALUES (book, p_booking, 'booking_price_adjust', b.currency, 'Price adjustment ' || b.booking_no) RETURNING id INTO e;
  IF book IS NULL THEN
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'dmc', b.agency_id, dr, cr), (e, 'dmc', b.owner_agency_id, cr, dr);
  ELSE
    INSERT INTO public.ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES
      (e, 'sub', b.agency_id, dr, cr), (e, 'dmc', book, cr, dr);
  END IF;
  RETURN e;
END $$;

-- One statement: the conditional write and its compensating entry commit or roll back together, so a failing
-- ledger write leaves the price unchanged.
CREATE OR REPLACE FUNCTION public.assistant_apply_price_change(p_booking uuid, p_agency uuid, p_new_total numeric) RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE before_total numeric;
BEGIN
  IF p_new_total IS NULL OR p_new_total < 0 THEN RAISE EXCEPTION 'INVALID_PRICE'; END IF;
  SELECT total INTO before_total FROM public.bookings WHERE id = p_booking AND agency_id = p_agency;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF before_total = p_new_total THEN RETURN before_total; END IF;
  UPDATE public.bookings SET total = p_new_total, updated_at = now()
   WHERE id = p_booking AND agency_id = p_agency AND total = before_total;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRICE_CHANGED'; END IF;
  PERFORM public.ledger_post_price_adjust(p_booking, p_new_total);
  RETURN before_total;
END $$;
