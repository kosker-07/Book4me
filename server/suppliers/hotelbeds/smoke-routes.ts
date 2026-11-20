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

const countAvailability = (data: Record<string, any>) => {
  const hotels: any[] = data.hotels?.hotels ?? [];
  const rooms: any[] = hotels.flatMap((hotel) => hotel?.rooms ?? []);
  const rates = rooms.reduce((sum, room) => sum + (room?.rates?.length ?? 0), 0);
  return { hotels: hotels.length, rooms: rooms.length, rates };
};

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
    timings.totalMs = Date.now() - startedAt;

    const summary = {
      supplier: "hotelbeds",
      environment: "test",
      status: { ok: true, audits: Array.isArray(status.audits) ? status.audits.length : 0, durationMs: timings.statusMs },
      availability: { ok: true, ...countAvailability(availability), destination: SMOKE_DESTINATION, checkIn, checkOut, adults: 2, durationMs: timings.availabilityMs },
      totalMs: timings.totalMs,
    };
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
