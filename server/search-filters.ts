// SEARCH-F1 (#729) — filter values for the search result panel (search spec §3.3).
// Every value is read from stored data. A value that is not stored stays null; it is never guessed.
// Facets are counted over the whole result set, not over the current page.
import { convertMinor, formatMinor } from "./pricing";

/** Turkish-folded, trimmed, single-spaced lower case: the key used to match labels. */
function norm(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i").replace(/İ/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ç/g, "c").replace(/ö/g, "o").replace(/ü/g, "u")
    .toLowerCase().trim().replace(/\s+/g, " ").replace(/\s*&\s*/g, " and ");
}

const BOARD_ALIASES: Record<string, string> = Object.create(null);
for (const [code, labels] of Object.entries({
  RO: ["ro", "room only", "sadece oda", "no meals", "only room"],
  BB: ["bb", "bed and breakfast", "bed & breakfast", "oda kahvalti", "breakfast included", "kahvalti dahil"],
  HB: ["hb", "half board", "yarim pansiyon", "half pension"],
  FB: ["fb", "full board", "tam pansiyon", "full pension"],
  AI: ["ai", "all inclusive", "all-inclusive", "her sey dahil", "her sey dahil (ai)", "hersey dahil"],
  UAI: ["uai", "ultra all inclusive", "ultra her sey dahil", "ultra her sey dahil (uai)"]
})) for (const label of labels) BOARD_ALIASES[norm(label)] = code;

const AMENITY_ALIASES: Record<string, string> = Object.create(null);
for (const [key, labels] of Object.entries({
  airconditioning: ["air conditioning", "air-conditioned", "klima", "klimali"],
  bar: ["bar", "lobby bar", "pool bar"],
  beach: ["beach", "plaj", "ozel plaj", "private beach", "beach access"],
  fitness: ["gym", "fitness", "fitness center", "spor salonu"],
  kidsclub: ["kids club", "kidsclub", "children's club", "cocuk kulubu"],
  parking: ["parking", "free parking", "otopark", "ucretsiz otopark", "park yeri", "valet"],
  petsallowed: ["pets allowed", "pet friendly", "evcil hayvan kabul"],
  pool: ["pool", "havuz", "acik havuz", "kapali havuz", "outdoor pool", "indoor pool", "yuzme havuzu"],
  restaurant: ["restaurant", "restoran", "a la carte", "ala carte"],
  spa: ["spa", "spa center", "wellness", "wellness center"],
  waterpark: ["aquapark", "aqua park", "water park", "waterpark", "su parki"],
  wifi: ["wifi", "wi-fi", "wireless", "free wifi", "ucretsiz wifi", "internet", "kablosuz internet"]
})) for (const label of labels) AMENITY_ALIASES[norm(label)] = key;

export function boardCode(label: unknown): string | null {
  return typeof label === "string" && label.trim() ? BOARD_ALIASES[norm(label)] ?? null : null;
}

/** "5*", "4 yıldız", "5EST" → 5. Anything else is null: an unreadable category is not a guess. */
export function starOf(category: unknown): number | null {
  if (typeof category !== "string") return null;
  const m = /^\s*([1-5])(?=\s*(?:[*.]|yildiz|star|est\b)|$)/.exec(norm(category));
  return m ? Number(m[1]) : null;
}

/** Stored amenity texts → known filter keys, sorted and de-duplicated. Unknown text is dropped. */
export function amenityKeys(stored: unknown): string[] | null {
  if (!Array.isArray(stored) || stored.length === 0) return null;
  const keys = new Set<string>();
  for (const entry of stored) {
    const text = typeof entry === "string" ? entry
      : entry && typeof entry === "object" ? (entry as any).key ?? (entry as any).name ?? (entry as any).label : null;
    if (typeof text !== "string") continue;
    const key = AMENITY_ALIASES[norm(text)];
    if (key) keys.add(key);
  }
  return [...keys].sort();
}

function calendarDay(date: string, addDays: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d! + addDays));
  return t.toISOString().slice(0, 10);
}

export type OfferFilters = {
  boardCode: string | null;
  star: number | null;
  starLabel: string | null;
  amenities: string[] | null;
  freeCancellation: boolean | null;
  freeCancelUntil: string | null;
  prepaymentRequired: boolean | null;
  prepayBy: string | null;
  propertyType: string | null;
  brand: string | null;
};

/** Filter values of one offer. Dates are the destination's local wall clock, no offset (092 convention). */
export function offerFilters(input: { board: unknown; category: unknown; amenities: unknown; cancellationPolicy: unknown;
                                        paymentTerms: unknown; checkIn: string }): OfferFilters {
  const policy = input.cancellationPolicy && typeof input.cancellationPolicy === "object" && !Array.isArray(input.cancellationPolicy)
    ? input.cancellationPolicy as { freeUntilDays?: unknown } : null;
  const freeDays = policy && typeof policy.freeUntilDays === "number" && Number.isInteger(policy.freeUntilDays) && policy.freeUntilDays >= 0
    ? policy.freeUntilDays : null;
  const terms = input.paymentTerms && typeof input.paymentTerms === "object"
    ? input.paymentTerms as { dueDaysBeforeCheckIn?: unknown } : null;
  const dueDays = terms && typeof terms.dueDaysBeforeCheckIn === "number" && Number.isInteger(terms.dueDaysBeforeCheckIn) && terms.dueDaysBeforeCheckIn >= 0
    ? terms.dueDaysBeforeCheckIn : null;
  return {
    boardCode: boardCode(input.board),
    star: starOf(input.category),
    starLabel: typeof input.category === "string" && input.category.trim() ? input.category.trim() : null,
    amenities: amenityKeys(input.amenities),
    freeCancellation: freeDays === null ? null : freeDays > 0,
    freeCancelUntil: freeDays === null ? null : calendarDay(input.checkIn, -freeDays) + "T00:00:00",
    prepaymentRequired: dueDays === null ? null : true,
    prepayBy: dueDays === null ? null : calendarDay(input.checkIn, -dueDays),
    propertyType: null,
    brand: null
  };
}

