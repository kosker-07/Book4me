// TOUR-1 part 2 (S1.29 §2/§3): tour search, tour sale, departures and capacity.
//
// A tour sale is a `bookings` row with kind = 'tour' (see migration 165). Price chain, credit,
// ledger, status history and the signed quote are the hotel/transfer ones, not a second engine:
// net (tour prices) -> platform margin (distribution rule) -> buyer DMC markup -> sale.
// Capacity is one atomic conditional UPDATE, so two concurrent sales can never oversell.
import { PoolClient } from "pg";
import { pool, withTransaction } from "./db";
import { audit, httpError } from "./http";
import { createHash, randomUUID } from "node:crypto";
import { creditExceeded } from "./credit";
import { CURRENCIES } from "./reference";
import { FxRate, loadFreshRates } from "./fx";
import { formatMinor, parseMinor, priceMarketplaceChain } from "./pricing";
import { TourQuoteFacts } from "./quotes";
import { isDate, TourCancellationInput } from "./tours";

export interface TourScope {
  agencyId: string;
  buyerDmcId: string;
  isSub: boolean;
  markupPercent: string;
}

type Db = Pick<PoolClient, "query">;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const int = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : null;

/** The buyer DMC and its markup: a sub-agency is priced by its parent (S1.26, never from the body). */
export async function tourScope(db: Db, agencyId: string): Promise<TourScope> {
  const { rows } = await db.query("SELECT id, type, parent_agency_id FROM agencies WHERE id = $1", [agencyId]);
  const a = rows[0];
  if (!a) throw httpError(404, "AGENCY_NOT_FOUND");
  const isSub = a.type === "sub";
  const buyerDmcId = isSub ? a.parent_agency_id : a.id;
  if (!buyerDmcId) throw httpError(403, "TOUR_NOT_ENABLED");
  const dmc = (await db.query("SELECT marketplace_markup_percent FROM agencies WHERE id = $1", [buyerDmcId])).rows[0];
  return { agencyId, buyerDmcId, isSub, markupPercent: String(dmc?.marketplace_markup_percent ?? 0) };
}

/** The DMC-own tour carries `specialOffer` only for its own sub-agencies (S1-311). */
export function tourSealVisible(specialOffer: boolean, ownerAgencyId: string, buyerDmcId: string): boolean {
  return specialOffer === true && ownerAgencyId === buyerDmcId;
}

export function tourNetMinor(row: { adult_price: string; infant_price: string; child_bands: any }, adults: number, childAges: number[], infants: number, digits = 2): number {
  let minor = parseMinor(row.adult_price, digits) * adults;
  for (const age of childAges) {
    const band = (Array.isArray(row.child_bands) ? row.child_bands : []).find((b: any) => age >= Number(b.minAge) && age <= Number(b.maxAge));
    if (!band) throw httpError(409, "CHILD_AGE_OUT_OF_RANGE", { age });
    minor += parseMinor(band.price, digits);
  }
  if (infants) minor += parseMinor(row.infant_price, digits) * infants;
  return minor;
}

export interface TourPax { adults: number; childAges: number[]; infants: number }

/** Validates the pax body of a search or a booking; every failed field is reported, never a throw. */
export function parsePax(src: any, fields: Record<string, string>): TourPax | null {
  const adults = int(src?.adults ?? src?.pax?.adults);
  const infants = int(src?.infants ?? src?.pax?.infants ?? 0);
  const rawAges = src?.childAges ?? src?.pax?.childAges ?? [];
  const childAges: number[] = [];
  if (adults === null || adults < 1 || adults > 50) fields.adults = "1..50";
  if (infants === null || infants < 0 || infants > 20) fields.infants = "0..20";
  if (!Array.isArray(rawAges)) fields.childAges = "A list of ages";
  else for (const [i, v] of rawAges.entries()) {
    const age = int(v);
    if (age === null || age < 0 || age > 17) fields[`childAges[${i}]`] = "0..17";
    else childAges.push(age);
  }
  if (childAges.length > 20) fields.childAges = "At most 20 children";
  if (Object.keys(fields).length || adults === null || infants === null) return null;
  return { adults, childAges, infants };
}

export interface TourSearchInput extends TourPax {
  date: string;
  region: string | null;
  hotelId: string | null;
  language: string | null;
}

