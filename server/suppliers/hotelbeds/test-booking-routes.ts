// S4-050 (#285): operator-only Hotelbeds TEST bookings — open, list, cancel quote, cancel.
// The combined smoke run (S4-048) stays as it is; here the operator gets two separate actions:
// "test booking" leaves the booking open, "cancel" removes it. A 24 h job removes whatever is left.
// Nothing is sold to an agency and no non-operator sees these routes: they answer 404 like an unknown URL.
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { pool, withTransaction } from "../../db";
import { audit, authenticate, httpError, type AuthedRequest } from "../../http";
import { configuredQuoteKeys, verifyQuote } from "../../quotes";
import { h } from "../../admin-routes";
import { HotelbedsError } from "./client";
import { isRefundable, resolveHotelbedsClient, SMOKE_DESTINATION } from "./smoke-routes";

const LEAD_DAYS = 60;
const HOLDER = { name: "BED4BOOK", surname: "TEST" };
const TABLE = "supplier_test_bookings";

const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

const policyOf = (rate: Record<string, any>): any[] => {
  const raw = rate?.cancellationPolicies?.cancelPolicy ?? rate?.cancellationPolicies;
  return Array.isArray(raw) ? raw : [];
};

/** Cheapest refundable rate wins; the hotel that owns it is kept for the stored detail. */
const cheapestRefundable = (data: Record<string, any>): { hotel: Record<string, any>; rate: Record<string, any> } | null => {
  const picked: { hotel: Record<string, any>; rate: Record<string, any> }[] = [];
  for (const hotel of data.hotels?.hotels ?? []) {
    for (const room of hotel?.rooms ?? []) {
      for (const rate of room?.rates ?? []) {
        if (isRefundable(rate) && Number.isFinite(Number(rate.net))) picked.push({ hotel, rate });
      }
    }
  }
  picked.sort((a, b) => Number(a.rate.net) - Number(b.rate.net));
  return picked[0] ?? null;
};

const rateTypeOf = (rate: Record<string, any>): "RECHECK" | "BOOKABLE" =>
  String(rate.rateType ?? "").toUpperCase() === "RECHECK" ? "RECHECK" : "BOOKABLE";

/** Fee that applies now: the last policy whose `from` has passed. Nothing passed means free. */
const quoteAt = (policy: any[], now: number) => {
  const currency = policy[0]?.currency ?? "EUR";
  const applicable = policy.filter((entry) => {
    const from = Date.parse(String(entry?.from ?? ""));
    return Number.isFinite(from) && from <= now && Number.isFinite(Number(entry?.amount));
  });
  if (!applicable.length) return { free: true, fee: { amount: "0.00", currency } };
  const entry = applicable[applicable.length - 1];
  const amount = Number(entry.amount);
  return amount > 0
    ? { free: false, fee: { amount: String(entry.amount), currency: entry.currency ?? currency } }
    : { free: true, fee: { amount: "0.00", currency: entry.currency ?? currency } };
};

const toPublic = (row: any) => ({
  id: row.id,
  clientReference: row.client_reference,
  reference: row.supplier_reference,
  state: row.state,
  hotel: row.hotel,
  rate: row.rate,
  rateComments: row.rate_comments,
  cancellationPolicy: Array.isArray(row.cancellation_policy) ? row.cancellation_policy : [],
  createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
});

const loadOpen = async (id: string) => {
  const { rows } = await pool.query(
    `SELECT * FROM ${TABLE} WHERE id = $1 AND supplier = 'hotelbeds' AND state = 'CONFIRMED'`, [id]);
  if (!rows[0]) throw httpError(404, "NOT_FOUND");
  return rows[0];
};

const supplierFailure = (error: unknown) => {
  if (error instanceof HotelbedsError) {
    // The supplier's own text is never echoed back: the operator sees the mapped code only.
    return httpError(502, "SUPPLIER_ERROR", { code: error.code });
  }
  return error;
};

export const hotelbedsTestBookingRouter = Router();

