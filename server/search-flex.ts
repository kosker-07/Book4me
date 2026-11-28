// Search spec §3.2 / SRCH-3.2-flex: optional flexDays window on POST /api/agency/searches.
// The requested dates price exactly as before; every shift -N..+N with the same number of nights goes through
// this same row -> offer chain, so eligibility, min/release/max stay and markup cannot drift between dates.
import { priceForOccupancy, OccupancyPrices } from "./occupancy-pricing";
import { Candidate, chooseWinners, equivalenceKey, formatMinor, marketplaceChainFor, MarketplaceChainFn, parseMinor, priceCandidate, PricedOffer } from "./pricing";
import { ContractEligibility, evaluateContract, NationalityRule } from "./eligibility";
import { applyOfferToNet, bestOffer, SpecialOffer } from "./special-offer-pricing";
import { nightsBetween } from "./validation";

export interface CandidateRow {
  rate_plan_id: string; board_name: string; currency: string; minor_units: number;
  cancellation_policy: unknown; payment_terms: unknown; sales_conditions: unknown;
  contract_id: string; contract_max_stay_nights: number | null;
  room_id: string; room_name: string; room_key: string; max_adults: number; max_children: number;
  hotel_id: string; hotel_name: string; hotel_group_key: string | null; location: string; category: string | null;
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
}

/** Rows -> sellable offers. Used by the requested dates and by every flexed date. */
export function offersFromRows(rows: CandidateRow[], input: OffersInput): { offers: PricedOffer[]; eligibilityOf: Map<string, ContractEligibility> } {
  const { stay, occupancy, nationalities, fxComparison, rulesFor, specialOffers, today } = input;
  const eligibilityOf = new Map<string, ContractEligibility>();
  // A rate plan can be delivered by several contracts (contract_rate_plans), which repeats its rows with a
  // different contract and margin set. The equivalence key and the marketplace chain depend on the rate plan
  // alone, so both are computed once per rate_plan_id (SEARCH-PERF-1).
  const keyByRatePlan = new Map<string, string>();
  const chainByRatePlan = new Map<string, MarketplaceChainFn>();
  const keyFor = (c: Candidate) => {
    let k = keyByRatePlan.get(c.ratePlanId);
    if (k === undefined) {
      k = equivalenceKey(c, occupancy, stay.checkIn, stay.checkOut, stay.rooms, nationalities);
      keyByRatePlan.set(c.ratePlanId, k);
    }
    return k;
  };
  const chainFor = (r: CandidateRow) => {
    let f = chainByRatePlan.get(r.rate_plan_id);
    if (!f) { f = marketplaceChainFor(r.platform_margin_percent, r.buyer_markup_percent); chainByRatePlan.set(r.rate_plan_id, f); }
    return f;
  };
  // Eligibility depends only on (contract rules, nationalities), so one evaluation serves every rate plan of
  // the contract. Five rate plans over three contracts: three calls, not five.
  const eligibilityByContract = new Map<string, ContractEligibility>();
  const contractEligibility = (contractId: string) => {
    let e = eligibilityByContract.get(contractId);
    if (!e) { e = evaluateContract(rulesFor.get(contractId) ?? [], nationalities); eligibilityByContract.set(contractId, e); }
    return e;
  };
  const offers = rows
    .filter(r => fitsOccupancy(r, stay.roomOccupancies))
    .filter(r => {
      const e = contractEligibility(r.contract_id);
      eligibilityOf.set(r.rate_plan_id, e);
      return e.eligible;   // ineligible contracts never compete and are never shown
    })
    .filter(r => stayRestriction(r.nights[0], stay.checkIn, stay.checkOut, r.contract_max_stay_nights) === null)
    .flatMap(r => {
      const candidate = toCandidate(r);
      const perRoom = r.nights.map(n => roomNets(n.occ, stay.roomOccupancies));
      if (perRoom.some(x => x === null)) return [];   // an occupancy the contract does not price is not sold
      const offer = bestOffer(specialOffers.get(r.hotel_id) ?? [], r.room_id, stay.checkIn, stay.checkOut, today);
      const distributionChain = r.source === "distribution_rule" ? chainFor(r) : null;
      // The offer lowers the net of the nights inside its stay window, before markup / platform fee.
      const chain = (v: string | number, date: string) => {
        const net = offer ? applyOfferToNet(parseMinor(v, r.minor_units), date, offer) : parseMinor(v, r.minor_units);
        return distributionChain
          ? formatMinor(distributionChain(net, r.minor_units).saleMinor, r.minor_units)
          : formatMinor(net, r.minor_units);
      };
      candidate.nights = r.nights.map((n, i) => ({
        date: n.date, netPrice: chain(n.price, n.date),
        ...(perRoom[i] ? { roomNetPrices: perRoom[i]!.map(v => chain(v, n.date)) } : {})
      }));
      if (r.source === "distribution_rule") candidate.markup = { type: "percent", value: "0" };
      if (offer) candidate.specialOffer = { id: offer.id, type: offer.type, pct: Number(offer.pct) };
      return [priceCandidate(candidate, occupancy, stay.checkIn, stay.checkOut, stay.rooms, fxComparison, nationalities, keyFor(candidate))];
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
    const { offers } = offersFromRows(rows, { ...input.pricing, stay: { ...input.pricing.stay, checkIn, checkOut }, rulesFor, specialOffers, today: input.today });
    const winners = locationWinners(chooseWinners(offers), new Map(rows.map(r => [r.rate_plan_id, r])), input.locationQuery);
    return { checkIn, checkOut, nights, offerCount: winners.length, ...cheapestTotal(winners, rows) };
  }));
}
