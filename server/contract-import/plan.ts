// Turns a parsed Excel grid hotel into per-room nightly inventory rows. Pure: no database.
// inventory_daily holds one price per room per night, so the room price for two adults is used
// (dbl, else pp_dbl x 2). Other occupancy prices are kept on the rate plan for later use.
import type { ContractPriceCell, ContractRoomHeader, GridHotel, GridPeriod, RoomCapacity, GridSource } from "./grid-reader";
import { isCountryCode } from "../reference";

export const MAX_NIGHTS_PER_RANGE = 731;
export const MAX_ROWS_PER_IMPORT = 300_000;

export interface PlanIssue { room: string; from: string; to: string; code: string; message?: string }
export interface RoomPlan { name: string; description: string; dates: string[]; prices: string[]; allotments: number[]; occupancy: (Record<string, number> | null)[];
  minStays: (number | null)[]; releases: (number | null)[]; occupancyPrices: Record<string, number>[]; capacity: RoomCapacity | null; max_text: string | null;
  priceCells?: ContractPriceCell[]; header?: ContractRoomHeader }
export interface HotelPlan { name: string; region: string; concept: string; currency: string; market: string; rooms: RoomPlan[]; errors: PlanIssue[]; warnings: PlanIssue[]; validFrom: string | null; validTo: string | null }

// Q4 (docs/analysis/P5_hotel_product.md): the MARKET cell names exactly one target. A country code wins
// over a market group with the same code, so the uploader uses the same precedence as eligibility.ts.
export interface MarketGroupRef { id: string; code: string; name: string }
export type MarketResolution =
  | { kind: "none" }
  | { kind: "country"; countryCode: string }
  | { kind: "group"; marketGroupId: string }
  | { kind: "error"; code: "MARKET_MULTI" | "MARKET_UNKNOWN"; message: string };
export const MARKET_FORMAT_HINT = "İzin verilen biçim: ISO-2 kod veya pazar grubu adı.";
const foldMarket = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

export function resolveMarket(cell: string, groups: readonly MarketGroupRef[]): MarketResolution {
  const raw = (cell ?? "").trim();
  if (!raw) return { kind: "none" };
  if (/[,;/|]/.test(raw)) return { kind: "error", code: "MARKET_MULTI", message: `MARKET hücresi tek hedef almalı: ${raw}. ${MARKET_FORMAT_HINT}` };
  const folded = foldMarket(raw);
  if (folded.length === 2 && isCountryCode(folded)) return { kind: "country", countryCode: folded };
  const match = groups.find(g => foldMarket(g.code) === folded || foldMarket(g.name) === folded);
  if (match) return { kind: "group", marketGroupId: match.id };
  return { kind: "error", code: "MARKET_UNKNOWN", message: `MARKET hücresi tanınmadı: ${raw}. ${MARKET_FORMAT_HINT}` };
}

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** Strict calendar date: 2027-02-30 is rejected, not rolled into March. */
const parseDay = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN;
  const t = Date.parse(s + "T00:00:00Z");
  return Number.isNaN(t) || isoDay(t) !== s ? NaN : t;
};

export function roomPrice(p: GridPeriod): number | null {
  const exactUnit = p.exactOccupancyOnly ? Object.entries(p.prices).filter(([key, value]) => /^pax\d+$/.test(key) && Number.isFinite(value) && value > 0)
    .sort(([a], [b]) => Number(a.slice(3)) - Number(b.slice(3)))[0]?.[1] : undefined;
  const v = p.prices.dbl ?? (p.prices.pp_dbl !== undefined ? p.prices.pp_dbl * 2 : undefined) ?? p.prices.pax2 ?? exactUnit;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
}

/** Nights of a range, both ends inclusive (contract periods name the last night). */
export function nights(from: string, to: string): string[] | null {
  const a = parseDay(from), b = parseDay(to);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a || (b - a) / DAY + 1 > MAX_NIGHTS_PER_RANGE) return null;
  const out: string[] = [];
  for (let t = a; t <= b; t += DAY) out.push(isoDay(t));
  return out;
}