export function parseTourSearch(body: any): { value?: TourSearchInput; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const date = text(body?.date);
  // Round-trip the date: 2027-02-30 parses far enough to reach `$1::date` and then fails as a 500.
  if (!isDate(date)) fields.date = "YYYY-MM-DD";
  const hotelId = text(body?.hotelId) || null;
  if (hotelId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(hotelId)) fields.hotelId = "A hotel id";
  const language = text(body?.language).toUpperCase() || null;
  if (language && !/^[A-Z]{2,3}$/.test(language)) fields.language = "ISO language code";
  const pax = parsePax(body, fields);
  if (!pax || Object.keys(fields).length) return { fields };
  return { fields, value: { date, region: text(body?.region) || null, hotelId, language, ...pax } };
}

export interface TourOffer {
  tourId: string; departureId: string; date: string; name: string; region: string; kind: string;
  durationMinutes: number; languages: string[]; startTime: string | null; included: string; excluded: string;
  minPax: number; maxPax: number; ownerAgencyId: string; ownerName: string; specialOffer: boolean;
  capacity: number; seatsLeft: number; pickupPoints: { hotelId: string | null; region: string | null; time: string }[];
  cancellation: TourCancellationInput[];
  currency: string; minorUnits: number; platformMarginPercent: string; buyerMarkupPercent: string;
  price: { net: number; platformMargin: number; buyerMarkup: number; total: number; totalFormatted: string };
  fx: FxRate;
}

/** Search: tours of the buyer's own DMC plus cross-DMC tours allowed by a distribution rule. */
export async function searchTours(db: Db, scope: TourScope, input: TourSearchInput): Promise<TourOffer[]> {
  const seats = input.adults + input.childAges.length + input.infants;
  const { rows } = await db.query(
    `SELECT t.id AS tour_id, t.name, t.region, t.kind, t.duration_minutes, t.languages, t.start_time, t.included, t.excluded,
            t.min_pax, t.max_pax, t.special_offer, t.owner_agency_id, o.name AS owner_name,
            d.id AS departure_id, d.depart_date::text AS date, d.capacity, d.booked,
            p.currency, p.adult_price::text AS adult_price, p.infant_price::text AS infant_price, p.child_bands,
            marketplace_applicable_margin(t.owner_agency_id, $3, NULL) AS margin_percent,
            COALESCE((SELECT json_agg(json_build_object('hotelId', k.hotel_id, 'region', k.region, 'time', to_char(k.pickup_time,'HH24:MI')) ORDER BY k.pickup_time)
                        FROM tour_pickups k WHERE k.tour_id = t.id), '[]'::json) AS pickups,
            COALESCE((SELECT json_agg(json_build_object('daysBefore', c.days_before, 'feePercent', c.fee_percent) ORDER BY c.days_before)
                        FROM tour_cancellation_terms c WHERE c.tour_id = t.id), '[]'::json) AS cancellation
       FROM tours t
       JOIN agencies o ON o.id = t.owner_agency_id
       JOIN tour_departures d ON d.tour_id = t.id AND d.depart_date = $1::date
       JOIN tour_periods p ON p.tour_id = t.id AND $1::date BETWEEN p.from_date AND p.to_date
      WHERE t.active AND t.sale_open AND d.sale_open AND d.booked + $2 <= d.capacity
        AND d.ops_status <> 'cancelled'
        AND $2 BETWEEN t.min_pax AND t.max_pax
        AND extract(isodow from $1::date)::int = ANY(t.operating_days)
        AND (t.owner_agency_id = $3 OR marketplace_applicable_margin(t.owner_agency_id, $3, NULL) IS NOT NULL)
        AND ($4::text IS NULL OR t.region ILIKE '%' || $4 || '%'
             OR EXISTS (SELECT 1 FROM tour_pickups pk WHERE pk.tour_id = t.id AND pk.region ILIKE '%' || $4 || '%'))
        AND ($5::uuid IS NULL OR EXISTS (SELECT 1 FROM tour_pickups h WHERE h.tour_id = t.id AND h.hotel_id = $5::uuid))
        AND ($6::text IS NULL OR $6 = ANY(t.languages))
      ORDER BY t.name`,
    [input.date, seats, scope.buyerDmcId, input.region, input.hotelId, input.language]
  );
  const fx = await loadFreshRates(db);
  const offers: TourOffer[] = [];
  for (const r of rows) {
    const currency = String(r.currency).trim();
    const rate = fx.get(currency);
    if (!rate) continue; // no fresh FX row: the offer cannot be priced, so it is hidden, never guessed
    const minorUnits = CURRENCIES[currency]?.minorUnits ?? 2;
    if (minorUnits !== 2) continue; // tour prices are stored with two decimals; other scales are a product decision
    const net = tourNetMinor(r, input.adults, input.childAges, input.infants, minorUnits);
    const chain = priceMarketplaceChain(net, String(r.margin_percent ?? 0), scope.markupPercent, 2);
    offers.push({
      tourId: String(r.tour_id), departureId: String(r.departure_id), date: String(r.date), name: String(r.name),
      region: String(r.region), kind: String(r.kind), durationMinutes: Number(r.duration_minutes),
      languages: r.languages ?? [], startTime: r.start_time ?? null, included: String(r.included ?? ""), excluded: String(r.excluded ?? ""),
      minPax: Number(r.min_pax), maxPax: Number(r.max_pax), ownerAgencyId: String(r.owner_agency_id), ownerName: String(r.owner_name),
      specialOffer: tourSealVisible(r.special_offer === true, String(r.owner_agency_id), scope.buyerDmcId),
      capacity: Number(r.capacity), seatsLeft: Number(r.capacity) - Number(r.booked),
      pickupPoints: r.pickups ?? [], cancellation: r.cancellation ?? [],
      currency, minorUnits, platformMarginPercent: chain.platformMarginPercent, buyerMarkupPercent: chain.buyerMarkupPercent,
      price: { net: chain.netMinor, platformMargin: chain.platformMarginMinor, buyerMarkup: chain.buyerMarkupMinor,
               total: chain.saleMinor, totalFormatted: formatMinor(chain.saleMinor, minorUnits) },
      fx: rate
    });
  }
  return offers;
}

