// S4-048: operator-only smoke test against the Hotelbeds TEST environment. Nothing is sold to agencies.
// The response carries counts and timings only: no key, no secret, no supplier payload.
import { Router } from "express";
import { pool } from "../../db";
import { audit, authenticate, httpError, type AuthedRequest } from "../../http";
import { h } from "../../admin-routes";
import { createHotelbedsClient, HotelbedsError, type HotelbedsClient } from "./client";

/** Fixed test destination (Palma de Mallorca) so the smoke run is deterministic. */
export const SMOKE_DESTINATION = "PMI";
const LEAD_DAYS = 60;

type ClientFactory = () => HotelbedsClient;

let clientOverride: ClientFactory | null = null;
/** Tests only: CI must never reach Hotelbeds, so the suite injects a mocked client here. */
export const setHotelbedsClientForTests = (factory: ClientFactory | null): void => { clientOverride = factory; };

const credentials = () => {
  const apiKey = process.env.HOTELBEDS_API_KEY;
  const secret = process.env.HOTELBEDS_SECRET;
  return apiKey && secret ? { apiKey, secret } : null;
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

/** Non-refundable (NRF/NOR) rates carry no cancellation policy. The smoke run books only rates with one. */
const isRefundable = (rate: Record<string, any>): boolean => {
  const rateClass = String(rate.rateClass ?? "").toUpperCase();
  if (rateClass === "NRF" || rateClass === "NOR" || rate.nonRefundable === true) return false;
  const policies = rate.cancellationPolicies?.cancelPolicy ?? rate.cancellationPolicies;
  return Array.isArray(policies) && policies.length > 0;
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

  const env = credentials();
  if (!clientOverride && !env) return res.status(503).json({ error: "SUPPLIER_DISABLED", supplier: "hotelbeds" });
  const client = clientOverride ? clientOverride() : createHotelbedsClient(env!);

  const startedAt = Date.now();
  const checkIn = isoDay(LEAD_DAYS);
  const checkOut = isoDay(LEAD_DAYS + 1);
  const timings: Record<string, number> = {};
  try {
    const statusStartedAt = Date.now();
    const status = await client.status();
    timings.statusMs = Date.now() - statusStartedAt;

    const availabilityStartedAt = Date.now();
    const availability = await client.availability({ checkIn, checkOut, adults: 2, rooms: 1, destinationCode: SMOKE_DESTINATION });
    timings.availabilityMs = Date.now() - availabilityStartedAt;

    const summary = {
      supplier: "hotelbeds",
      environment: "test",
      status: { ok: true, audits: Array.isArray(status.audits) ? status.audits.length : 0, durationMs: timings.statusMs },
      availability: { ok: true, ...countAvailability(availability), destination: SMOKE_DESTINATION, checkIn, checkOut, adults: 2, durationMs: timings.availabilityMs },
      totalMs: 0,
    };

    if (req.body?.book === true) {
      const rate = cheapestRefundable(availability);
      if (!rate) {
        const failure = { ...summary, ok: false, error: "NO_REFUNDABLE_RATE", totalMs: Date.now() - startedAt };
        await audit(pool, auth.sub, auth.agencyId, "supplier.hotelbeds.smoke", "supplier", "hotelbeds", { after: failure });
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

      // A timed-out booking may still exist at the supplier: ask, and never resend.
      let resolved = booked;
      if (booked.state === "SUPPLIER_UNKNOWN") {
        const lookupStartedAt = Date.now();
        resolved = await client.findByClientReference(clientReference);
        timings.lookupMs = Date.now() - lookupStartedAt;
      }

      let cancelled: { state: string; reference: string | null } | null = null;
      if (resolved.reference) {
        const cancelStartedAt = Date.now();
        const outcome = await client.cancel(resolved.reference);
        timings.cancelMs = Date.now() - cancelStartedAt;
        cancelled = { state: outcome.state, reference: outcome.reference };
      }
      timings.totalMs = Date.now() - startedAt;
      summary.totalMs = timings.totalMs;
      const bookingSummary = {
        ...summary,
        booking: {
          clientReference,
          rate: { rateType, rateClass: rate.rateClass ?? null, net: rate.net ?? null },
          booked: { state: booked.state, reference: booked.reference },
          ...(resolved !== booked ? { lookup: { state: resolved.state, reference: resolved.reference } } : {}),
          cancelled,
        },
      };
      await audit(pool, auth.sub, auth.agencyId, "supplier.hotelbeds.smoke", "supplier", "hotelbeds", { after: bookingSummary });
      return res.json(bookingSummary);
    }

    timings.totalMs = Date.now() - startedAt;
    summary.totalMs = timings.totalMs;
    // S4-048: every operator smoke run leaves an audit row.
    await audit(pool, auth.sub, auth.agencyId, "supplier.hotelbeds.smoke", "supplier", "hotelbeds", { after: summary });
    return res.json(summary);
  } catch (error) {
    const supplierError = error instanceof HotelbedsError ? error : null;
    const failure = {
      supplier: "hotelbeds",
      environment: "test",
      ok: false,
      code: supplierError?.code ?? "INTERNAL",
      operation: supplierError?.operation ?? "unknown",
      timings: { ...timings, totalMs: Date.now() - startedAt },
    };
    await audit(pool, auth.sub, auth.agencyId, "supplier.hotelbeds.smoke", "supplier", "hotelbeds", { after: failure });
    return res.status(502).json({ error: "SUPPLIER_ERROR", ...failure });
  }
}));