export type AllotmentResolution = { roomSource: GridSource; from: string; to: string; quantity: number };
export function planHotel(h: GridHotel, doubleAnswers: ReadonlyMap<string, number> = new Map(), datedAllotments: readonly AllotmentResolution[] = []): HotelPlan {
  const plan: HotelPlan = { name: h.name.trim(), region: h.region.trim(), concept: h.concept.trim(), currency: h.currency.trim().toUpperCase(),
    market: (h.market ?? "").trim(), rooms: [], errors: [], warnings: [], validFrom: null, validTo: null };
  // A separator needs no market-group lookup: one cell names one target (Q4-T7).
  const multi = resolveMarket(plan.market, []);
  if (multi.kind === "error" && multi.code === "MARKET_MULTI") plan.errors.push({ room: "", from: "", to: "", code: multi.code, message: multi.message });
  for (const room of h.rooms) {
    const byDate = new Map<string, { price: number; allotment: number; occupancy: Record<string, number>; minStay: number | null; release: number | null; acceptsDatedAllotment: boolean }>();
    const occupancyPrices: Record<string, number>[] = [];
    const answeredPeriods = (room.pendingDoublePrices ?? []).flatMap(({ questionId, period }) => {
      const dbl = doubleAnswers.get(questionId);
      return dbl === undefined ? [] : [{ ...period, prices: { ...period.prices, dbl } }];
    });
    // The workbook\'s own priced rows win if ranges overlap an answered gap.
    for (const p of [...answeredPeriods, ...room.periods]) {
      const price = roomPrice(p);
      if (price === null) { plan.errors.push({ room: room.name.trim(), from: p.from, to: p.to, code: "NO_ROOM_PRICE" }); continue; }
      const allotment = Number.isInteger(p.allotment) && p.allotment >= 0 ? p.allotment : 0;
      const minStay = Number.isInteger(p.min_stay) && p.min_stay! >= 1 && p.min_stay! <= 60 ? p.min_stay : null;
      const release = Number.isInteger(p.release_days) && p.release_days! >= 0 && p.release_days! <= 365 ? p.release_days : null;
      const occupancy: Record<string, number> = { ...p.prices };
      if (p.exactOccupancyOnly) delete occupancy.dbl; // the inventory base is not an offered guest combination
      occupancyPrices.push(occupancy);
      for (const r of [{ from: p.from, to: p.to }, ...p.extra_ranges]) {
        const days = nights(r.from, r.to);
        if (!days) { plan.errors.push({ room: room.name.trim(), from: r.from, to: r.to, code: "INVALID_DATE_RANGE" }); continue; }
        let overlap = false;
        for (const d of days) { if (byDate.has(d)) overlap = true; byDate.set(d, { price, allotment, occupancy, minStay, release, acceptsDatedAllotment: p.acceptsDatedAllotment === true }); }
        if (overlap) plan.warnings.push({ room: room.name.trim(), from: r.from, to: r.to, code: "OVERLAPPING_PERIOD_LAST_WINS" });
      }
    }
    const assigned = new Set<string>();
    for (const resolved of datedAllotments) {
      const src = room.header?.source;
      if (!src || src.sheet !== resolved.roomSource.sheet || src.cell !== resolved.roomSource.cell) continue;
      const days = nights(resolved.from, resolved.to);
      if (!Number.isSafeInteger(resolved.quantity) || resolved.quantity < 0 || resolved.quantity > 2147483647
        || !days || days.some(day => !byDate.get(day)?.acceptsDatedAllotment || assigned.has(day))) {
        plan.errors.push({ room: room.name, from: resolved.from, to: resolved.to, code: "INVALID_ALLOTMENT_RANGE" });
        continue;
      }
      for (const day of days) { byDate.get(day)!.allotment = resolved.quantity; assigned.add(day); }
    }
    // S1-379e: a room with a MISSING_DOUBLE_PRICE question must be kept even if it has no valid periods
    const hasMissingDouble = (h.questions ?? []).some((q: any) => q.code === "MISSING_DOUBLE_PRICE" && (q.room ?? "").trim() === room.name.trim());
    if (!byDate.size && !hasMissingDouble) continue;
    const dates = [...byDate.keys()].sort();
    const at = (d: string) => byDate.get(d)!;
    const reviewedPrices = (room.pendingDoublePrices ?? []).flatMap(({ questionId, period }) => {
      const value = doubleAnswers.get(questionId);
      const question = (h.questions ?? []).find(q => q.id === questionId);
      if (value === undefined || !question) return [];
      return [{ from: period.from, to: period.to }, ...period.extra_ranges].flatMap(range => {
        const days = nights(range.from, range.to);
        if (!days?.some(d => at(d)?.occupancy.dbl === value)) return [];
        return [{ ...range, amount: value.toFixed(2), currency: plan.currency, combination: { label: "DOUBLE" },
          source: { sheet: question.sheet, cell: question.cell }, reviewAnswerId: questionId }];
      });
    });
    plan.rooms.push({ name: room.name.trim(), description: room.description, dates, prices: dates.map(d => at(d).price.toFixed(2)), allotments: dates.map(d => at(d).allotment),
      occupancy: dates.map(d => Object.keys(at(d).occupancy).length ? at(d).occupancy : null), minStays: dates.map(d => at(d).minStay),
      releases: dates.map(d => at(d).release), occupancyPrices, capacity: room.capacity ?? null, max_text: room.max_text,
      priceCells: reviewedPrices.length ? [...(room.priceCells ?? []), ...reviewedPrices] : room.priceCells, header: room.header });
    const first = dates[0], last = dates[dates.length - 1];
    if (first && (!plan.validFrom || first < plan.validFrom)) plan.validFrom = first;
    if (last && (!plan.validTo || last > plan.validTo)) plan.validTo = last;
  }
  if (!/^[A-Z]{3}$/.test(plan.currency)) plan.errors.push({ room: "", from: "", to: "", code: "INVALID_CURRENCY" });
  if (!plan.name) plan.errors.push({ room: "", from: "", to: "", code: "NO_HOTEL_NAME" });
  return plan;
}

export const rowCount = (plans: HotelPlan[]) => plans.reduce((n, h) => n + h.rooms.reduce((m, r) => m + r.dates.length, 0), 0);
