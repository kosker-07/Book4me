// Transfer sale routes (TRF-SALE-1): search, signed quote, booking, flight info, missing-flight list.
// Server-only. The sale writes one bookings row (kind='transfer') plus its 1:1 transfer_bookings row,
// so credit, ledger, proforma and voucher reuse the existing bookings.id paths unchanged.
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, roles, sessionSecret, uuidParam } from "./http";
import { isCalendarDate, UUID_RE } from "./validation";
import {
  buyerMarkupFor, openTransferQuote, priceTransfer, quotedTransferProduct, signTransferQuote,
  transferAmount, transferNetMinor, transferOffers, transferPaxCount, transferRequestHash, transferScope, TransferPax
} from "./transfer-sale";
import { loadCachedFreshRates } from "./fx";
import { creditExceeded } from "./credit";
import { revalidateFx } from "./fx-freeze";
import { transition } from "./booking-transition";

export const transferSaleRouter = Router();

const MAX_TEXT = 200;

/** Statuses a sold transfer may still be cancelled from; `completed` (performed) is final. */
const TRANSFER_CANCELLABLE = new Set(["draft", "pending", "awaiting_credit_approval", "approved"]);

type Handler = (req: AuthedRequest, res: import("express").Response) => Promise<void>;
const h = (fn: Handler) => async (req: AuthedRequest, res: import("express").Response, next: import("express").NextFunction) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

const text = (value: unknown, max = MAX_TEXT) => typeof value === "string" ? value.trim().slice(0, max) : "";

/** Passenger counts. Accepts either the flat search body or a nested `pax` object. */
function readPax(raw: unknown, body?: Record<string, unknown>): TransferPax | null {
  if (!raw || typeof raw !== "object") raw = body;
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const adults = Number(p.adults ?? 0), children = Number(p.children ?? 0), infants = Number(p.infants ?? 0);
  const ok = [adults, children, infants].every(n => Number.isInteger(n) && n >= 0 && n <= 50);
  if (!ok || adults < 1) return null;
  return { adults, children, infants };
}

function readFlight(raw: unknown): { number: string; at: string } | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object") throw httpError(400, "VALIDATION_FAILED", { fields: { flight: "OBJECT" } });
  const f = raw as Record<string, unknown>;
  const number = text(f.number, 40), at = text(f.at, 40);
  if (!number || !at) throw httpError(400, "FLIGHT_PAIR_REQUIRED");
  const when = Date.parse(at);
  if (!Number.isFinite(when)) throw httpError(400, "VALIDATION_FAILED", { fields: { "flight.at": "DATETIME" } });
  return { number, at: new Date(when).toISOString() };
}

/** Quote the buyer's own DMC products. Prices are net → platform margin → buyer markup. */
transferSaleRouter.post("/api/transfer/search", authenticate, roles("sub_agency", "master_agency"), h(async (req, res) => {
  const agencyId = req.auth!.agencyId!;
  const from = text(req.body?.from), to = text(req.body?.to), date = text(req.body?.date, 10);
  const pax = readPax(req.body?.pax, req.body);
  const fields: Record<string, string> = {};
  if (!from) fields.from = "REQUIRED";
  if (!to) fields.to = "REQUIRED";
  if (!isCalendarDate(date)) fields.date = "DATE";
  if (!pax) fields.pax = "INVALID";
  if (Object.keys(fields).length) return void res.status(400).json({ error: "VALIDATION_FAILED", fields });

  const scope = await transferScope(pool, agencyId);
  const products = await transferOffers(pool, scope, from, to, date, transferPaxCount(pax!));
  const buyerMarkup = buyerMarkupFor(scope);
  const fxRates = await loadCachedFreshRates(pool);
  const offers = products.flatMap(p => {
    const currency = String(p.currency).trim();
    const fxRate = fxRates.get(currency);
    // No fresh rate => the contract currency cannot be converted at sale, so do not offer it.
    if (!fxRate) return [];
    const digits = Number(p.minor_units);
    const netMinor = transferNetMinor(Number(p.price_minor), p.price_basis, pax!);
    const priced = priceTransfer(netMinor, p.platform_margin_percent, buyerMarkup, digits);
    const quoteId = signTransferQuote({
      kind: "transfer", agencyId, sellerAgencyId: scope.sellerAgencyId,
      contractId: p.contract_id, productId: p.product_id, date: date, ...pax!,
      netMinor: priced.netMinor, totalMinor: priced.totalMinor,
      currency, minorUnits: digits,
      platformMarginPercent: String(p.platform_margin_percent), buyerMarkupPercent: buyerMarkup,
      cancellationType: p.cancellation_type, cancellationPolicy: p.cancellation_policy,
      fxRateId: fxRate.historyId
    }, sessionSecret());
    return [{
      quoteId, productId: p.product_id,
      from: p.from_point, to: p.to_point, vehicleType: p.vehicle_type, serviceClass: p.service_class,
      capacity: Number(p.capacity), currency,
      net: transferAmount(priced.netMinor, digits),
      platformMargin: transferAmount(priced.platformMarginMinor, digits),
      buyerMarkup: transferAmount(priced.buyerMarkupMinor, digits),
      total: transferAmount(priced.totalMinor, digits),
      cancellationType: p.cancellation_type, cancellationPolicy: p.cancellation_policy
    }];
  });
  res.json({ offers });
}));