type FacetEntry = OfferFilters & { hotelKey: string; boardLabel: string | null; totalMinor: number; digits: number; eurPerUnit: string };
export type SearchFacets = {
  resultCount: number;
  price: { min: string; max: string; currency: "EUR" } | null;
  board: { code: string | null; label: string; count: number }[];
  star: { value: number; count: number }[];
  starUnknown: number;
  amenities: { key: string; count: number }[];
  freeCancellation: { yes: number; no: number; unknown: number };
  prepayment: { yes: number; no: number; unknown: number };
  propertyType: { value: string; count: number }[];
  brand: { value: string; count: number }[];
};

/** Adds one hotel to a value bucket: a hotel counts once per facet value even with several room options. */
function bump<K>(bucket: Map<K, Set<string>>, key: K, hotelKey: string) {
  const hotels = bucket.get(key) ?? new Set<string>();
  hotels.add(hotelKey);
  bucket.set(key, hotels);
}

/** Counts over the whole result set. S1.32 §5/S1-357: facet counts are HOTELS, not room options. */
export function searchFacets(entries: FacetEntry[]): SearchFacets {
  const boards = new Map<string, { code: string | null; label: string; hotels: Set<string> }>();
  const stars = new Map<number, Set<string>>();
  const amenities = new Map<string, Set<string>>();
  const propertyTypes = new Map<string, Set<string>>();
  const brands = new Map<string, Set<string>>();
  const freeYes = new Set<string>(), freeNo = new Set<string>(), freeUnknown = new Set<string>();
  const prepayYes = new Set<string>(), prepayNo = new Set<string>(), prepayUnknown = new Set<string>();
  const starUnknown = new Set<string>();
  const hotelKeys = new Set<string>();
  const hotelMin = new Map<string, number>();
  for (const e of entries) {
    hotelKeys.add(e.hotelKey);
    const key = e.boardCode ?? (e.boardLabel ? norm(e.boardLabel) : null);
    if (key) {
      const bucket = boards.get(key) ?? { code: e.boardCode, label: e.boardLabel ?? e.boardCode ?? key, hotels: new Set<string>() };
      bucket.hotels.add(e.hotelKey);
      boards.set(key, bucket);
    }
    if (e.star === null) starUnknown.add(e.hotelKey); else bump(stars, e.star, e.hotelKey);
    for (const key of e.amenities ?? []) bump(amenities, key, e.hotelKey);
    if (e.freeCancellation === null) freeUnknown.add(e.hotelKey); else (e.freeCancellation ? freeYes : freeNo).add(e.hotelKey);
    if (e.prepaymentRequired === null) prepayUnknown.add(e.hotelKey); else (e.prepaymentRequired ? prepayYes : prepayNo).add(e.hotelKey);
    if (e.propertyType) bump(propertyTypes, e.propertyType, e.hotelKey);
    if (e.brand) bump(brands, e.brand, e.hotelKey);
    const eur = convertMinor(e.totalMinor, e.digits, e.eurPerUnit, 2, 1);
    const current = hotelMin.get(e.hotelKey);
    if (current === undefined || eur < current) hotelMin.set(e.hotelKey, eur);
  }
  const boardList = [...boards.values()]
    .map(b => ({ code: b.code, label: b.label, count: b.hotels.size }))
    .sort((a, b) => b.count - a.count || (a.code ?? "~").localeCompare(b.code ?? "~") || a.label.localeCompare(b.label));
  const byValue = (m: Map<string, Set<string>>) => [...m.entries()]
    .map(([value, hotels]) => ({ value, count: hotels.size }))
    .sort((a, b) => a.value.localeCompare(b.value));
  const amounts = [...hotelMin.values()];
  return {
    resultCount: hotelKeys.size,
    price: amounts.length ? { min: formatMinor(Math.min(...amounts), 2), max: formatMinor(Math.max(...amounts), 2), currency: "EUR" } : null,
    board: boardList,
    star: [...stars.entries()].sort((a, b) => b[0] - a[0]).map(([value, hotels]) => ({ value, count: hotels.size })),
    starUnknown: starUnknown.size,
    amenities: byValue(amenities).map(({ value, count }) => ({ key: value, count })),
    freeCancellation: { yes: freeYes.size, no: freeNo.size, unknown: freeUnknown.size },
    prepayment: { yes: prepayYes.size, no: prepayNo.size, unknown: prepayUnknown.size },
    propertyType: byValue(propertyTypes),
    brand: byValue(brands)
  };
}
