// Search spec §3.2 / SRCH-3.2-flex: optional flexDays window on POST /api/agency/searches.
// The requested dates price exactly as before; every shift -N..+N with the same number of nights goes through
// this same row -> offer chain, so eligibility, min/release/max stay and markup cannot drift between dates.
import { priceForOccupancy, OccupancyPrices } from "./occupancy-pricing";
import { Candidate, chooseWinners, formatMinor, parseMinor, priceCandidate, priceMarketplaceChain, PricedOffer } from "./pricing";
import { ContractEligibility, evaluateContract, NationalityRule } from "./eligibility";
import { applyOfferToNet, bestOffer, SpecialOffer } from "./special-offer-pricing";
import { loadEventSupplements, calculateNightlySupplements, EventSupplement } from "./event-supplement-pricing";
import { nightsBetween } from "./validation";
import { PoolClient } from "pg";

export interface CandidateRow {
  rate_plan_id: string; board_name: string; currency: string; minor_units: number;
  cancellation_policy: unknown; payment_terms: unknown; sales_conditions: unknown;
  contract_id: string; contract_max_stay_nights: number | null;
  room_id: string; room_name: string; room_key: string; max_adults: number; max_children: number;
  hotel_id: string; hotel_name: string; hotel_group_key: string | null; location: string; category: string | null;
  amenities: unknown;
  markup_type: "percent" | "fixed"; markup_value: string;
  source: string; platform_margin_percent: string; buyer_markup_percent: string; platform_fee_percent: string;
  nights: { date: string; price: string; occ: OccupancyPrices | null; min: number | null; rel: number | null }[];
}

export type RoomOcc = { adults: number; children?: number; childAges?: number[] };

/** Default maximum stay; a hotel contract may override it (max_stay_nights, S1-213). */
export const DEFAULT_MAX_STAY_NIGHTS = 21;