/** Sell one quoted transfer. Idempotent on Idempotency-Key. */
transferSaleRouter.post("/api/transfer/bookings", authenticate, roles("sub_agency", "master_agency"), h(async (req, res) => {
  const agencyId = req.auth!.agencyId!;
  const scope = await transferScope(pool, agencyId);
  const idempotencyKey = String(req.header("Idempotency-Key") || "");
  if (!idempotencyKey || idempotencyKey.length > 128) return void res.status(400).json({ error: "IDEMPOTENCY_KEY_REQUIRED" });

  const quoteId = text(req.body?.quoteId, 4096);
  if (!quoteId) return void res.status(400).json({ error: "VALIDATION_FAILED", fields: { quoteId: "REQUIRED" } });
  const pax = readPax(req.body?.pax, req.body);
  if (!pax) return void res.status(400).json({ error: "VALIDATION_FAILED", fields: { pax: "INVALID" } });
  const flight = readFlight(req.body?.flight);
  const direction = text(req.body?.direction, 20) || "arrival";
  if (!["arrival", "departure", "transfer"].includes(direction))
    return void res.status(400).json({ error: "VALIDATION_FAILED", fields: { direction: "ENUM" } });
  const parentRaw = req.body?.bookingId ?? req.body?.parentBookingId;
  if (parentRaw !== undefined && parentRaw !== null && typeof parentRaw !== "string")
    return void res.status(400).json({ error: "VALIDATION_FAILED", fields: { bookingId: "STRING" } });
  const parentBookingId = parentRaw === undefined || parentRaw === null ? null : text(parentRaw, 64);
  const guest = (req.body?.guest ?? {}) as Record<string, unknown>;
  if (parentBookingId && !UUID_RE.test(parentBookingId)) return void res.status(404).json({ error: "BOOKING_NOT_FOUND" });

  const q = openTransferQuote(quoteId, sessionSecret());
  if (q.agencyId !== agencyId) return void res.status(404).json({ error: "PRODUCT_NOT_PUBLISHED" });
  // The quote fixes the price, not the passenger mix: a per-vehicle transfer costs the same for any
  // capacity-fitting party. A per-person quote re-prices below, so a different party size is a price change.

  if (scope.sellerAgencyId !== q.sellerAgencyId) return void res.status(409).json({ error: "CONTRACT_CHANGED" });

  // Idempotency covers every input that changes the stored booking, not only the quote.
  const requestHash = transferRequestHash({
    quoteId, pax, flight, parentBookingId, direction,
    guest: {
      firstName: text(guest.firstName, 100), lastName: text(guest.lastName, 100),
      email: text(guest.email, 254), phone: text(guest.phone, 40)
    }
  });
  // Serialisable keeps the credit read and the booking insert atomic: two concurrent sales of distinct
  // keys cannot both pass a limit that only one of them fits under. A conflict (40001) is retried.
  let result: { status: number; body: Record<string, unknown> } | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      result = await withTransaction(async client => {
        const claim = await client.query(
          "INSERT INTO idempotency_keys(agency_id, key, response, request_hash) VALUES ($1,$2,'{}'::jsonb,$3) ON CONFLICT DO NOTHING",
          [agencyId, idempotencyKey, requestHash]);
        if (claim.rowCount === 0) {
          const row = (await client.query("SELECT response, request_hash FROM idempotency_keys WHERE agency_id=$1 AND key=$2", [agencyId, idempotencyKey])).rows[0];
          if (row.request_hash !== requestHash) throw httpError(422, "IDEMPOTENCY_KEY_REUSED");
          return { status: 201, body: row.response };
        }
    
        if (parentBookingId) {
          const parent = await client.query("SELECT 1 FROM bookings WHERE id = $1 AND agency_id = $2 AND kind = 'hotel'", [parentBookingId, agencyId]);
          if (parent.rowCount !== 1) throw httpError(404, "BOOKING_NOT_FOUND");
        }
    
        const product = await quotedTransferProduct(client, scope, q.productId, q.date, transferPaxCount(pax));
        if (!product) throw httpError(409, "PRODUCT_NOT_AVAILABLE");
        if (product.contract_id !== q.contractId) throw httpError(409, "CONTRACT_CHANGED");
        if (String(product.currency).trim() !== q.currency) throw httpError(409, "PRICE_CHANGED");
        const digits = Number(product.minor_units);
        const netMinor = transferNetMinor(Number(product.price_minor), product.price_basis, pax);
        const priced = priceTransfer(netMinor, product.platform_margin_percent, buyerMarkupFor(scope), digits);
        // Same rule as the hotel sale: the quoted FX history id must still be the fresh rate.
        const fx = await revalidateFx(client, q.currency, q.fxRateId, q.currency, q.fxRateId);
        if (fx.paymentMinorUnits !== digits || priced.totalMinor !== q.totalMinor || digits !== q.minorUnits)
          throw httpError(409, "PRICE_CHANGED");
    
        const total = transferAmount(priced.totalMinor, digits);
        // Credit is measured in EUR, so convert with the same frozen rate written to the snapshot.
        const awaitingApproval = await creditExceeded(client, agencyId, total, fx.payment.eurPerUnit);
        const status = awaitingApproval ? "awaiting_credit_approval" : "pending";
        const bookingId = randomUUID();
        const seq = (await client.query("SELECT nextval('booking_no_seq') AS n")).rows[0].n;
        const bookingNo = `B4B-${String(seq).padStart(8, "0")}`;
    
        await client.query(
          `INSERT INTO bookings(id, booking_no, agency_id, kind, hotel_id, rate_plan_id, check_in, check_out, room_count, total, quoted_total,
                                currency, status, submitted_at, guest_first_name, guest_last_name, guest_email, guest_phone, adults, children, child_ages)
           VALUES ($1,$2,$3,'transfer',NULL,NULL,NULL,NULL,1,$4,$4,$5,$6,CASE WHEN $6='pending' THEN now() END,$7,$8,$9,$10,$11,$12,'{}'::integer[])`,
          [bookingId, bookingNo, agencyId, total, q.currency, status,
           text(guest.firstName, 100), text(guest.lastName, 100), text(guest.email, 254) || null, text(guest.phone, 40) || null,
           pax.adults, pax.children]);
    
        await client.query(
          `INSERT INTO transfer_bookings(booking_id, transfer_product_id, transfer_contract_id, direction, transfer_date,
                                         from_point, to_point, vehicle_type, service_class, pax_adult, pax_child, pax_infant,
                                         cancellation_type, cancellation_policy, flight_number, flight_at, flight_required,
                                         flight_updated_at, flight_updated_by, parent_booking_id)
           VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,true,
                   CASE WHEN $15::text IS NULL THEN NULL ELSE now() END, CASE WHEN $15::text IS NULL THEN NULL ELSE $17::uuid END, $18)`,
          [bookingId, product.product_id, product.contract_id, direction, q.date,
           product.from_point, product.to_point, product.vehicle_type, product.service_class,
           pax.adults, pax.children, pax.infants,
           product.cancellation_type, JSON.stringify(product.cancellation_policy ?? {}),
           flight?.number ?? null, flight?.at ?? null, req.auth!.sub, parentBookingId]);
    
        const sellerName = (await client.query("SELECT name FROM agencies WHERE id = $1", [scope.sellerAgencyId])).rows[0]?.name ?? "";
        await client.query(
          `INSERT INTO booking_price_snapshots(booking_id, contract_id, contract_code, contract_name, seller_legal_name, rate_plan_id,
              nationalities, eligibility, contract_currency, contract_minor_units, total, eur_per_unit, fx_rate_history_id, fx_source, fx_valid_at,
              payment_currency, payment_minor_units, payment_eur_per_unit, payment_fx_rate_history_id, payment_amount,
              transfer_product_id, transfer_contract_id, markup)
           VALUES ($1,NULL,$2,$3,$4,NULL,'{}'::char(2)[],'{}'::jsonb,$5,$6,$7,$8,$9,$10,$11::timestamptz,
                   $5,$6,$12,$13,$7,$14,$15,$16::jsonb)`,
          [bookingId, product.contract_code, product.contract_name, sellerName,
           q.currency, digits, total,
           fx.contract.eurPerUnit, fx.contract.historyId, fx.contract.source, fx.contract.validAt || null,
           fx.payment.eurPerUnit, fx.payment.historyId, product.product_id, product.contract_id,
           JSON.stringify({ net: transferAmount(priced.netMinor, digits), platformMarginPercent: product.platform_margin_percent,
                            platformMargin: transferAmount(priced.platformMarginMinor, digits),
                            buyerMarkupPercent: buyerMarkupFor(scope), buyerMarkup: transferAmount(priced.buyerMarkupMinor, digits) })]);
    
        await client.query(
          "INSERT INTO booking_status_history(booking_id,from_status,to_status,actor_id,note) VALUES ($1,NULL,$2,$3,'Created by sub-agency (transfer)')",
          [bookingId, status, req.auth!.sub]);
    
        const response = {
          id: bookingId, bookingNo, status, total, currency: q.currency,
          payment: { currency: q.currency, total },
          transfer: { from: product.from_point, to: product.to_point, date: q.date, vehicleType: product.vehicle_type,
                      serviceClass: product.service_class, flightNumber: flight?.number ?? null, flightAt: flight?.at ?? null }
        };
        await client.query("UPDATE idempotency_keys SET response=$3::jsonb WHERE agency_id=$1 AND key=$2", [agencyId, idempotencyKey, JSON.stringify(response)]);
        return { status: 201, body: response };
      }, agencyId, "SERIALIZABLE");
      break;
    } catch (error) {
      if ((error as { code?: string }).code !== "40001" || attempt >= 2) throw error;
    }
  }
  res.status(result!.status).json(result!.body);
}));