hotelbedsTestBookingRouter.post("/api/operator/suppliers/hotelbeds/test-bookings", authenticate, h(async (req, res) => {
  const auth = (req as AuthedRequest).auth!;
  if (auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");

  const client = resolveHotelbedsClient();
  if (!client) throw httpError(503, "SUPPLIER_DISABLED");

  const checkIn = isoDay(LEAD_DAYS);
  const checkOut = isoDay(LEAD_DAYS + 1);
  // 19 chars, inside the supplier's 20-char clientReference limit.
  const clientReference = `B4B-TEST-${Math.floor(Date.now() / 1000)}`;

  try {
    const availability = await client.availability({ checkIn, checkOut, adults: 2, rooms: 1, destinationCode: SMOKE_DESTINATION });
    const picked = cheapestRefundable(availability);
    // A non-refundable rate is never booked: a cancelled test booking must not cost the owner.
    if (!picked) throw httpError(502, "NO_REFUNDABLE_RATE", { code: "NO_REFUNDABLE_RATE" });

    const { hotel, rate } = picked;
    const rateType = rateTypeOf(rate);
    const booked = await client.book({
      rateKey: String(rate.rateKey), rateType, clientReference, holder: HOLDER, guests: [{ ...HOLDER }, { ...HOLDER }],
    });
    // A timed-out booking may exist at the supplier: resolve by clientReference, never resend the POST.
    const resolved = booked.state === "SUPPLIER_UNKNOWN" ? await client.findByClientReference(clientReference) : booked;
    if (resolved.state !== "CONFIRMED" || !resolved.reference) {
      throw httpError(502, "SUPPLIER_ERROR", { code: resolved.state });
    }

    const testBooking = {
      id: randomUUID(),
      clientReference,
      reference: resolved.reference,
      state: "CONFIRMED" as const,
      hotel: { code: hotel.code ?? null, name: hotel.name ?? null },
      rate: { rateKey: String(rate.rateKey), net: rate.net ?? null, rateType: String(rate.rateType ?? ""), rateClass: rate.rateClass ?? null },
      rateComments: rate.rateComments ?? null,
      cancellationPolicy: policyOf(rate),
      createdAt: new Date().toISOString(),
    };

    await withTransaction(async (db) => {
      await db.query(
        `INSERT INTO ${TABLE}(id, supplier, client_reference, supplier_reference, state, hotel, rate, rate_comments,
                              cancellation_policy, created_by, created_at)
         VALUES ($1, 'hotelbeds', $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9, $10)`,
        [testBooking.id, testBooking.clientReference, testBooking.reference, testBooking.state,
         JSON.stringify(testBooking.hotel), JSON.stringify(testBooking.rate), testBooking.rateComments,
         JSON.stringify(testBooking.cancellationPolicy), auth.sub, testBooking.createdAt],
      );
      await audit(db, auth.sub, auth.agencyId, "supplier.hotelbeds.test_booking.create", "supplier", "hotelbeds",
        { after: { testBooking } });
    });
    return res.status(201).json({ testBooking });
  } catch (error) {
    throw supplierFailure(error);
  }
}));


/** #290 step 3: the operator books the supplier offer the search quoted, no second availability call. */
hotelbedsTestBookingRouter.post("/api/operator/suppliers/hotelbeds/test-bookings/from-quote", authenticate, h(async (req, res) => {
  const auth = (req as AuthedRequest).auth!;
  if (auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");

  // S4.9: the search only ever issues supplier quotes as q4 keyring tokens. A q3 token can only be sealed
  // with SESSION_SECRET, so it is not a supplier quote, whatever its payload claims.
  const token = req.body?.quoteId;
  if (typeof token !== "string" || !token.startsWith("q4.")) throw httpError(400, "INVALID_QUOTE");
  const checked = verifyQuote(token, configuredQuoteKeys());
  if (!checked.ok) throw httpError(checked.error === "QUOTE_EXPIRED" ? 409 : 400, checked.error);
  const quote = checked.quote;
  // Only a supplier quote from the search can book here; our own inventory quotes go through the normal funnel.
  if (quote.source !== "supplier" || !quote.rateKey) throw httpError(400, "INVALID_QUOTE");

  const client = resolveHotelbedsClient();
  if (!client) throw httpError(503, "SUPPLIER_DISABLED");

  // 19 chars, inside the supplier's 20-char clientReference limit.
  const clientReference = `B4B-TEST-${Math.floor(Date.now() / 1000)}`;
  const rateType: "RECHECK" | "BOOKABLE" = quote.supplierRateType === "RECHECK" ? "RECHECK" : "BOOKABLE";
  // S4-016: keep the pax types — adults as AD, each child as CH with the age from the quote.
  const guests = [
    ...Array.from({ length: Math.max(1, quote.adults) }, () => ({ ...HOLDER })),
    ...quote.childAges.map((age) => ({ ...HOLDER, type: "CH" as const, age })),
  ];

  try {
    // The client runs the single CheckRate for RECHECK and skips it for BOOKABLE (S4-026).
    const booked = await client.book({ rateKey: quote.rateKey, rateType, clientReference, holder: HOLDER, guests });
    // A timed-out booking may exist at the supplier: resolve by clientReference, never resend the POST.
    const resolved = booked.state === "SUPPLIER_UNKNOWN" ? await client.findByClientReference(clientReference) : booked;
    if (resolved.state !== "CONFIRMED" || !resolved.reference) {
      throw httpError(502, "SUPPLIER_ERROR", { code: resolved.state });
    }

    const testBooking = {
      id: randomUUID(),
      clientReference,
      reference: resolved.reference,
      state: "CONFIRMED" as const,
      hotel: { code: quote.supplierHotelCode ?? null, name: quote.supplierHotelName ?? null },
      rate: { rateKey: quote.rateKey, net: quote.supplierNet ?? null, rateType, rateClass: null },
      rateComments: null,
      cancellationPolicy: Array.isArray(quote.supplierCancellationPolicy) ? quote.supplierCancellationPolicy : [],
      createdAt: new Date().toISOString(),
    };

    await withTransaction(async (db) => {
      await db.query(
        `INSERT INTO ${TABLE}(id, supplier, client_reference, supplier_reference, state, hotel, rate, rate_comments,
                              cancellation_policy, created_by, created_at)
         VALUES ($1, 'hotelbeds', $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8::jsonb, $9, $10)`,
        [testBooking.id, testBooking.clientReference, testBooking.reference, testBooking.state,
         JSON.stringify(testBooking.hotel), JSON.stringify(testBooking.rate), testBooking.rateComments,
         JSON.stringify(testBooking.cancellationPolicy), auth.sub, testBooking.createdAt],
      );
      await audit(db, auth.sub, auth.agencyId, "supplier.hotelbeds.test_booking.create", "supplier", "hotelbeds",
        { after: { testBooking, fromQuote: true } });
    });
    return res.status(201).json({ testBooking });
  } catch (error) {
    throw supplierFailure(error);
  }
}));

hotelbedsTestBookingRouter.get("/api/operator/suppliers/hotelbeds/test-bookings", authenticate, h(async (req, res) => {
  const auth = (req as AuthedRequest).auth!;
  if (auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");

  const { rows } = await pool.query(
    `SELECT * FROM ${TABLE} WHERE supplier = 'hotelbeds' AND state = 'CONFIRMED' ORDER BY created_at DESC, id`);
  res.json({ testBookings: rows.map(toPublic) });
}));

hotelbedsTestBookingRouter.get("/api/operator/suppliers/hotelbeds/test-bookings/:id/cancel-quote", authenticate, h(async (req, res) => {
  const auth = (req as AuthedRequest).auth!;
  if (auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");

  const booking = await loadOpen(String(req.params.id));
  // The quote charges what the supplier policy charges now; the policy itself is not re-fetched.
  const quote = quoteAt(booking.cancellation_policy ?? [], Date.now());

  await withTransaction(async (db) => {
    await audit(db, auth.sub, auth.agencyId, "supplier.hotelbeds.test_booking.cancel_quote", "supplier", "hotelbeds",
      { after: { testBooking: toPublic(booking), quote } });
  });
  res.json(quote);
}));

hotelbedsTestBookingRouter.post("/api/operator/suppliers/hotelbeds/test-bookings/:id/cancel", authenticate, h(async (req, res) => {
  const auth = (req as AuthedRequest).auth!;
  if (auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");

  const booking = await loadOpen(String(req.params.id));
  if (!booking.supplier_reference) throw httpError(502, "SUPPLIER_ERROR", { code: "NO_REFERENCE" });

  const client = resolveHotelbedsClient();
  if (!client) throw httpError(503, "SUPPLIER_DISABLED");

  let outcome;
  try {
    outcome = await client.cancel(booking.supplier_reference);
  } catch (error) {
    throw supplierFailure(error);
  }
  if (outcome.state !== "CANCELLED") throw httpError(502, "SUPPLIER_ERROR", { code: outcome.state });

  const { rows } = await pool.query(
    `UPDATE ${TABLE} SET state = 'CANCELLED', cancelled_at = now(), cancelled_by = $2
      WHERE id = $1 AND state = 'CONFIRMED' RETURNING *`, [booking.id, auth.sub]);
  const testBooking = toPublic(rows[0] ?? { ...booking, state: "CANCELLED" });

  await withTransaction(async (db) => {
    await audit(db, auth.sub, auth.agencyId, "supplier.hotelbeds.test_booking.cancel", "supplier", "hotelbeds",
      { after: { testBooking } });
  });
  res.json({ testBooking });
}));
