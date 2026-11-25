// S4-011: pure hotel-name scoring. No I/O, no supplier calls.
//
// Names are folded to ASCII lowercase (Turkish İ/ı, ş, ğ, ç, ö, ü included) and generic words
// ("hotel", "otel", "the") are dropped, so "RİXOS PREMIUM BELEK HOTEL" and "Rixos Premium Belek"
// reach the same token set. The score weights name overlap (0.8) over a city match (0.2):
//   ≥ MATCH_AUTO_THRESHOLD   → matched automatically
//   ≥ MATCH_REVIEW_THRESHOLD → operator review queue
//   below                    → unmatched (not sellable)
// A supplier code (GIATA/JP) that hits a hotel bypasses scoring entirely.

export const MATCH_AUTO_THRESHOLD = 0.9;
export const MATCH_REVIEW_THRESHOLD = 0.6;

const NAME_WEIGHT = 0.8;
const CITY_WEIGHT = 0.2;

const FOLD: Record<string, string> = {
  "İ": "i", "I": "i", "ı": "i", "Ş": "s", "ş": "s", "Ğ": "g", "ğ": "g",
  "Ç": "c", "ç": "c", "Ö": "o", "ö": "o", "Ü": "u", "ü": "u"
};
const GENERIC = new Set(["hotel", "hoteli", "otel", "oteli", "the", "and"]);

/** ASCII-folded lowercase words; generic hotel words removed. */
export function hotelTokens(value: string): string[] {
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[İIıŞşĞğÇçÖöÜü]/g, ch => FOLD[ch] ?? ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(word => word.length > 1 && !GENERIC.has(word));
}

/** First word of the location; "Belek, Antalya" and "BELEK" both give "belek". */
export function cityKey(location: string): string {
  return hotelTokens(location)[0] ?? "";
}

export interface HotelRef { name: string; location: string }
export interface MatchScore { score: number; cityMatch: boolean; tokens: number }

export function scoreHotelMatch(a: HotelRef, b: HotelRef): MatchScore {
  const left = new Set(hotelTokens(a.name));
  const right = new Set(hotelTokens(b.name));
  const shared = [...left].filter(token => right.has(token)).length;
  const union = new Set([...left, ...right]).size;
  const overlap = union === 0 ? 0 : shared / union;
  const cityMatch = cityKey(a.location) !== "" && cityKey(a.location) === cityKey(b.location);
  const score = Math.round((NAME_WEIGHT * overlap + (cityMatch ? CITY_WEIGHT : 0)) * 1000) / 1000;
  return { score: Math.min(1, score), cityMatch, tokens: union };
}

export type MatchStatus = "matched" | "pending" | "unmatched";

export function decideMatch(input: { score: number; codeMatch: boolean }): MatchStatus {
  if (input.codeMatch) return "matched";
  if (input.score >= MATCH_AUTO_THRESHOLD) return "matched";
  if (input.score >= MATCH_REVIEW_THRESHOLD) return "pending";
  return "unmatched";
}