/** S1-268: the agency sets or changes the flight after the sale. Number and time are always a pair. */
transferSaleRouter.patch("/api/transfer/bookings/:id/flight", authenticate, roles("sub_agency", "master_agency"), h(async (req, res) => {
  const agencyId = req.auth!.agencyId!;
  const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
  const flightNumber = text(req.body?.flightNumber, 40);
  const rawAt = text(req.body?.flightAt, 40);
  if (!flightNumber || !rawAt) return void res.status(400).json({ error: "FLIGHT_PAIR_REQUIRED" });
  const when = Date.parse(rawAt);
  if (!Number.isFinite(when)) return void res.status(400).json({ error: "VALIDATION_FAILED", fields: { flightAt: "DATETIME" } });
  await transferScope(pool, agencyId);

  const updated = await withTransaction(async client => {
    const row = (await client.query(
      `SELECT b.id, b.agency_id, t.flight_number, t.flight_at::text AS flight_at
         FROM bookings b JOIN transfer_bookings t ON t.booking_id = b.id
        WHERE b.id = $1 AND b.kind = 'transfer'
          AND (b.agency_id = $2
               OR ($3 = 'master_agency' AND b.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $2)))`,
      [bookingId, agencyId, req.auth!.role])).rows[0];
    if (!row) throw httpError(404, "BOOKING_NOT_FOUND");
    const flightAt = new Date(when).toISOString();
    await client.query(
      "UPDATE transfer_bookings SET flight_number=$2, flight_at=$3::timestamptz, flight_updated_at=now(), flight_updated_by=$4, updated_at=now() WHERE booking_id=$1",
      [bookingId, flightNumber, flightAt, req.auth!.sub]);
    await audit(client, req.auth!.sub, agencyId, "transfer_booking.flight_updated", "booking", bookingId, {
      targetAgencyId: row.agency_id,
      before: { flightNumber: row.flight_number, flightAt: row.flight_at },
      after: { flightNumber, flightAt }
    });
    return { id: bookingId, flightNumber, flightAt };
  }, agencyId);
  res.json(updated);
}));