/** Fee percent for cancelling `daysLeft` before the departure: the first uploaded term at or beyond it wins. */
export function cancellationFeePercent(terms: TourCancellationInput[], daysLeft: number): number {
  const sorted = [...terms].sort((a, b) => a.daysBefore - b.daysBefore);
  const match = sorted.find((t) => daysLeft <= t.daysBefore);
  return match ? Number(match.feePercent) : 0;
}

/** Re-prices one offer from the database. The booking path calls this so a quote cannot be replayed at an old price. */
export async function revalidateTourOffer(db: Db, scope: TourScope, facts: TourQuoteFacts): Promise<TourOffer> {
  const offers = await searchTours(db, scope, {
    date: facts.date, region: null, hotelId: null, language: null,
    adults: facts.adults, childAges: facts.childAges, infants: facts.infants
  });
  const offer = offers.find((o) => o.tourId === facts.tourId && o.departureId === facts.departureId);
  if (!offer) throw httpError(409, "TOUR_NOT_AVAILABLE");
  // The quoted net is the uploader's part; the quoted percentages must still reproduce the total
  // the search now returns. Either change invalidates the quote instead of charging a new price.
  const quoted = priceMarketplaceChain(facts.netMinor, facts.platformMarginPercent, facts.buyerMarkupPercent, 2);
  if (offer.price.net !== facts.netMinor || quoted.saleMinor !== offer.price.total) throw httpError(409, "PRICE_CHANGED");
  return offer;
}

/** Holds capacity with one conditional UPDATE; 0 rows means the departure is full, closed or cancelled. */
export async function holdTourSeats(client: Db, departureId: string, seats: number): Promise<void> {
  const { rowCount } = await client.query(
    `UPDATE tour_departures SET booked = booked + $2
      WHERE id = $1 AND sale_open AND ops_status <> 'cancelled' AND booked + $2 <= capacity`, [departureId, seats]);
  if (!rowCount) {
    const dep = (await client.query("SELECT sale_open, ops_status FROM tour_departures WHERE id = $1", [departureId])).rows[0];
    if (dep?.ops_status === "cancelled") throw httpError(409, "DEPARTURE_CANCELLED");
    throw httpError(409, "TOUR_SOLD_OUT");
  }
}

export async function releaseTourSeats(client: Db, departureId: string, seats: number): Promise<void> {
  await client.query("UPDATE tour_departures SET booked = greatest(booked - $2, 0) WHERE id = $1", [departureId, seats]);
}

export interface TourDeparture { id: string; date: string; capacity: number; booked: number; saleOpen: boolean }

