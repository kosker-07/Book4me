// Occupancy prices from contracts (e.g. Excel price lists). Every value is the TOTAL room price per night for that
// occupancy — checked against real price lists: "2 ADL + 1 CHD" equals the double price when the child stays free.
// A requested room occupancy must match one key exactly (adults, number of children, each child's age in range);
// otherwise the rate plan is not sold for that occupancy. We never fall back to the double price.
export interface ParsedOccupancy { adults: number; children: number; ranges: [number, number][]; infants?: number }
export type OccupancyPrices = Record<string, number>;
export type OccupancyCapacity = { maxChildren: number; maxInfants?: number };

/** Convert a literal Excel label only when every child/infant age band is explicit. */
export function contractOccupancyKey(label: string): string | null {
  const normalized = label.normalize("NFKC").toUpperCase().replace(/[–—−]/g, "-")
    // The Serenity worksheet uses both 03-11,99 and 03-11-99 in parenthesized age bands.
    .replace(/(\(\s*\d{1,2}\s*-\s*\d{1,2})-99(?=\s*\))/g, "$1,99").trim();
  // A numeric child count is interpreted only when the source supplies its age bands.
  const shorthand = /^(\d{1,2})\s*\+\s*(\d{1,2})(\s*\(.*)$/.exec(normalized);
  const expanded = shorthand ? `${shorthand[1]} ADL + ${shorthand[2]} CHD ${shorthand[3]}` : normalized;
  const [lead, ...pieces] = expanded.split(/\s*\+\s*/);
  if (!lead || !pieces.length) return null;
  const adult = /^(\d{1,2})\s*(?:ADL|AD|ADULTS?)$/.exec(lead);
  const adults = adult ? Number(adult[1]) : /^(?:SGL|SNG|SINGLE)$/.test(lead) ? 1 : /^(?:DBL|DOUBLE)$/.test(lead) ? 2 : 0;
  if (adults < 1 || adults > 14) return null;
  const groups: { count: number; infant: boolean; bands: [number, number][] }[] = [];
  for (const piece of pieces) {
    const typed = /^(\d{1,2})\s*(CHD|CHILD(?:REN)?|INF(?:ANTS?)?)\b(.*)$/.exec(piece);
    if (!typed) return null;
    const count = Number(typed[1]), tail = typed[3]!.trim();
    if (count < 1 || count > 10) return null;
    const bounds = /(\d{1,2}(?:[.,]\d{1,2})?)\s*-\s*(\d{1,2}(?:[.,]\d{1,2})?)/g;
    const bands = [...tail.matchAll(bounds)].map(m => [Number(m[1]!.replace(",", ".")), Number(m[2]!.replace(",", "."))] as [number, number]);
    if (tail.replace(bounds, "").replace(/\b(?:AGE|AGES|YEARS?|YRS?)\b/g, "").replace(/[()\[\]\/,;\s]/g, "")) return null;
    if (bands.some(([lo, hi]) => lo > hi || Math.ceil(lo) > Math.floor(hi))) return null;
    groups.push({ count, infant: typed[2]!.startsWith("INF"), bands });
  }
  // Some sheets put one range for each named group at the end of the label.
  const trailing = groups.at(-1)!.bands;
  if (groups.length > 1 && trailing.length === groups.length && groups.slice(0, -1).every(g => g.bands.length === 0))
    groups.forEach((g, i) => { g.bands = [trailing[i]!]; });
  if (groups.some(g => g.bands.length !== 1 && g.bands.length !== g.count)) return null;
  const children = groups.reduce((n, g) => n + g.count, 0);
  const infants = groups.reduce((n, g) => n + (g.infant ? g.count : 0), 0);
  if (children > 10) return null;
  const encode = ([lo, hi]: [number, number]) => `${Math.ceil(lo)}_${hi.toFixed(2).replace(".", "_")}`;
  const ranges = groups.flatMap(g => g.bands.length === 1 ? Array(g.count).fill(encode(g.bands[0]!)) as string[] : g.bands.map(encode));
  return `contract_child_${adults}_adl_${children}_chd_${ranges.join("_")}${infants ? `_inf_${infants}` : ""}`;
}


const ADULT_KEYS: Record<string, number> = { sgl: 1, pax1: 1, dbl: 2, pax2: 2, dbl_exb: 3, pax3: 3, pax4: 4, pax5: 5 };

/** "child_2_adl_1_chd_2_11_99" → 2 adults + 1 child aged 2–11.99; several child ranges may follow the count. */
export function parseOccupancyKey(key: string): ParsedOccupancy | null {
  if (key in ADULT_KEYS) return { adults: ADULT_KEYS[key]!, children: 0, ranges: [] };
  const pax = /^pax([6-9]|1[0-4])$/.exec(key);
  if (pax) return { adults: Number(pax[1]), children: 0, ranges: [] };
  const m = /^(?:contract_)?child_(\d{1,2})_?adl?_(\d{1,2})_chd((?:_\d{1,2}_\d{1,2}_\d{2})+)(?:_inf_(\d{1,2}))?$/.exec(key);
  if (!m) return null;
  const adults = Number(m[1]), children = Number(m[2]);
  const ranges: [number, number][] = [...m[3]!.matchAll(/_(\d{1,2})_(\d{1,2})_(\d{2})/g)].map(r => [Number(r[1]), Number(r[2]) + Number(r[3]) / 100]);
  if (adults < 1 || children < 1 || (ranges.length !== 1 && ranges.length !== children) || ranges.some(([a, b]) => a > b)) return null;
  const infants = m[4] === undefined ? 0 : Number(m[4]);
  if (infants < 0 || infants > children) return null;
  return { adults, children, ranges, ...(infants ? { infants } : {}) };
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
export function priceForOccupancy(table: OccupancyPrices | null | undefined, adults: number, childAges: number[], capacity?: OccupancyCapacity): number | null {
  if (!table) return null;
  const valid = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
  if (!childAges.length) {
    for (const [k, v] of Object.entries(table)) { const p = parseOccupancyKey(k); if (p && p.children === 0 && p.adults === adults && valid(v) !== null) return v; }
    if (adults === 2 && valid(table.pp_dbl) !== null) return Math.round(table.pp_dbl! * 2 * 100) / 100;
    return null;
  }
  const explicitPrices = new Set<number>();
  let legacyPrice: number | null = null;
  for (const [k, v] of Object.entries(table)) {
    const p = parseOccupancyKey(k);
    if (!p || p.adults !== adults || p.children !== childAges.length || valid(v) === null) continue;
    const infants = p.infants ?? 0;
    if (capacity && (infants > (capacity.maxInfants ?? 0) || p.children - infants > capacity.maxChildren)) continue;
    if (!agesFit(childAges, p.ranges)) continue;
    if (k.startsWith("contract_")) explicitPrices.add(v);
    else if (legacyPrice === null) legacyPrice = v;
  }
  // Existing legacy keys keep their ordering. Explicit Excel matches must agree on a price.
  if (explicitPrices.size > 1) return null;
  return explicitPrices.size === 1 ? explicitPrices.values().next().value! : legacyPrice;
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