export const todayUtc = () => new Date().toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
export const addDays = (date: string, n: number) => new Date(Date.parse(date + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

/** Minimum stay and release are read from the arrival night. null = allowed, otherwise the reason. */
export function stayRestriction(arrival: { min?: number | null; rel?: number | null } | undefined, checkIn: string, checkOut: string,
                                 maxStayNights: number | null = DEFAULT_MAX_STAY_NIGHTS): string | null {
  const nights = daysBetween(checkIn, checkOut);
  if (arrival?.min && nights < arrival.min) return "MIN_STAY";
  if (nights > (maxStayNights ?? DEFAULT_MAX_STAY_NIGHTS)) return "MAX_STAY";
  if (arrival && arrival.rel !== null && arrival.rel !== undefined && daysBetween(todayUtc(), checkIn) < arrival.rel) return "RELEASE_PASSED";
  return null;
}

/** Per-room nets for a night priced by occupancy; null when any room's occupancy is not priced. */
export function roomNets(occ: OccupancyPrices | null | undefined, rooms: RoomOcc[] | null | undefined): number[] | null | undefined {
  if (!occ) return undefined;                       // classic: one room price for every occupancy
  if (!rooms || !rooms.length) return null;
  const out: number[] = [];
  for (const r of rooms) { const v = priceForOccupancy(occ, r.adults, Array.isArray(r.childAges) ? r.childAges : []); if (v === null) return null; out.push(v); }
  return out;
}

/** Location filter of the search body, shared by the requested dates and every shift. */
export function matchesLocation(row: { hotel_name: string; location: string }, query: string) {
  return !query || (row.hotel_name + " " + row.location).toLocaleLowerCase("tr").includes(query);
}

/** Winners -> the winners whose hotel matches the location. Winners are chosen over all rows first and the
 *  filter applies afterwards, so a flexed date hides exactly what the requested dates hide. */
export function locationWinners(winners: PricedOffer[], byRatePlan: Map<string, CandidateRow>, query: string | undefined): PricedOffer[] {
  const q = (query ?? "").trim();
  return q ? winners.filter(w => matchesLocation(byRatePlan.get(w.ratePlanId)!, q)) : winners;
}

export function fitsOccupancy(row: { max_adults: number; max_children: number }, occupancies: RoomOcc[]) {
  return occupancies.every(room => room.adults <= row.max_adults && (room.children ?? 0) <= row.max_children);
}

export const toCandidate = (row: CandidateRow): Candidate => ({
  ratePlanId: row.rate_plan_id, hotelId: row.hotel_id, roomId: row.room_id, board: row.board_name,
  ...(row.hotel_group_key ? { hotelGroupKey: row.hotel_group_key } : {}), ...(row.room_key ? { roomKey: row.room_key } : {}),
  cancellationPolicy: row.cancellation_policy, paymentTerms: row.payment_terms, salesConditions: row.sales_conditions,
  currency: row.currency.trim(), minorUnits: row.minor_units,
  markup: { type: row.markup_type, value: row.markup_value },
  platformFeePercent: row.platform_fee_percent,
  source: row.source,
  platformMarginPercent: row.platform_margin_percent,
  buyerMarkupPercent: row.buyer_markup_percent,
  nights: row.nights.map(n => ({ date: n.date, netPrice: n.price }))
});

export interface OffersInput {
  stay: { checkIn: string; checkOut: string; rooms: number; roomOccupancies: RoomOcc[] };
  occupancy: { adults: number; children: number; childAges: number[] };
  nationalities: string[];
  fxComparison: Map<string, number>;
  rulesFor: Map<string, NationalityRule[]>;
  /** S1 SPO: offers per hotel, already loaded for this stay's hotels. */
  specialOffers: Map<string, SpecialOffer[]>;
  today: string;
  /** Flex path: pre-loaded window-wide event supplements (one load for all shifts). Undefined = load per call. */
  eventSupplements?: EventSupplement[];
}

/** Rows -> sellable offers. Used by the requested dates and by every flexed date. */
export async function offersFromRows(
  rows: CandidateRow[],
  input: OffersInput,
  db: { query: PoolClient["query"] }
): Promise<{ offers: PricedOffer[]; eligibilityOf: Map<string, ContractEligibility> }> {
  const { stay, occupancy, nationalities, fxComparison, rulesFor, specialOffers, today } = input;
  const eligibilityOf = new Map<string, ContractEligibility>();

  // S1-352: Load compulsory event supplements for all hotels in this search. When pre-loaded (flex path),
  // a single window-wide load is reused for every shift; per-night date filtering happens in
  // calculateNightlySupplements so shifts only see supplements in their own date range.
  const hotelIds = [...new Set(rows.map(r => r.hotel_id))];
  const eventSupplements = input.eventSupplements ?? await loadEventSupplements(db, hotelIds, stay.checkIn, stay.checkOut);
  // Index supplements by hotel once so each row is O(1) instead of filtering the whole list per row.
  const supplementsByHotel = new Map<string, EventSupplement[]>();
  for (const s of eventSupplements) {
    const bucket = supplementsByHotel.get(s.hotelId);
    if (bucket) bucket.push(s); else supplementsByHotel.set(s.hotelId, [s]);
  }
  const offers = rows
    .filter(r => fitsOccupancy(r, stay.roomOccupancies))
    .filter(r => {
      const e = evaluateContract(rulesFor.get(r.contract_id) ?? [], nationalities);
      eligibilityOf.set(r.rate_plan_id, e);
      return e.eligible;   // ineligible contracts never compete and are never shown
    })
    .filter(r => stayRestriction(r.nights[0], stay.checkIn, stay.checkOut, r.contract_max_stay_nights) === null)
    .flatMap(r => {
      const candidate = toCandidate(r);
      const perRoom = r.nights.map(n => roomNets(n.occ, stay.roomOccupancies));
      if (perRoom.some(x => x === null)) return [];   // an occupancy the contract does not price is not sold
      const offer = bestOffer(specialOffers.get(r.hotel_id) ?? [], r.room_id, stay.checkIn, stay.checkOut, today);
      
      // S1-352: Calculate compulsory event supplements per night (added to total in priceCandidate, outside the
      // ×rooms multiplier, NOT SPO-discounted — the offer only touches the room net).
      const suppForHotel = supplementsByHotel.get(r.hotel_id) ?? [];
      const occs = stay.roomOccupancies.map(o => ({ adults: o.adults, childAges: o.childAges ?? [] }));
      const supplementPerNight = calculateNightlySupplements(
        r.nights.map(n => ({ date: n.date, netPrice: n.price })),
        suppForHotel,
        occs,
        r.board_name
      ).map(s => parseMinor(s, r.minor_units));

      // The offer lowers the net of the nights inside its stay window, before markup / platform fee.
      const chain = (v: string | number, date: string) => {
        const net = offer ? applyOfferToNet(parseMinor(v, r.minor_units), date, offer) : parseMinor(v, r.minor_units);
        return r.source === "distribution_rule"
          ? formatMinor(priceMarketplaceChain(net, r.platform_margin_percent, r.buyer_markup_percent, r.minor_units).saleMinor, r.minor_units)
          : formatMinor(net, r.minor_units);
      };

      const byRoom = perRoom.some(x => Array.isArray(x));
      candidate.nights = r.nights.map((n, i) => {
        if (byRoom && perRoom[i]) {
          return { date: n.date, netPrice: chain(n.price, n.date), roomNetPrices: perRoom[i].map((v: number) => chain(v, n.date)) };
        }
        return { date: n.date, netPrice: chain(n.price, n.date) };
      });
      candidate.nightSupplementMinor = supplementPerNight;
      if (r.source === "distribution_rule") candidate.markup = { type: "percent", value: "0" };
      if (offer) candidate.specialOffer = { id: offer.id, type: offer.type, pct: Number(offer.pct) };

      return [priceCandidate(candidate, occupancy, stay.checkIn, stay.checkOut, stay.rooms, fxComparison, nationalities)];
    });
  return { offers, eligibilityOf };
}

/** Cheapest sellable total of one set of winners, in the winner's own currency. */
export function cheapestTotal(winners: PricedOffer[], rows: CandidateRow[]): { minTotal: string | null; currency: string | null } {
  const best = winners[0];
  if (!best) return { minTotal: null, currency: null };
  const digits = rows.find(r => r.rate_plan_id === best.ratePlanId)!.minor_units;
  return { minTotal: formatMinor(best.totalMinor, digits), currency: best.currency };
}

export interface DateOption {
  checkIn: string; checkOut: string; nights: number;
  minTotal: string | null; currency: string | null; offerCount: number;
}

export interface FlexInput {
  requested: DateOption;
  flexDays: number;
  today: string;
  pricing: Omit<OffersInput, "rulesFor" | "stay" | "specialOffers" | "today"> & { stay: Omit<OffersInput["stay"], "checkIn" | "checkOut"> };
  loadShift: (checkIn: string, checkOut: string) => Promise<{ rows: CandidateRow[]; rulesFor: Map<string, NationalityRule[]>; specialOffers: Map<string, SpecialOffer[]> }>;
  /** Lowercased body.location; shifts answer the same filtered question as the requested dates. */
  locationQuery?: string;
  db: { query: PoolClient["query"] };
  /** Pre-loaded window-wide event supplements (loaded once in the search handler, reused for every shift). */
  eventSupplements?: EventSupplement[];
}

/**
 * Every arrival date from -flexDays to +flexDays that keeps the same number of nights.
 * Arrivals before `today` are dropped; a date with no sellable offer stays in the list with offerCount 0.
 */
export async function flexDateOptions(input: FlexInput): Promise<DateOption[]> {
  const nights = input.requested.nights;
  const shifts: string[] = [];
  for (let d = -input.flexDays; d <= input.flexDays; d++) {
    const checkIn = addDays(input.requested.checkIn, d);
    if (checkIn >= input.today) shifts.push(checkIn);
  }
  return Promise.all(shifts.map(async checkIn => {
    const checkOut = addDays(checkIn, nights);
    if (checkIn === input.requested.checkIn) return input.requested;   // the requested dates are never re-priced
    const { rows, rulesFor, specialOffers } = await input.loadShift(checkIn, checkOut);
    const { offers } = await offersFromRows(rows, { ...input.pricing, stay: { ...input.pricing.stay, checkIn, checkOut }, rulesFor, specialOffers, today: input.today, eventSupplements: input.eventSupplements }, input.db);
    const winners = locationWinners(chooseWinners(offers), new Map(rows.map(r => [r.rate_plan_id, r])), input.locationQuery);
    return { checkIn, checkOut, nights, offerCount: winners.length, ...cheapestTotal(winners, rows) };
  }));
}