/** S1-261: cancel a sold transfer under the uploader's condition snapshotted at sale. The posted journal is
 *  reversed and the fee charged by the shared cancellation path (migration 158). S1-266: the operations job
 *  follows the cancellation, but a performed job is final. */
transferSaleRouter.post("/api/transfer/bookings/:id/cancel", authenticate, roles("sub_agency", "master_agency"), h(async (req, res) => {
  const agencyId = req.auth!.agencyId!;
  const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
  const note = text(req.body?.note, 500) || "Transfer cancelled by the agency";
  await transferScope(pool, agencyId);

  const result = await withTransaction(async client => {
    // Cancellation happens at server time only: the response quote and the ledger trigger both read now(),
    // so the fee shown is the fee posted. Only the booking's own agency (sub or master) may cancel it; a DMC
    // cancelling its sub-agency's booking sees a missing booking. The status change refuses a completed job,
    // and the re-read catches a completion that was still in flight when the trigger ran; its own update is a
    // compare-and-set, so whichever side loses gets no rows and nothing half-cancelled is committed.
    const row = (await client.query(
      `SELECT b.id, b.booking_no, b.status, b.currency, b.total::text AS total
         FROM bookings b
        WHERE b.id = $1 AND b.kind = 'transfer' AND b.agency_id = $2`,
      [bookingId, agencyId])).rows[0];
    if (!row) throw httpError(404, "BOOKING_NOT_FOUND");
    if (!TRANSFER_CANCELLABLE.has(row.status)) throw httpError(409, "CANCEL_NOT_ALLOWED");
    const quote = (await client.query(
      `SELECT * FROM bed4book_cancel_quote($1, now())`, [bookingId])).rows[0];
    if (!quote) throw httpError(409, "CANCEL_QUOTE_MISSING");
    const previousStatus = await transition(client, {
      bookingId, to: "cancelled", from: [...TRANSFER_CANCELLABLE],
      scopeSql: `b.kind = 'transfer' AND b.agency_id = $4
        AND NOT EXISTS (SELECT 1 FROM transfer_ops_jobs j WHERE j.transfer_booking_id = b.id AND j.status = 'completed')`,
      scopeParams: [agencyId], actorId: req.auth!.sub, note
    });
    if (!previousStatus) throw httpError(409, "CANCEL_NOT_ALLOWED");
    const job = (await client.query(
      `SELECT status FROM transfer_ops_jobs WHERE transfer_booking_id = $1`, [bookingId])).rows[0];
    if (job?.status === "completed") throw httpError(409, "CANCEL_NOT_ALLOWED");
    return {
      id: bookingId, bookingNo: row.booking_no, status: "cancelled", previousStatus,
      currency: String(row.currency).trim(), total: Number(row.total),
      fee: Number(quote.fee),
      freeUntilDays: quote.free_until_days,
      penaltyType: quote.penalty_type,
      penaltyValue: Number(quote.penalty_value),
      deadline: quote.deadline_text
    };
  }, agencyId);
  res.json(result);
}));

