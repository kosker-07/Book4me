// OUT1a — outbound API v1 (S4.3, S4-006, S4-007): API keys, per-key rate limit, per-customer product
// visibility, hidden DMC/supplier identity and customer markup. Contract: docs/api/bed4book-api-v1.openapi.yaml.
// Read-only surface: search only signs quotes; it never reserves inventory and never creates a booking.
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { currentContext } from "./context";
import { pool } from "./db";
import { EUR_RATE, comparisonRates, loadCachedFreshRates, type FxRate } from "./fx";
import { sessionSecret } from "./http";
import { priceForOccupancy, type OccupancyPrices } from "./occupancy-pricing";
import { chooseWinners, convertMinor, formatMinor, priceCandidate, type Candidate, type PricedOffer } from "./pricing";
import { QUOTE_TTL_SECONDS, signQuote, verifyQuote } from "./quotes";
import { checkCustomerMappings, type CustomerMapping } from "./outbound/mapping-check";
import { FieldErrors, nightsBetween, validateNationalities, validateStay } from "./validation";

const WINDOW_MS = 60_000;
const DEFAULT_MAX_STAY_NIGHTS = 21;
const RATE_BUCKETS = new Map<string, number[]>();

interface ApiKeyRecord {
  key_id: string; customer_id: string; secret_hash: string; sandbox: boolean;
  rate_limit_per_minute: number; agency_id: string;
}

interface NightRow { date: string; price: string; occ: OccupancyPrices | null; min: number | null; rel: number | null }

interface OutboundRow {
  rate_plan_id: string; contract_id: string; board_name: string; currency: string; minor_units: number;
  cancellation_policy: unknown; payment_terms: unknown; sales_conditions: unknown;
  hotel_id: string; hotel_name: string; hotel_group_key: string | null;
  location: string | null; category: string | null;
  room_id: string; room_name: string; room_key: string | null; max_adults: number; max_children: number;
  max_stay_nights: number | null; markup_percent: string; nights: NightRow[];
}

/** Published, active, bookable products of the products this customer opened. Nothing from another market. */
const OUTBOUND_CANDIDATES_SQL = `SELECT rp.id AS rate_plan_id, rp.board_name, rp.currency, cur.minor_units,
            rp.cancellation_policy, rp.payment_terms, rp.sales_conditions,
            hc.id AS contract_id, hc.max_stay_nights AS contract_max_stay_nights,
            r.id AS room_id, r.name AS room_name, b4b_norm(r.name) AS room_key, r.max_adults, r.max_children,
            h.id AS hotel_id, h.name AS hotel_name, h.group_key AS hotel_group_key, h.location, h.category,
            p.markup_percent::text AS markup_percent,
            json_agg(json_build_object('date', d.stay_date::text, 'price', d.price::text,
                                       'occ', d.occupancy_prices, 'min', d.min_stay, 'rel', d.release_days)
                     ORDER BY d.stay_date) AS nights
       FROM api_customers c
       JOIN api_customer_products p ON p.customer_id = c.id
       JOIN hotels h ON h.id = p.hotel_id AND h.status = 'active'
       JOIN agencies oa ON oa.id = h.owner_agency_id AND oa.active
       JOIN rooms r ON r.hotel_id = h.id AND r.active
       JOIN rate_plans rp ON rp.room_id = r.id AND rp.active
       JOIN currencies cur ON cur.code = rp.currency AND cur.active
       JOIN contract_rate_plans crp ON crp.rate_plan_id = rp.id
       JOIN hotel_contracts hc ON hc.id = crp.contract_id AND hc.status = 'active'
            AND (hc.valid_from IS NULL OR hc.valid_from <= $2::date) AND (hc.valid_to IS NULL OR hc.valid_to >= $3::date - 1)
       JOIN inventory_daily d ON d.rate_plan_id = rp.id
            AND d.stay_date >= $2::date AND d.stay_date < $3::date AND d.allotment - d.reserved >= $4
      WHERE c.id = $1 AND c.active
      GROUP BY rp.id, cur.minor_units, hc.id, r.id, h.id, p.markup_percent
     HAVING count(*) = $5`;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Constant-time comparison of the presented secret hash with the stored lowercase hex SHA-256. */