export async function listDepartures(db: Db, tourId: string, from: string | null): Promise<TourDeparture[]> {
  const { rows } = await db.query(
    `SELECT id, depart_date::text AS date, capacity, booked, sale_open FROM tour_departures
      WHERE tour_id = $1 AND ($2::date IS NULL OR depart_date >= $2::date) ORDER BY depart_date`, [tourId, from]);
  return rows.map((r: any) => ({ id: r.id, date: r.date, capacity: Number(r.capacity), booked: Number(r.booked), saleOpen: r.sale_open === true }));
}

/** Opens (or closes) sale for one tour, or one departure when an id is given (S1-306). */
export async function setSaleOpen(ownerAgencyId: string, tourId: string, departureId: string | null, open: boolean, actorId: string, digits: number | null) {
  return withTransaction(async (client) => {
    if (digits !== null && digits !== 2) throw httpError(400, "UNSUPPORTED_CURRENCY_SCALE");
    if (departureId) {
      const r = await client.query(
        `UPDATE tour_departures d SET sale_open = $3 FROM tours t
          WHERE d.id = $1 AND d.tour_id = $2 AND t.owner_agency_id = $4 RETURNING d.id`, [departureId, tourId, open, ownerAgencyId]);
      if (!r.rows[0]) throw httpError(404, "NOT_FOUND");
    } else {
      const r = await client.query("UPDATE tours SET sale_open = $2, updated_at = now() WHERE id = $1 AND owner_agency_id = $3 RETURNING id",
        [tourId, open, ownerAgencyId]);
      if (!r.rows[0]) throw httpError(404, "NOT_FOUND");
    }
    await audit(client, actorId, ownerAgencyId, open ? "tour.sale_opened" : "tour.sale_closed", "tour", tourId,
      { after: { departureId, open } });
  }, ownerAgencyId);
}

/** Creates one departure for a tour. A repeated date is a conflict, not a second row. */
export async function createDeparture(ownerAgencyId: string, tourId: string, date: string, capacity: number, actorId: string) {
  return withTransaction(async (client) => {
    const tour = (await client.query("SELECT id, active FROM tours WHERE id = $1 AND owner_agency_id = $2", [tourId, ownerAgencyId])).rows[0];
    if (!tour) throw httpError(404, "NOT_FOUND");
    if (!tour.active) throw httpError(409, "TOUR_INACTIVE");
    const r = await client.query(
      `INSERT INTO tour_departures(tour_id, depart_date, capacity) VALUES ($1,$2::date,$3)
       ON CONFLICT (tour_id, depart_date) DO UPDATE SET capacity = EXCLUDED.capacity
        WHERE tour_departures.booked <= EXCLUDED.capacity RETURNING id, capacity`,
      [tourId, date, capacity]);
    if (!r.rows[0]) throw httpError(409, "CAPACITY_BELOW_BOOKED");
    await audit(client, actorId, ownerAgencyId, "tour.departure_saved", "tour", tourId, { after: { date, capacity } });
    return { id: r.rows[0].id as string, date, capacity: Number(r.rows[0].capacity) };
  }, ownerAgencyId);
}

export interface TourBookingResult { bookingId: string; bookingNo: string; status: string; total: string; currency: string; fee: string | null }

export interface CancelableTourBooking {
  id: string; booking_no: string; status: string; total: string; currency: string;
  departure_id: string; pax_adult: number; pax_child: number; pax_infant: number;
}

/**
 * S1-307: the buyer cancel and the below-minimum cancel share one write. The percent comes from the
 * caller: the booking's cancellation terms on a buyer cancel, the uploader's below-min condition on
 * an operations cancel. Nothing is written when the booking already left a cancellable state.
 */
export async function cancelTourBookingWithFee(client: Db, b: CancelableTourBooking, opts: {
  actorId: string; agencyId: string; feePercent: number; note: string;
}) {
  const current = String(b.status);
  if (!["pending", "approved", "awaiting_credit_approval"].includes(current))
    throw httpError(409, "BOOKING_NOT_CANCELLABLE", { status: current });
  const currency = String(b.currency).trim();
  const digits = CURRENCIES[currency]?.minorUnits ?? 2;
  const totalMinor = Math.round(Number(b.total) * 10 ** digits);
  const feeMinor = Math.round(totalMinor * opts.feePercent / 100);
  const updated = await client.query(
    "UPDATE bookings SET status = 'cancelled', updated_at = now() WHERE id = $1 AND status = $2 RETURNING id", [b.id, current]);
  if (!updated.rows[0]) throw httpError(409, "BOOKING_NOT_CANCELLABLE");
  await releaseTourSeats(client, b.departure_id, Number(b.pax_adult) + Number(b.pax_child) + Number(b.pax_infant));
  await client.query("INSERT INTO booking_status_history(booking_id,from_status,to_status,actor_id,note) VALUES ($1,$2,'cancelled',$3,$4)",
    [b.id, current, opts.actorId, opts.note]);
  await audit(client, opts.actorId, opts.agencyId, "booking.cancelled", "booking", b.id,
    { targetAgencyId: opts.agencyId, after: { feePercent: opts.feePercent, fee: formatMinor(feeMinor, digits), currency } });
  return { id: b.id, bookingNo: b.booking_no, status: "cancelled", fee: formatMinor(feeMinor, digits),
           feePercent: opts.feePercent, currency, total: String(b.total) };
}