/** S1-268: operation list of a day's transfers, optionally only those still missing the flight. */
transferSaleRouter.get("/api/transfer/bookings", authenticate, roles("sub_agency", "master_agency"), h(async (req, res) => {
  const agencyId = req.auth!.agencyId!;
  await transferScope(pool, agencyId);
  const date = text(req.query.date, 10);
  if (!isCalendarDate(date)) return void res.status(400).json({ error: "VALIDATION_FAILED", fields: { date: "DATE" } });
  const missing = text(req.query.flight, 20) === "missing";
  const rows = (await pool.query(
    `SELECT b.id, b.booking_no, b.status, b.total::text AS total, b.currency, t.transfer_date::text AS transfer_date,
            t.from_point, t.to_point, t.vehicle_type, t.service_class,
            t.pax_adult, t.pax_child, t.pax_infant, t.flight_number, t.flight_at::text AS flight_at,
            t.flight_required, t.parent_booking_id
       FROM bookings b JOIN transfer_bookings t ON t.booking_id = b.id
      WHERE b.kind = 'transfer' AND t.transfer_date = $1::date
        AND (b.agency_id = $2
             OR ($3 = 'master_agency' AND b.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $2)))
        AND (NOT $4::boolean OR (t.flight_required AND t.flight_number IS NULL))
      ORDER BY t.transfer_date, b.created_at`,
    [date, agencyId, req.auth!.role, missing])).rows;
  res.json({ bookings: rows.map(r => ({
    id: r.id, bookingNo: r.booking_no, status: r.status, total: r.total, currency: r.currency,
    transferDate: r.transfer_date, from: r.from_point, to: r.to_point,
    vehicleType: r.vehicle_type, serviceClass: r.service_class,
    pax: { adults: r.pax_adult, children: r.pax_child, infants: r.pax_infant },
    flightNumber: r.flight_number, flightAt: r.flight_at, flightRequired: r.flight_required,
    parentBookingId: r.parent_booking_id
  })) });
}));
