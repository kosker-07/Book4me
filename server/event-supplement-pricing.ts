// S1-352: Event supplement helpers
import { CandidateNight, parseMinor, formatMinor } from "./pricing";
import { PoolClient } from "pg";

export interface EventSupplement {
  id: string;
  hotelId: string;
  name: string;
  eventDate: string;
  eventDateTo: string | null;
  isCompulsory: boolean;
  adultPrice: number;
  childPrices: Record<string, number>; // age band -> price
  boardBasis: string[];
}

/** Child age band key format: "min_age_max_age" (e.g., "0_5", "6_11", "12_17") */
function getChildPrice(childPrices: Record<string, number>, age: number): number {
  for (const [band, price] of Object.entries(childPrices)) {
    const [min, max] = band.split("_").map(Number);
    if (age >= min && age <= max) return price;
  }
  return 0;
}

/** Calculate total supplement for a room's occupants */
export function roomSupplementTotal(
  supp: EventSupplement,
  adults: number,
  childAges: number[],
  board: string
): number {
  if (supp.boardBasis.length > 0 && !supp.boardBasis.includes(board)) return 0;
  let total = supp.adultPrice * adults;
  for (const age of childAges) {
    total += getChildPrice(supp.childPrices, age);
  }
  return total;
}

/** Load compulsory event supplements for given hotels and date range.
 * Prices are converted to minor units (e.g., cents for EUR) for consistent arithmetic. */
export async function loadEventSupplements(
  db: { query: PoolClient["query"] },
  hotelIds: string[],
  checkIn: string,
  checkOut: string
): Promise<EventSupplement[]> {
  if (!hotelIds.length) return [];
  const rows = await db.query(
    `SELECT id, hotel_id AS "hotelId", name, event_date::text AS "eventDate",
            event_date_to::text AS "eventDateTo", is_compulsory AS "isCompulsory",
            round(adult_price * 100)::int AS "adultPrice", child_prices AS "childPrices",
            board_basis AS "boardBasis"
       FROM event_supplements
      WHERE hotel_id = ANY($1::uuid[])
        AND is_compulsory = true
        AND event_date <= $3::date
        AND (event_date_to IS NULL OR event_date_to >= $2::date)
      ORDER BY event_date, name`,
    [hotelIds, checkIn, checkOut]
  );
  // Convert child_prices JSONB from major to minor units
  const supplements = rows.rows as EventSupplement[];
  for (const s of supplements) {
    const childPricesMinor: Record<string, number> = {};
    for (const [band, price] of Object.entries(s.childPrices)) {
      childPricesMinor[band] = Math.round(Number(price) * 100);
    }
    s.childPrices = childPricesMinor;
  }
  return supplements;
}

/** Generate array of night dates for a stay */
export function stayNights(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  const end = new Date(`${checkOut}T00:00:00Z`).getTime();
  for (let t = new Date(`${checkIn}T00:00:00Z`).getTime(); t < end; t += 86400000)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Calculate event supplement total for a booking's stay */
export function calculateEventSupplementTotal(
  supplements: EventSupplement[],
  checkIn: string,
  checkOut: string,
  roomOccupancies: { adults: number; childAges: number[] }[],
  board: string
): { total: number; details: Array<{ supplementId: string; name: string; amount: number }> } {
  const stayDates = stayNights(checkIn, checkOut);
  let total = 0;
  const details: Array<{ supplementId: string; name: string; amount: number }> = [];

  for (const supp of supplements) {
    let suppTotal = 0;
    for (const date of stayDates) {
      const eventStart = supp.eventDate;
      const eventEnd = supp.eventDateTo ?? supp.eventDate;
      if (date >= eventStart && date <= eventEnd) {
        for (const occ of roomOccupancies) {
          suppTotal += roomSupplementTotal(supp, occ.adults, occ.childAges, board);
        }
      }
    }
    if (suppTotal > 0) {
      total += suppTotal;
      details.push({ supplementId: supp.id, name: supp.name, amount: suppTotal });
    }
  }

  return { total, details };
}

/** Add event supplement prices to CandidateNight arrays (applied to net before markup) */
export function applyEventSupplementsToNights(
  nights: CandidateNight[],
  supplements: EventSupplement[],
  roomOccupancies: { adults: number; childAges: number[] }[],
  board: string
): CandidateNight[] {
  return nights.map(night => {
    let suppTotalMinor = 0;
    for (const supp of supplements) {
      const eventStart = supp.eventDate;
      const eventEnd = supp.eventDateTo ?? supp.eventDate;
      if (night.date >= eventStart && night.date <= eventEnd) {
        for (const occ of roomOccupancies) {
          suppTotalMinor += roomSupplementTotal(supp, occ.adults, occ.childAges, board);
        }
      }
    }
    const netMinor = parseMinor(night.netPrice, 2) + suppTotalMinor;
    return {
      ...night,
      netPrice: formatMinor(netMinor, 2)
    };
  });
}
