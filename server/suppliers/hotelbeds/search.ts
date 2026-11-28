// S4-016 (#290 step 2): Hotelbeds TEST availability as an extra source inside our search.
// The adapter owns the 3 s cap so a supplier that never answers cannot stall our own results.
// Sell prices only: the raw net and the raw rateKey stay in the signed quote (S4-027).
import { audit } from "../../http";
import { CircuitOpenError, createBreaker } from "../circuit-breaker";
import type { HotelbedsClient } from "./client";
import { isRefundable as refundableClass } from "./smoke-routes";

export const HOTELBEDS_SEARCH_TIMEOUT_MS = 3_000;

/** S4-002: one breaker for the whole process; five consecutive failures skip Hotelbeds for 60 s. */
export const hotelbedsBreaker = createBreaker();

export type SupplierSearchInput = {
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children: number;
  childAges: number[];
  roomOccupancies: { adults: number; children: number; childAges: number[] }[];
  nationalities: string[];
  destinationCode: string;
};

export type SupplierOfferView = {
  hotel: { code: string; name: string; location: string; category: string };
  room: { code: string; name: string };
  board: string;
  cancellationPolicy: unknown;
  nights: { date: string; priceMinor: number }[];
  totalMinor: number;
  currency: "EUR";
  recheck: boolean;
  /** Raw rate type and net: both stay inside the signed quote (S4-027) and the operator row. */
  rateType: "RECHECK" | "BOOKABLE";
  net: number;
  rateKey: string;
  hotelCode: string;
  roomCode: string;
  /** G-06 (3.8): the searched destination; a policy window is local to it, not to the server. */
  supplierDestination: string;
};

export type SupplierSearchResult = { offers: SupplierOfferView[]; skipped: boolean };

type AuditTrail = { actorId: string; agencyId: string | null };

/**
 * A test sale must stay cancellable. The rate class alone is not enough: Hotelbeds NRF rates carry
 * cancellation policies (usually 100%), so both checks are required — refundable class AND a policy.
 */
const isRefundable = (rate: Record<string, any>): boolean => {
  if (!refundableClass(rate)) return false;
  const policies = rate.cancellationPolicies?.cancelPolicy ?? rate.cancellationPolicies;
  return Array.isArray(policies) && policies.length > 0;
};

const stayDates = (checkIn: string, checkOut: string): string[] => {
  const dates: string[] = [];
  const end = Date.parse(checkOut + "T00:00:00Z");
  for (let t = Date.parse(checkIn + "T00:00:00Z"); t < end; t += 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));
  return dates;
};

/** Net plus the platform markup, split evenly over the nights; the last night takes the remainder. */
const priceNights = (net: number, markupPercent: number, nights: number) => {
  const totalMinor = Math.round(net * (1 + markupPercent / 100) * 100);
  const base = Math.floor(totalMinor / nights);
  const prices = Array.from({ length: nights }, (_value, index) => index === nights - 1 ? totalMinor - base * (nights - 1) : base);
  return { totalMinor, prices };
};

const offersFrom = (data: Record<string, any>, input: SupplierSearchInput, markupPercent: number): SupplierOfferView[] => {
  const dates = stayDates(input.checkIn, input.checkOut);
  const hotels: any[] = data?.hotels?.hotels ?? [];
  const offers: SupplierOfferView[] = [];
  for (const hotel of hotels) {
    for (const room of hotel?.rooms ?? []) {
      for (const rate of room?.rates ?? []) {
        if (!isRefundable(rate)) continue;
        const net = Number(rate?.net);
        if (!Number.isFinite(net) || net <= 0 || !rate?.rateKey || dates.length === 0) continue;
        const { totalMinor, prices } = priceNights(net, markupPercent, dates.length);
        offers.push({
          hotel: {
            code: String(hotel?.code ?? ""),
            name: String(hotel?.name ?? ""),
            location: String(hotel?.zoneName ?? hotel?.destinationName ?? ""),
            category: String(hotel?.categoryCode ?? ""),
          },
          room: { code: String(room?.code ?? ""), name: String(room?.name ?? "") },
          board: String(rate?.boardCode ?? rate?.boardName ?? ""),
          cancellationPolicy: rate?.cancellationPolicies ?? null,
          nights: dates.map((date, index) => ({ date, priceMinor: prices[index]! })),
          totalMinor,
          currency: "EUR",
          recheck: String(rate?.rateType ?? "").toUpperCase() === "RECHECK",
          rateType: String(rate?.rateType ?? "").toUpperCase() === "RECHECK" ? "RECHECK" : "BOOKABLE",
          net,
          rateKey: String(rate.rateKey),
          hotelCode: String(hotel?.code ?? ""),
          roomCode: String(room?.code ?? ""),
          supplierDestination: input.destinationCode,
        });
      }
    }
  }
  return offers;
};

/** S4-019: one event per skipped supplier search, so the operator can see why the inventory was missing. */
const recordSkip = async (trail: AuditTrail | null, durationMs: number, reason: string) => {
  if (!trail) return;
  const { pool } = await import("../../db");
  await audit(pool, trail.actorId, trail.agencyId, "supplier.hotelbeds.search_timeout", "supplier", "hotelbeds",
    { after: { durationMs, reason } }).catch(() => undefined);
};

export type SupplierSearchArgs = {
  client: HotelbedsClient | null;
  input: SupplierSearchInput;
  timeoutMs?: number;
  markupPercent?: number;
  audit?: AuditTrail | null;
};

export const searchHotelbedsOffers = async (
  { client, input, timeoutMs = HOTELBEDS_SEARCH_TIMEOUT_MS, markupPercent = 0, audit: trail = null }: SupplierSearchArgs
): Promise<SupplierSearchResult> => {
  if (!client) return { offers: [], skipped: true };
  const started = Date.now();
  try {
    return await hotelbedsBreaker.run(async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cap = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("supplier search timed out"), { reason: "timeout" })), timeoutMs);
      });
      try {
        const data = await Promise.race([
          client.availability({
            checkIn: input.checkIn, checkOut: input.checkOut, rooms: input.rooms,
            adults: input.adults, children: input.children, childAges: input.childAges,
            occupancies: input.rooms > 1 ? input.roomOccupancies : undefined,
            destinationCode: input.destinationCode,
          }),
          cap,
        ]);
        return { offers: offersFrom(data as Record<string, any>, input, markupPercent), skipped: false };
      } finally {
        if (timer) clearTimeout(timer);
      }
    });
  } catch (error) {
    if (error instanceof CircuitOpenError) {
      await recordSkip(trail, Date.now() - started, "circuit open");
      return { offers: [], skipped: true };
    }
    const err = error as { reason?: string; code?: string; operation?: string; message?: string };
    const reason = err?.reason === "timeout" ? "timeout" : [err?.code, err?.operation, err?.message].filter(Boolean).join(" ") || "supplier error";
    await recordSkip(trail, Date.now() - started, reason);
    return { offers: [], skipped: true };
  }
};
