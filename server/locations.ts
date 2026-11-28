// LOC1 (Arama §3.1): location lookup for the search autocomplete. Read-only over hotels: every distinct
// hotels.location of a searchable hotel is a city, every searchable hotel is a hotel result. There is no
// separate cities/regions table yet, so "region" stays in the contract but no rows are produced.
// Scope follows /api/agency/searches: a sub_agency only sees hotels that effective_agency_sales gives it.
import type { PoolClient } from "pg";

export type LocationType = "city" | "region" | "hotel";
export interface LocationItem { type: LocationType; id: string; label: string; parent: string | null; rank: number }

export const LOCATION_LIMIT = 20;
export const LOCATION_MIN_QUERY = 2;

/** Lower case without diacritics, folding the Turkish dotless ı too: "Kadıköy" meets "kadikoy". */
export const foldLocationText = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/ı/g, "i");

/** Trimmed query, or null when it is shorter than LOCATION_MIN_QUERY characters. */
export function normalizeLocationQuery(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= LOCATION_MIN_QUERY ? trimmed : null;
}

// Structural filters shared with LOAD_CANDIDATES_SQL in app.ts: a suggestion must be a hotel that could
// produce a search candidate at all. Dates and allotment cannot be checked here (autocomplete has no
// stay), so search still applies them; a contract that is date-valid for the chosen stay is a search concern.
const SEARCHABLE_HOTEL_JOINS = `
  JOIN rate_plans rp ON rp.id = s.rate_plan_id AND rp.active
  JOIN contract_rate_plans crp ON crp.rate_plan_id = rp.id
  JOIN hotel_contracts hc ON hc.id = crp.contract_id AND hc.status = 'active'
  JOIN rooms r ON r.id = rp.room_id AND r.active
  JOIN hotels h ON h.id = r.hotel_id AND h.status = 'active'
  JOIN agencies oa ON oa.id = h.owner_agency_id AND oa.active`;

const SUB_AGENCY_SCOPE_SQL = `SELECT DISTINCT h.id, h.name, h.location
  FROM effective_agency_sales($1) s
  ${SEARCHABLE_HOTEL_JOINS}
  WHERE s.active`;

const ALL_HOTELS_SQL = `SELECT DISTINCT h.id, h.name, h.location
  FROM hotels h
  JOIN rooms r ON r.hotel_id = h.id AND r.active
  JOIN rate_plans rp ON rp.room_id = r.id AND rp.active
  JOIN contract_rate_plans crp ON crp.rate_plan_id = rp.id
  JOIN hotel_contracts hc ON hc.id = crp.contract_id AND hc.status = 'active'
  JOIN agencies oa ON oa.id = h.owner_agency_id AND oa.active
  WHERE h.status = 'active'`;

/** Prefix matches first, then contains; ties broken by label, then id, so the list is stable. */
const byRankAndLabel = (a: LocationItem, b: LocationItem) =>
  a.rank - b.rank || a.label.localeCompare(b.label, "tr") || a.id.localeCompare(b.id);

/**
 * @param scope agency id for a sub_agency, null for a system_admin (all hotels).
 * @returns at most `limit` locations of the hotels the scope can search.
 */
export async function searchLocations(
  db: { query: PoolClient["query"] }, scope: string | null, q: string, limit = LOCATION_LIMIT
): Promise<Omit<LocationItem, "rank">[]> {
  const needle = foldLocationText(q);
  if (!needle) return [];
  const rows = scope === null
    ? (await db.query(ALL_HOTELS_SQL)).rows
    : (await db.query(SUB_AGENCY_SCOPE_SQL, [scope])).rows;

  const cities = new Map<string, LocationItem>();
  const hotels: LocationItem[] = [];
  for (const row of rows) {
    const name = String(row.name ?? "").trim();
    const location = String(row.location ?? "").trim();
    const hotelNeedle = foldLocationText(name);
    if (hotelNeedle.includes(needle)) {
      hotels.push({ type: "hotel", id: String(row.id), label: name, parent: location || null,
                    rank: hotelNeedle.startsWith(needle) ? 1 : 3 });
    }
    // A city is only listed when its own name matches: typing a hotel name must not drag in its city.
    const cityNeedle = foldLocationText(location);
    if (location && cityNeedle.includes(needle) && !cities.has(cityNeedle)) {
      cities.set(cityNeedle, { type: "city", id: `city:${cityNeedle}`, label: location, parent: null,
                               rank: cityNeedle.startsWith(needle) ? 0 : 2 });
    }
  }
  return [...cities.values(), ...hotels].sort(byRankAndLabel).slice(0, limit)
    .map(({ rank: _rank, ...item }) => item);
}
