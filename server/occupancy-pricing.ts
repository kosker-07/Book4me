// Occupancy prices from contracts (e.g. Excel price lists). Every value is the TOTAL room price per night for that
// occupancy — checked against real price lists: "2 ADL + 1 CHD" equals the double price when the child stays free.
// A requested room occupancy must match one key exactly (adults, number of children, each child's age in range);
// otherwise the rate plan is not sold for that occupancy. We never fall back to the double price.
export interface ParsedOccupancy { adults: number; children: number; ranges: [number, number][] }
export type OccupancyPrices = Record<string, number>;

const ADULT_KEYS: Record<string, number> = {
  sgl: 1, pax1: 1, single_room: 1, dbl: 2, pax2: 2, double_room: 2, twin_room: 2,
  dbl_exb: 3, pax3: 3, triple_room: 3, pax4: 4, quad_room: 4, four_adults: 4, pax5: 5,
};

/** "child_2_adl_1_chd_2_11_99" → 2 adults + 1 child aged 2–11.99; several child ranges may follow the count.
 *  A price list's own label keeps its words ("2_adults_1_child_00_12_99"), so that form parses too. Labels
 *  are stored as a 24-character slug, which can cut the last two hundredths to one digit ("_9" for "_99");
 *  ages are whole years, so the cut range end still answers the same ages. */
export function parseOccupancyKey(key: string): ParsedOccupancy | null {
  if (key in ADULT_KEYS) return { adults: ADULT_KEYS[key]!, children: 0, ranges: [] };
  const adultsOnly = /^(\d+)_adults?$/.exec(key);
  if (adultsOnly) { const adults = Number(adultsOnly[1]); return adults >= 1 && adults <= 9 ? { adults, children: 0, ranges: [] } : null; }
  const m = /^child_(\d)_?adl?_(\d)_chd((?:_\d{1,2}_\d{1,2}_\d{1,2})+)$/.exec(key)
    ?? /^(\d+)_adults?_(\d+)_child(?:ren)?((?:_\d{1,2}_\d{1,2}_\d{1,2})+)$/.exec(key);
  if (!m) return null;
  const adults = Number(m[1]), children = Number(m[2]);
  const ranges: [number, number][] = [...m[3]!.matchAll(/_(\d{1,2})_(\d{1,2})_(\d{1,2})/g)]
    .map(r => [Number(r[1]), Number(r[2]) + Number(r[3]) / (r[3]!.length === 2 ? 100 : 10)]);
  if (adults < 1 || children < 1 || (ranges.length !== 1 && ranges.length !== children) || ranges.some(([a, b]) => a > b)) return null;
  return { adults, children, ranges };
}

/** Each child must take its own range (one shared range when only one is given); ages are whole years. */
function agesFit(ages: number[], ranges: [number, number][]): boolean {
  if (ranges.length === 1) return ages.every(a => a >= ranges[0]![0] && a <= ranges[0]![1]);
  const left = [...ranges].sort((x, y) => x[1] - y[1] || x[0] - y[0]);
  for (const age of [...ages].sort((a, b) => a - b)) {
    const i = left.findIndex(([lo, hi]) => age >= lo && age <= hi);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

/** Room price for one room's occupancy, or null when the contract does not price it. */
export function priceForOccupancy(table: OccupancyPrices | null | undefined, adults: number, childAges: number[]): number | null {
  if (!table) return null;
  const valid = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
  if (!childAges.length) {
    for (const [k, v] of Object.entries(table)) { const p = parseOccupancyKey(k); if (p && p.children === 0 && p.adults === adults && valid(v) !== null) return v; }
    if (adults === 2 && valid(table.pp_dbl) !== null) return Math.round(table.pp_dbl! * 2 * 100) / 100;
    return null;
  }
  for (const [k, v] of Object.entries(table)) {
    const p = parseOccupancyKey(k);
    if (p && p.adults === adults && p.children === childAges.length && valid(v) !== null && agesFit(childAges, p.ranges)) return v;
  }
  return null;
}

/** Combination table for a nightly base price: base × coefficient, rounded half-up to the currency's minor
 *  unit (`digits` comes from the rate plan's currency). Coefficients are supplied by the caller on every write
 *  (they are never stored). */
export function combinationPrices(baseMinor: number, coefficients: Record<string, number>, digits: number): { prices: OccupancyPrices; unknown: string[] } {
  const prices: OccupancyPrices = {};
  const unknown: string[] = [];
  for (const [key, coefficient] of Object.entries(coefficients)) {
    if (!parseOccupancyKey(key)) { unknown.push(key); continue; }
    prices[key] = Math.round(baseMinor * coefficient) / 10 ** digits;
  }
  return { prices, unknown };
}