/** Cancels a tour booking: fee per the uploader's terms, capacity released, ledger reversed by the trigger. */
export async function cancelTourBooking(agencyId: string, bookingId: string, actorId: string) {
  return withTransaction(async (client) => {
    const b = (await client.query(
      `SELECT b.id, b.booking_no, b.status, b.total::text AS total, b.currency, tb.departure_id, tb.tour_date::text AS tour_date,
              tb.pax_adult, tb.pax_child, tb.pax_infant, tb.cancellation_terms
         FROM bookings b JOIN tour_bookings tb ON tb.booking_id = b.id
        WHERE b.id = $1 AND b.agency_id = $2 AND b.kind = 'tour'`, [bookingId, agencyId])).rows[0];
    if (!b) throw httpError(404, "BOOKING_NOT_FOUND");
    if (!["pending", "approved", "awaiting_credit_approval"].includes(b.status)) throw httpError(409, "BOOKING_NOT_CANCELLABLE", { status: b.status });
    const daysLeft = Math.ceil((Date.parse(b.tour_date + "T00:00:00Z") - Date.now()) / 86400000);
    const pct = cancellationFeePercent(b.cancellation_terms ?? [], daysLeft);
    return cancelTourBookingWithFee(client, b as CancelableTourBooking,
      { actorId, agencyId, feePercent: pct, note: `Tour cancelled, fee ${pct}%` });
  }, agencyId);
}


export interface BookTourInput extends TourQuoteFacts {
  firstName: string; lastName: string; email: string | null; phone: string | null; nationality: string | null;
  operationNote: string | null; parentBookingId: string | null;
}

