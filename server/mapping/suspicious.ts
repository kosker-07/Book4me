// S4-014: pure suspicious-match detection. No I/O, no supplier calls.
//
// Two signals mark a mapping as suspicious:
//   - the same external code (GIATA/JP) points at more than one hotel;
//   - the supplier quote deviates from our own price by more than PRICE_DEVIATION_LIMIT.
// The detector returns what it found; the caller stores it as an alert.

/** A quote more than 50% away from our price is treated as suspicious. */
export const PRICE_DEVIATION_LIMIT = 0.5;

export interface CodedMapping {
  supplierHotelId: string;
  hotelId: string;
  giataCode?: string | null;
  jpCode?: string | null;
}

export interface CodeCollision {
  code: string;
  hotels: string[];
  supplierHotelIds: string[];
}

/** Codes shared by two or more distinct hotels, sorted for a stable report. */
export function findCodeCollisions(rows: CodedMapping[]): CodeCollision[] {
  const byCode = new Map<string, { hotels: Set<string>; suppliers: Set<string> }>();
  for (const row of rows) {
    for (const code of [row.giataCode, row.jpCode]) {
      if (!code) continue;
      const entry = byCode.get(code) ?? { hotels: new Set<string>(), suppliers: new Set<string>() };
      entry.hotels.add(row.hotelId);
      entry.suppliers.add(row.supplierHotelId);
      byCode.set(code, entry);
    }
  }
  return [...byCode.entries()]
    .filter(([, entry]) => entry.hotels.size > 1)
    .map(([code, entry]) => ({ code, hotels: [...entry.hotels].sort(), supplierHotelIds: [...entry.suppliers].sort() }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** Signed relative distance from our price; 0 when both sides are equal. */
export function deviationRatio(benchmarkPrice: number, quotedPrice: number): number {
  if (!(benchmarkPrice > 0)) return 0;
  return Number((Math.abs(quotedPrice - benchmarkPrice) / benchmarkPrice).toFixed(4));
}

/** True when the supplier quote is far enough from our price to need an operator look. */
export function isExtremeDeviation(benchmarkPrice: number, quotedPrice: number): boolean {
  if (!(benchmarkPrice > 0) || !(quotedPrice > 0)) return false;
  return deviationRatio(benchmarkPrice, quotedPrice) > PRICE_DEVIATION_LIMIT;
}