function secretMatches(plain: string, stored: string): boolean {
  const presented = Buffer.from(sha256(plain), "utf8");
  const expected = Buffer.from(String(stored || "").trim().toLowerCase(), "utf8");
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

/** Fixed one-minute window per key. Returns Retry-After seconds when the limit is already reached. */
function consumeRate(keyId: string, limitPerMinute: number, now = Date.now()): number | null {
  const cutoff = now - WINDOW_MS;
  const recent = (RATE_BUCKETS.get(keyId) ?? []).filter(t => t > cutoff);
  const limit = Math.max(1, limitPerMinute);
  if (recent.length >= limit) {
    RATE_BUCKETS.set(keyId, recent);
    return Math.max(1, Math.ceil((recent[0]! + WINDOW_MS - now) / 1000));
  }
  recent.push(now);
  RATE_BUCKETS.set(keyId, recent);
  return null;
}

function fail(res: Response, status: number, code: string, message: string, retryable = false, details?: unknown): void {
  res.status(status).json({
    code, message, retryable,
    requestId: currentContext()?.requestId ?? randomUUID(),
    ...(details === undefined ? {} : { details })
  });
}

const apiKeyOf = (res: Response): ApiKeyRecord => (res.locals as { apiKey: ApiKeyRecord }).apiKey;

/** Arrival-night minimum stay and release restriction; null when the stay is allowed. */
function stayRestriction(arrival: NightRow | undefined, checkIn: string, checkOut: string, maxStayNights: number | null): string | null {
  const stay = nightsBetween(checkIn, checkOut).length;
  if (arrival?.min && stay < arrival.min) return "MIN_STAY";
  if (stay > (maxStayNights ?? DEFAULT_MAX_STAY_NIGHTS)) return "MAX_STAY";
  if (arrival && arrival.rel !== null && arrival.rel !== undefined && nightsBetween(new Date().toISOString().slice(0, 10), checkIn).length < arrival.rel)
    return "RELEASE_PASSED";
  return null;
}

/** Per-room nets for a night priced by occupancy; undefined for a classic single price, null when not priced. */
function roomNets(occ: OccupancyPrices | null, rooms: { adults: number; children: number; childAges: number[] }[] | null): number[] | null | undefined {
  if (!occ) return undefined;
  if (!rooms || !rooms.length) return null;
  const out: number[] = [];
  for (const r of rooms) {
    const price = priceForOccupancy(occ, r.adults, Array.isArray(r.childAges) ? r.childAges : []);
    if (price === null) return null;
    out.push(price);
  }
  return out;
}

export const outboundApiRouter = Router();

/** Authenticates an outbound API request and stores the resolved key record in res.locals.apiKey. */
export const outboundApiAuth = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const match = /^ApiKey\s+([^:\s]+):(\S+)$/.exec(req.header("authorization") || "");
    if (!match) return fail(res, 401, "INVALID_API_KEY", "A valid API key is required.");
    const keyId = match[1]!, secret = match[2]!;
    const { rows } = await pool.query<ApiKeyRecord>(
      `SELECT k.key_id, k.customer_id, k.secret_hash, k.sandbox, k.rate_limit_per_minute, c.agency_id
         FROM api_keys k JOIN api_customers c ON c.id = k.customer_id
        WHERE k.key_id = $1 AND k.active AND c.active`, [keyId]);
    const record = rows[0];
    if (!record || !secretMatches(secret, record.secret_hash))
      return fail(res, 401, "INVALID_API_KEY", "A valid API key is required.");

    res.setHeader("X-Api-Key-Id", record.key_id);
    const retryAfter = consumeRate(record.key_id, record.rate_limit_per_minute);
    if (retryAfter !== null) {
      res.setHeader("Retry-After", String(retryAfter));
      return fail(res, 429, "RATE_LIMITED", "Rate limit exceeded for this key.", true);
    }
    (res.locals as { apiKey: ApiKeyRecord }).apiKey = record;
    next();
  } catch (err) { next(err); }
};

outboundApiRouter.use("/api/v1", outboundApiAuth);

