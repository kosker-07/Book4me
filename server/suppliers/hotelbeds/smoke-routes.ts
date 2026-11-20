// S4-048: operator-only smoke test against the Hotelbeds TEST environment. Nothing is sold to agencies.
// The response carries counts and timings only: no key, no secret, no supplier payload.
import { Router } from "express";
import { pool, withTransaction } from "../../db";
import { audit, authenticate, httpError, type AuthedRequest } from "../../http";
import { h } from "../../admin-routes";
import { createHotelbedsClient, HotelbedsError, type HotelbedsClient } from "./client";
import { createSupplierCallSink } from "../call-log";

/** S4-010: every operator client writes one call-log row per supplier request. */
const operatorClient = (env: { apiKey: string; secret: string }): HotelbedsClient =>
  createHotelbedsClient({ ...env, onCall: createSupplierCallSink(pool) });

/** Fixed test destination (Palma de Mallorca) so the smoke run is deterministic. */
export const SMOKE_DESTINATION = "PMI";
const LEAD_DAYS = 60;

type ClientFactory = () => HotelbedsClient;

let clientOverride: ClientFactory | null = null;
/** Tests only: CI must never reach Hotelbeds, so the suite injects a mocked client here. */
export const setHotelbedsClientForTests = (factory: ClientFactory | null): void => { clientOverride = factory; };

/** The operator client: the test override first, else the configured test credentials, else nothing. */
export const resolveHotelbedsClient = (): HotelbedsClient | null => {
  if (clientOverride) return clientOverride();
  const env = credentials();
  return env ? operatorClient(env) : null;
};

const credentials = () => {
  const apiKey = process.env.HOTELBEDS_API_KEY;
  const secret = process.env.HOTELBEDS_SECRET;
  return apiKey && secret ? { apiKey, secret } : null;
};

/** Shared TEST client: operator-only flows use the CI override when the suite set one. */
export const currentHotelbedsClient = (): HotelbedsClient | null => {
  if (clientOverride) return clientOverride();
  const env = credentials();
  return env ? operatorClient(env) : null;
};

const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

const ratesOf = (data: Record<string, any>) => {
  const hotels: any[] = data.hotels?.hotels ?? [];
  const rooms: any[] = hotels.flatMap((hotel) => hotel?.rooms ?? []);
  return rooms.flatMap((room) => room?.rates ?? []);
};

const countAvailability = (data: Record<string, any>) => {
  const hotels: any[] = data.hotels?.hotels ?? [];
  const rooms: any[] = hotels.flatMap((hotel) => hotel?.rooms ?? []);
  const rates = rooms.reduce((sum, room) => sum + (room?.rates?.length ?? 0), 0);
  return { hotels: hotels.length, rooms: rooms.length, rates };
};

const rateClassOf = (rate: Record<string, any>): string =>
  String(rate?.rateClass ?? "").trim().toUpperCase();

const cancellationPoliciesOf = (rate: Record<string, any>): any[] => {
  const policies = rate?.cancellationPolicies?.cancelPolicy ?? rate?.cancellationPolicies;
  return Array.isArray(policies) ? policies : [];
};

/**
 * Hotelbeds APItude rate classes: NRF is non-refundable, NOR (Normal) is the usual refundable class.
 * The smoke run books then cancels, so it must pick a rate the supplier will cancel. Refundable rates
 * carry cancellation policies, but the field may be missing on some, so it cannot be required.
 */
export const isRefundable = (rate: Record<string, any>): boolean =>
  rateClassOf(rate) !== "NRF" && rate.nonRefundable !== true;

/** Safe diagnostics: class counts only, never rateKeys, prices, or supplier text. */
const rateClassCounts = (data: Record<string, any>) => {
  const rates = ratesOf(data);
  const byRateClass: Record<string, number> = {};
  for (const rate of rates) {
    const label = rateClassOf(rate);
    const key = label ? (/^[A-Z0-9_-]{1,12}$/.test(label) ? label : "OTHER") : "NONE";
    byRateClass[key] = (byRateClass[key] ?? 0) + 1;
  }
  return { ratesSeen: rates.length, byRateClass };
};

const cheapestRefundable = (data: Record<string, any>): Record<string, any> | null => {
  const priced = ratesOf(data).filter(isRefundable).map((rate) => ({ rate, net: Number(rate.net) }))
    .filter((entry) => Number.isFinite(entry.net));
  priced.sort((a, b) => a.net - b.net);
  return priced[0]?.rate ?? null;
};

const rateTypeOf = (rate: Record<string, any>): "RECHECK" | "BOOKABLE" =>
  String(rate.rateType ?? "").toUpperCase() === "RECHECK" ? "RECHECK" : "BOOKABLE";

const SMOKE_HOLDER = { name: "BED4BOOK", surname: "SMOKE" };

export const hotelbedsSmokeRouter = Router();