/** Writes the tour booking, its facts, its price snapshot and the capacity hold in one transaction. */
export async function bookTour(scope: TourScope, input: BookTourInput, idempotencyKey: string, actorId: string) {
  const requestHash = createHash("sha256").update(JSON.stringify({ k: idempotencyKey, input })).digest("hex");
  return withTransaction(async (client) => {
    const claim = await client.query(
      "INSERT INTO idempotency_keys(agency_id, key, response, request_hash) VALUES ($1,$2,'{}'::jsonb,$3) ON CONFLICT DO NOTHING",
      [scope.agencyId, idempotencyKey, requestHash]);
    if (!claim.rowCount) {
      const row = (await client.query("SELECT response, request_hash FROM idempotency_keys WHERE agency_id=$1 AND key=$2", [scope.agencyId, idempotencyKey])).rows[0];
      if (row?.request_hash !== requestHash) throw httpError(422, "IDEMPOTENCY_KEY_REUSED");
      return row.response as TourBookingResult;
    }

    const offer = await revalidateTourOffer(client, scope, input);
    if (input.pickupHotelId && !offer.pickupPoints.some((k) => k.hotelId === input.pickupHotelId)) throw httpError(400, "INVALID_PICKUP");
    if (input.pickupRegion && !offer.pickupPoints.some((k) => k.region === input.pickupRegion)) throw httpError(400, "INVALID_PICKUP");
    if (input.language && offer.languages.length && !offer.languages.includes(input.language)) throw httpError(400, "INVALID_LANGUAGE");
    const seats = input.adults + input.childAges.length + input.infants;
    await holdTourSeats(client, offer.departureId, seats);

    const bookingId = randomUUID();
    const seq = (await client.query("SELECT nextval('booking_no_seq') AS n")).rows[0].n;
    const bookingNo = `B4B-${String(seq).padStart(8, "0")}`;
    const sell = formatMinor(offer.price.total, offer.minorUnits);
    const digits = offer.minorUnits;
    const awaiting = await creditExceeded(client, scope.agencyId, sell, offer.fx.eurPerUnit);
    const status = awaiting ? "awaiting_credit_approval" : "pending";
    const tour = (await client.query("SELECT t.name, a.name AS owner_name FROM tours t JOIN agencies a ON a.id = t.owner_agency_id WHERE t.id = $1",
      [offer.tourId])).rows[0];

    await client.query(
      `INSERT INTO bookings(id, booking_no, agency_id, hotel_id, rate_plan_id, check_in, check_out, kind, room_count, total, quoted_total, currency,
                            status, submitted_at, guest_first_name, guest_last_name, guest_email, guest_phone, guest_nationality,
                            adults, children, child_ages, operation_note)
       VALUES ($1,$2,$3,NULL,NULL,NULL,NULL,'tour',1,$4,$4,$5,$6,now(),$7,$8,$9,$10,$11,$12,$13,$14::int[],$15)`,
      [bookingId, bookingNo, scope.agencyId, sell, offer.currency, status, input.firstName, input.lastName, input.email, input.phone,
       input.nationality, input.adults, input.childAges.length, input.childAges, input.operationNote]);

    await client.query(
      `INSERT INTO tour_bookings(booking_id, tour_id, departure_id, tour_date, pax_adult, pax_child, pax_infant, child_ages, language,
                                 pickup_hotel_id, pickup_region, pickup_time, parent_booking_id, currency, minor_units,
                                 net_minor, platform_margin_minor, buyer_markup_minor, platform_fee_minor,
                                 platform_margin_percent, buyer_markup_percent, cancellation_terms)
       VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8::int[],$9,$10,$11,(SELECT to_char(k.pickup_time,'HH24:MI') FROM tour_pickups k
                 WHERE k.tour_id = $2 AND (($10::uuid IS NOT NULL AND k.hotel_id = $10::uuid) OR ($11::text IS NOT NULL AND k.region = $11::text))
                 ORDER BY k.pickup_time LIMIT 1),
               $12,$13,$14,$15,$16,$17,0,$18,$19,$20::jsonb)`,
      [bookingId, offer.tourId, offer.departureId, offer.date, input.adults, input.childAges.length, input.infants, input.childAges,
       input.language, input.pickupHotelId, input.pickupRegion, input.parentBookingId, offer.currency, digits,
       offer.price.net, offer.price.platformMargin, offer.price.buyerMarkup, offer.platformMarginPercent, scope.markupPercent,
       JSON.stringify(offer.cancellation)]);

    await client.query(
      `INSERT INTO booking_price_snapshots(booking_id, contract_id, contract_code, contract_name, seller_legal_name, rate_plan_id, nationalities,
              eligibility, contract_currency, contract_minor_units, total, eur_per_unit, fx_rate_history_id, fx_source, fx_valid_at,
              payment_currency, payment_minor_units, payment_eur_per_unit, payment_fx_rate_history_id, payment_amount, tour_booking_id)
       VALUES ($1,NULL,'TOUR',$2,$3,NULL,'{}'::char(2)[],'{}'::jsonb,$4,$5,$6,$7,$8,$9,$10,$4,$5,$7,$8,$6,$1)`,
      [bookingId, tour?.name ?? "Tour", tour?.owner_name ?? "Tour operator", offer.currency, digits, sell,
       offer.fx.eurPerUnit, offer.fx.historyId, offer.fx.source, offer.fx.validAt || null]);

    await client.query("INSERT INTO booking_status_history(booking_id,from_status,to_status,actor_id,note) VALUES ($1,NULL,$2,$3,'Tour booked by sub-agency')",
      [bookingId, status, actorId]);
    await audit(client, actorId, scope.agencyId, awaiting ? "booking.awaiting_credit_approval" : "booking.created", "booking", bookingId, {
      targetAgencyId: scope.agencyId,
      after: { tourId: offer.tourId, departureId: offer.departureId, date: offer.date, total: sell, currency: offer.currency,
               net: formatMinor(offer.price.net, digits), platformMargin: formatMinor(offer.price.platformMargin, digits),
               buyerMarkup: formatMinor(offer.price.buyerMarkup, digits) } });

    const response: TourBookingResult = { bookingId, bookingNo, status, total: sell, currency: offer.currency, fee: null };
    await client.query("UPDATE idempotency_keys SET response=$3::jsonb WHERE agency_id=$1 AND key=$2", [scope.agencyId, idempotencyKey, JSON.stringify(response)]);
    return response;
  }, scope.agencyId);
}