outboundApiRouter.post("/api/v1/search", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const key = apiKeyOf(res);
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const errors: FieldErrors = {};
    const stay = validateStay(body, errors);
    const { nationalities } = validateNationalities(body.nationalities, 0, errors);
    const page = body.page ?? 1, limit = body.limit ?? 50;
    const paginationErrors: FieldErrors = {};
    if (!Number.isInteger(page) || page < 1) paginationErrors.page = "INTEGER_MIN_1";
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) paginationErrors.limit = "INTEGER_1_TO_100";
    const requestedPayment = body.paymentCurrency;
    if (requestedPayment !== undefined && (typeof requestedPayment !== "string" || !/^[A-Z]{3}$/.test(requestedPayment)))
      errors.paymentCurrency = "ISO_4217_CODE_REQUIRED";
    if (Object.keys(paginationErrors).length)
      return fail(res, 400, "INVALID_PAGINATION", "The pagination request is invalid.", false, { fields: paginationErrors });
    if (!stay || !nationalities || Object.keys(errors).length)
      return fail(res, 400, "VALIDATION_FAILED", "The search request is invalid.", false, { fields: errors });

    const stayDates = nightsBetween(stay.checkIn, stay.checkOut);
    const { rows } = await pool.query<OutboundRow>(OUTBOUND_CANDIDATES_SQL,
      [key.customer_id, stay.checkIn, stay.checkOut, stay.rooms, stayDates.length]);

    let pay: { code: string; minorUnits: number } | null = null;
    if (typeof requestedPayment === "string") {
      const currency = await pool.query("SELECT code, minor_units FROM currencies WHERE code = $1 AND active", [requestedPayment]);
      if (!currency.rows[0])
        return fail(res, 400, "VALIDATION_FAILED", "The payment currency is not available.", false,
          { fields: { paymentCurrency: "UNSUPPORTED_CURRENCY" } });
      pay = { code: currency.rows[0].code, minorUnits: Number(currency.rows[0].minor_units) };
    }

    const fx = await loadCachedFreshRates(pool);
    const comparisons = comparisonRates(fx as Map<string, FxRate>);
    const occupancy = { adults: stay.adults, children: stay.children, childAges: stay.childAges };
    const byRatePlan = new Map<string, OutboundRow>();
    const priced: PricedOffer[] = [];
    for (const row of rows) {
      byRatePlan.set(row.rate_plan_id, row);
      if (row.nights.length !== stayDates.length) continue;
      if (stayRestriction(row.nights[0], stay.checkIn, stay.checkOut, row.max_stay_nights)) continue;
      if (!stay.roomOccupancies.every(r => r.adults <= row.max_adults && r.children <= row.max_children)) continue;
      const perRoom = row.nights.map(n => roomNets(n.occ, stay.roomOccupancies));
      if (perRoom.some(v => v === null)) continue;
      const digits = row.minor_units;
      const candidate: Candidate = {
        ratePlanId: row.rate_plan_id, hotelId: row.hotel_id, roomId: row.room_id, board: row.board_name,
        cancellationPolicy: row.cancellation_policy, paymentTerms: row.payment_terms,
        salesConditions: row.sales_conditions,
        ...(row.hotel_group_key ? { hotelGroupKey: row.hotel_group_key } : {}),
        ...(row.room_key ? { roomKey: row.room_key } : {}),
        currency: row.currency.trim().toUpperCase(), minorUnits: digits,
        markup: { type: "percent", value: row.markup_percent },
        nights: row.nights.map((n, i) => ({
          date: n.date, netPrice: n.price,
          ...(perRoom[i] ? { roomNetPrices: perRoom[i]!.map(v => formatMinor(Math.round(v * 10 ** digits), digits)) } : {})
        }))
      };
      priced.push(priceCandidate(candidate, occupancy, stay.checkIn, stay.checkOut, stay.rooms, comparisons, nationalities));
    }

    const winners = chooseWinners(priced);
    const start = (page - 1) * limit;
    const signedAt = Date.now();
    const expiresAt = new Date((Math.floor(signedAt / 1000) + QUOTE_TTL_SECONDS) * 1000).toISOString();
    const offers: unknown[] = [];
    for (const winner of winners.slice(start, start + limit)) {
      const row = byRatePlan.get(winner.ratePlanId)!;
      const digits = winner.minorUnits ?? 2;
      const payment = pay ?? { code: winner.currency, minorUnits: digits };
      let paymentMinor = winner.totalMinor;
      let fxInfo: Record<string, unknown> | null = null;
      if (payment.code !== winner.currency) {
        const from = winner.currency === "EUR" ? EUR_RATE : fx.get(winner.currency);
        const to = payment.code === "EUR" ? EUR_RATE : fx.get(payment.code);
        if (!from || !to) continue;
        paymentMinor = convertMinor(winner.totalMinor, digits, from.eurPerUnit, payment.minorUnits, to.eurPerUnit);
        fxInfo = { from: winner.currency, to: payment.code, fromEurPerUnit: from.eurPerUnit, toEurPerUnit: to.eurPerUnit,
          validAt: [from.validAt, to.validAt].filter(Boolean) };
      }
      const contractFx = winner.currency === "EUR" ? null : fx.get(winner.currency);
      const paymentFx = payment.code === "EUR" ? null : fx.get(payment.code);
      const quoteId = signQuote({
        agencyId: key.agency_id, ratePlanId: winner.ratePlanId, contractId: row.contract_id,
        checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: stay.rooms,
        adults: stay.adults, children: stay.children, childAges: stay.childAges,
        roomOccupancies: stay.roomOccupancies, nationalities, ruleIds: nationalities.map(() => null),
        totalMinor: winner.totalMinor, currency: winner.currency, minorUnits: digits,
        fxRateId: contractFx?.historyId ?? null,
        paymentCurrency: payment.code, paymentMinorUnits: payment.minorUnits, paymentAmountMinor: paymentMinor,
        paymentFxRateId: paymentFx?.historyId ?? null, customerId: key.customer_id
      }, sessionSecret(), signedAt);
      offers.push({
        quoteId, expiresAt,
        hotel: { id: row.hotel_id, name: row.hotel_name, location: row.location ?? "", category: row.category },
        room: { name: row.room_name },
        board: row.board_name,
        checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: stay.rooms,
        nights: winner.nights.map((n, i) => ({ date: n.date, price: formatMinor(winner.nightSellMinor[i]!, digits) })),
        total: formatMinor(winner.totalMinor, digits), currency: winner.currency,
        payment: { currency: payment.code, total: formatMinor(paymentMinor, payment.minorUnits) },
        ...(fxInfo ? { fx: fxInfo } : {})
      });
    }

    res.json({
      offers,
      pagination: { page, limit, total: winners.length, hasMore: start + offers.length < winners.length }
    });
  } catch (err) { next(err); }
});