hotelbedsSmokeRouter.post("/api/operator/suppliers/hotelbeds/smoke", authenticate, h(async (req, res) => {
  const auth = (req as AuthedRequest).auth!;
  // Non-operators get the same 404 as an unknown URL: the endpoint does not exist for them.
  if (auth.role !== "system_admin") throw httpError(404, "NOT_FOUND");

  const { rows: [connection] } = await pool.query<{ id: string; status: string }>(
    `SELECT id, status FROM supplier_connections
     WHERE kind = 'hotel_api' AND lower(name) = 'hotelbeds'
     ORDER BY created_at, id LIMIT 1`,
  );
  const recordRun = async (result: object, lastError: string | null) => {
    await withTransaction(async (db) => {
      if (connection) {
        await db.query("UPDATE supplier_connections SET last_run_at = now(), last_error = $2 WHERE id = $1",
          [connection.id, lastError]);
      }
      await audit(db, auth.sub, auth.agencyId, "supplier.hotelbeds.smoke", "supplier", "hotelbeds", { after: result });
    });
  };
  if (connection?.status !== "active") {
    const failure = { error: "SUPPLIER_OFF", supplier: "hotelbeds" };
    await recordRun(failure, failure.error);
    return res.status(409).json(failure);
  }

  const env = credentials();
  if (!clientOverride && !env) {
    const failure = { error: "SUPPLIER_DISABLED", supplier: "hotelbeds" };
    await recordRun(failure, failure.error);
    return res.status(503).json(failure);
  }

  const startedAt = Date.now();
  const checkIn = isoDay(LEAD_DAYS);
  const checkOut = isoDay(LEAD_DAYS + 1);
  const timings: Record<string, number> = {};
  const result: {
    status?: { ok: boolean; audits: number; durationMs: number };
    availability?: ReturnType<typeof countAvailability> & {
      ok: boolean; destination: string; checkIn: string; checkOut: string; adults: number; durationMs: number;
    };
    booking?: {
      clientReference: string;
      rate: { rateType: string; rateClass: string | null; net: string | null; cancellationPolicyCount: number };
      booked: { state: string; reference: string | null };
      lookup?: { state: string; reference: string | null };
      cancelled: { state: string; reference: string | null } | null;
    };
  } = {};
  try {
    const client = clientOverride ? clientOverride() : operatorClient(env!);
    const statusStartedAt = Date.now();
    const status = await client.status();
    timings.statusMs = Date.now() - statusStartedAt;
    result.status = { ok: true, audits: Array.isArray(status.audits) ? status.audits.length : 0, durationMs: timings.statusMs };

    const availabilityStartedAt = Date.now();
    const availability = await client.availability({ checkIn, checkOut, adults: 2, rooms: 1, destinationCode: SMOKE_DESTINATION });
    timings.availabilityMs = Date.now() - availabilityStartedAt;

    result.availability = {
      ok: true, ...countAvailability(availability), destination: SMOKE_DESTINATION,
      checkIn, checkOut, adults: 2, durationMs: timings.availabilityMs,
    };
    const summary = {
      supplier: "hotelbeds",
      environment: "test",
      ...result,
      totalMs: 0,
    };

    if (req.body?.book === true) {
      const rate = cheapestRefundable(availability);
      if (!rate) {
        const failure = {
          ...summary, ok: false, error: "NO_REFUNDABLE_RATE",
          ...rateClassCounts(availability),
          totalMs: Date.now() - startedAt,
        };
        await recordRun(failure, failure.error);
        return res.status(502).json(failure);
      }
      // 19 chars, inside the supplier's 20-char clientReference limit.
      const clientReference = `B4B-TEST-${Math.floor(Date.now() / 1000)}`;
      // S4-026: the client re-checks only RECHECK rates and books only after a 200 CheckRate.
      const rateType = rateTypeOf(rate);
      const bookingStartedAt = Date.now();
      const booked = await client.book({
        rateKey: String(rate.rateKey), rateType, clientReference,
        holder: SMOKE_HOLDER, guests: [SMOKE_HOLDER, { ...SMOKE_HOLDER }],
      });
      timings.bookMs = Date.now() - bookingStartedAt;
      const booking: NonNullable<typeof result.booking> = {
        clientReference,
        rate: {
          rateType, rateClass: rate.rateClass ?? null, net: rate.net ?? null,
          cancellationPolicyCount: cancellationPoliciesOf(rate).length,
        },
        booked: { state: booked.state, reference: booked.reference },
        cancelled: null,
      };
      result.booking = booking;

      // A timed-out booking may still exist at the supplier: ask, and never resend.
      let resolved = booked;
      if (booked.state === "SUPPLIER_UNKNOWN") {
        const lookupStartedAt = Date.now();
        resolved = await client.findByClientReference(clientReference);
        timings.lookupMs = Date.now() - lookupStartedAt;
        booking.lookup = { state: resolved.state, reference: resolved.reference };
      }

      if (resolved.reference) {
        const cancelStartedAt = Date.now();
        const outcome = await client.cancel(resolved.reference);
        timings.cancelMs = Date.now() - cancelStartedAt;
        booking.cancelled = { state: outcome.state, reference: outcome.reference };
      }
      timings.totalMs = Date.now() - startedAt;
      summary.totalMs = timings.totalMs;
      const bookingSummary = { ...summary, booking };
      const lastError = resolved.state !== "CONFIRMED"
        ? `SUPPLIER_ERROR:${resolved === booked ? "book" : "findByClientReference"}`
        : booking.cancelled?.state !== "CANCELLED" ? "SUPPLIER_ERROR:cancel" : null;
      await recordRun(bookingSummary, lastError);
      return res.json(bookingSummary);
    }

    timings.totalMs = Date.now() - startedAt;
    summary.totalMs = timings.totalMs;
    // S4-048: every operator smoke run leaves an audit row.
    await recordRun(summary, null);
    return res.json(summary);
  } catch (error) {
    const supplierError = error instanceof HotelbedsError ? error : null;
    const failure = {
      supplier: "hotelbeds",
      environment: "test",
      ...result,
      ok: false,
      code: supplierError?.code ?? "INTERNAL",
      operation: supplierError?.operation ?? "unknown",
      timings: { ...timings, totalMs: Date.now() - startedAt },
    };
    await recordRun(failure, `SUPPLIER_ERROR:${failure.operation}`);
    return res.status(502).json({ error: "SUPPLIER_ERROR", ...failure });
  }
}));