outboundApiRouter.get("/api/v1/quotes/:quoteId", (req: Request, res: Response) => {
  const key = apiKeyOf(res);
  const token = String(req.params.quoteId || "");
  const check = verifyQuote(token, sessionSecret());
  if (!check.ok) {
    if (check.error === "QUOTE_EXPIRED") return fail(res, 410, "QUOTE_EXPIRED", "The quote has expired.");
    return fail(res, 404, "QUOTE_NOT_FOUND", "The quote was not found.");
  }
  if (check.quote.customerId !== key.customer_id)
    return fail(res, 404, "QUOTE_NOT_FOUND", "The quote was not found.");
  const quote = check.quote;
  res.json({
    quoteId: token,
    status: "valid",
    expiresAt: new Date(quote.exp * 1000).toISOString(),
    price: {
      total: formatMinor(quote.totalMinor, quote.minorUnits),
      currency: quote.currency,
      payment: { currency: quote.paymentCurrency, total: formatMinor(quote.paymentAmountMinor, quote.paymentMinorUnits) }
    }
  });
});

// MAP3 (S4-016) — read-only check of the customer's own hotel-code mapping. Stateless: no schema,
// no supplier call, and the product list is the only catalogue, so nothing else can leak.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

outboundApiRouter.post("/api/v1/mapping-check", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const key = apiKeyOf(res);
    const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    const raw = (body as { mappings?: unknown }).mappings;
    const errors: FieldErrors = {};
    const mappings: CustomerMapping[] = [];
    if (!Array.isArray(raw)) errors.mappings = "ARRAY_REQUIRED";
    else raw.forEach((entry, index) => {
      const item = entry && typeof entry === "object" ? entry as { hotelId?: unknown; customerHotelCode?: unknown } : {};
      const hotelId = typeof item.hotelId === "string" ? item.hotelId.trim() : "";
      const customerHotelCode = typeof item.customerHotelCode === "string" ? item.customerHotelCode.trim() : "";
      if (!UUID_PATTERN.test(hotelId)) errors[`mappings[${index}].hotelId`] = "UUID_REQUIRED";
      if (!customerHotelCode) errors[`mappings[${index}].customerHotelCode`] = "REQUIRED";
      if (UUID_PATTERN.test(hotelId) && customerHotelCode) mappings.push({ hotelId: hotelId.toLowerCase(), customerHotelCode });
    });
    if (Object.keys(errors).length)
      return fail(res, 400, "VALIDATION_FAILED", "The mapping-check request is invalid.", false, { fields: errors });

    const { rows } = await pool.query<{ id: string; name: string }>(
      `SELECT h.id, h.name
         FROM api_customer_products p
         JOIN hotels h ON h.id = p.hotel_id
        WHERE p.customer_id = $1 AND h.status = 'active'`,
      [key.customer_id]
    );
    res.json(checkCustomerMappings(rows, mappings));
  } catch (err) { next(err); }
});
