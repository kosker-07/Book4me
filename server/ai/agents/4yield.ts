// AG7 4YIELD: same-hotel price benchmark plus margin/discount proposals.
// Read-only by design: every price change leaves the agent as an approval-queue item.
import type { Db } from "../store";
import { formatMinor, nightlySellMinor, parseMinor, platformFeeMinor } from "../../pricing";

export const YIELD_LIMITS = {
  /** Only suggest a change when it is at least this large. */
  minSuggestionPercent: 5,
  /** Default forward window when the caller does not name dates. */
  horizonDays: 30,
} as const;

export interface YieldScope { agencyId: string | null }
export interface YieldFilters { hotelId?: string | undefined; from?: string | undefined; to?: string | undefined }
export interface YieldPosition {
  agencyId: string; agencyName: string; price: number; rank: number;
  markupType: string; markupValue: number; isScope: boolean;
}
export interface YieldBenchmark {
  hotelId: string; hotelName: string; roomId: string; roomName: string;
  ratePlanId: string; stayDate: string; currency: string; bestPrice: number;
  /** Platform scope: every publication. DMC scope: only the DMC's own position. */
  positions: YieldPosition[];
}
export interface YieldSuggestion {
  kind: "discount";
  agencyId: string; agencyName: string; hotelId: string; hotelName: string;
  ratePlanId: string; stayDate: string; currentPrice: number; targetPrice: number;
  changePercent: number;
  /** Alternative to the discount, computed from the DMC's own cost: set the markup to this value. */
  margin: { type: "percent" | "fixed"; current: number; target: number };
  reason: string;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/** Nightly sell price: net + markup + the operator fee that applies to this buyer. */
export function sellPrice(
  net: number | string, markupType: string, markupValue: number | string,
  platformFeePercent: number | string, minorUnits = 2,
): number {
  if (markupType !== "percent" && markupType !== "fixed") throw new Error("INVALID_MARKUP_TYPE");
  const netMinor = parseMinor(net, minorUnits);
  const sellMinor = nightlySellMinor(netMinor, { type: markupType, value: markupValue }, minorUnits)
    + platformFeeMinor(netMinor, platformFeePercent, minorUnits);
  return Number(formatMinor(sellMinor, minorUnits));
}

interface YieldRow {
  agencyId: string; agencyName: string; hotelId: string; hotelName: string;
  roomId: string; roomName: string; ratePlanId: string; stayDate: string;
  currency: string; minorUnits: number; netMinor: number; feeMinor: number;
  markupType: "percent" | "fixed"; markupValue: number; priceMinor: number;
}

/** A DMC compares only hotels it loaded (at least one active publication). NULL = the platform operator.
 *  The operator fee belongs to the selling agency's parent, and only when that parent owns the hotel. */
const BENCHMARK_SQL = `WITH loaded AS (
    SELECT DISTINCT s.hotel_id
      FROM agency_hotel_sales s
     WHERE s.active
       AND ($1::uuid IS NULL OR s.agency_id = $1)
  )
  SELECT s.agency_id, s.hotel_id, s.rate_plan_id, s.markup_type,
         s.markup_value::text AS markup_value,
         seller.name AS agency_name, h.name AS hotel_name,
         r.id AS room_id, r.name AS room_name,
         d.stay_date::text AS stay_date, d.price::text AS net_price, rp.currency,
         cur.minor_units,
         CASE WHEN h.owner_agency_id = seller.parent_agency_id
              THEN coalesce(parent.platform_fee_percent, 0)::text ELSE '0'::text END AS platform_fee_percent
    FROM agency_hotel_sales s
    JOIN loaded ld ON ld.hotel_id = s.hotel_id
    JOIN agencies seller ON seller.id = s.agency_id AND seller.active
    LEFT JOIN agencies parent ON parent.id = seller.parent_agency_id AND parent.active
    JOIN hotels h ON h.id = s.hotel_id AND h.status = 'active'
    JOIN rate_plans rp ON rp.id = s.rate_plan_id AND rp.active
    JOIN rooms r ON r.id = rp.room_id AND r.active AND r.hotel_id = s.hotel_id
    JOIN currencies cur ON cur.code = rp.currency AND cur.active
    JOIN inventory_daily d ON d.rate_plan_id = s.rate_plan_id
      AND d.stay_date >= coalesce($2::date, current_date)
      AND d.stay_date < coalesce($3::date, current_date + 30)
   WHERE s.active
     AND ($4::uuid IS NULL OR s.hotel_id = $4)
   ORDER BY d.stay_date, h.id, rp.id, d.price`;

async function loadRows(db: Db, scope: YieldScope, filters: YieldFilters): Promise<YieldRow[]> {
  const result = await db.query(BENCHMARK_SQL, [
    scope.agencyId, filters.from ?? null, filters.to ?? null, filters.hotelId ?? null,
  ]);
  return (result.rows as Record<string, unknown>[]).map(row => {
    const minorUnits = Number(row.minor_units);
    const netMinor = parseMinor(String(row.net_price), minorUnits);
    const type = String(row.markup_type);
    if (type !== "percent" && type !== "fixed") throw new Error("INVALID_MARKUP_TYPE");
    const feeMinor = platformFeeMinor(netMinor, String(row.platform_fee_percent), minorUnits);
    return {
      agencyId: String(row.agency_id), agencyName: String(row.agency_name),
      hotelId: String(row.hotel_id), hotelName: String(row.hotel_name),
      roomId: String(row.room_id), roomName: String(row.room_name),
      ratePlanId: String(row.rate_plan_id), stayDate: String(row.stay_date),
      currency: String(row.currency).trim(), minorUnits, netMinor, feeMinor,
      markupType: type, markupValue: Number(row.markup_value),
      priceMinor: nightlySellMinor(netMinor, { type, value: String(row.markup_value) }, minorUnits) + feeMinor,
    };
  });
}

function groupRows(rows: YieldRow[]): YieldRow[][] {
  const groups = new Map<string, YieldRow[]>();
  for (const row of rows) {
    const key = `${row.ratePlanId}|${row.stayDate}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** 11 Nov owner rule: a DMC sees its own rank and the best price, never another seller's identity or price. */
export async function benchmarkHotelPrices(db: Db, scope: YieldScope, filters: YieldFilters = {}): Promise<YieldBenchmark[]> {
  const benchmarks: YieldBenchmark[] = [];
  for (const rows of groupRows(await loadRows(db, scope, filters))) {
    rows.sort((a, b) => a.priceMinor - b.priceMinor || a.agencyName.localeCompare(b.agencyName));
    const bestMinor = rows[0]!.priceMinor;
    const positions = rows.map(row => ({
      agencyId: row.agencyId, agencyName: row.agencyName,
      price: Number(formatMinor(row.priceMinor, row.minorUnits)),
      rank: 1 + rows.filter(other => other.priceMinor < row.priceMinor).length,
      markupType: row.markupType, markupValue: row.markupValue,
      isScope: scope.agencyId !== null && row.agencyId === scope.agencyId,
    }));
    if (scope.agencyId !== null && !positions.some(position => position.isScope)) continue;
    benchmarks.push({
      hotelId: rows[0]!.hotelId, hotelName: rows[0]!.hotelName,
      roomId: rows[0]!.roomId, roomName: rows[0]!.roomName,
      ratePlanId: rows[0]!.ratePlanId, stayDate: rows[0]!.stayDate,
      currency: rows[0]!.currency,
      bestPrice: Number(formatMinor(bestMinor, rows[0]!.minorUnits)),
      positions: scope.agencyId === null ? positions : positions.filter(position => position.isScope),
    });
  }
  return benchmarks;
}

/** The markup that reaches the target price without touching the operator fee. NULL when even a zero
 *  markup cannot reach it, so the suggestion would be impossible. */
function targetMarkup(row: YieldRow, targetMinor: number): number | null {
  if (row.markupType === "percent") {
    if (row.netMinor <= 0) return null;
    const value = ((targetMinor - row.feeMinor) / row.netMinor) * 100 - 100;
    return value < 0 ? null : round3(value);
  }
  const value = targetMinor - row.netMinor - row.feeMinor;
  return value < 0 ? null : Number(formatMinor(value, row.minorUnits));
}

/** A DMC may only act on its own rank and the best price (11 Nov). The margin route uses the DMC's own
 *  net price, never a competitor's price: both routes land on the best price that the DMC may see. */
export async function suggestYieldChanges(db: Db, scope: YieldScope): Promise<YieldSuggestion[]> {
  if (scope.agencyId === null) return [];
  const suggestions: YieldSuggestion[] = [];
  for (const rows of groupRows(await loadRows(db, scope, {}))) {
    const own = rows.find(row => row.agencyId === scope.agencyId);
    if (!own) continue;
    const bestMinor = Math.min(...rows.map(row => row.priceMinor));
    if (own.priceMinor <= bestMinor) continue;
    const changePercent = round2(((own.priceMinor - bestMinor) / own.priceMinor) * 100);
    if (changePercent < YIELD_LIMITS.minSuggestionPercent) continue;
    const target = targetMarkup(own, bestMinor);
    if (target === null) continue;
    suggestions.push({
      kind: "discount", agencyId: own.agencyId, agencyName: own.agencyName,
      hotelId: own.hotelId, hotelName: own.hotelName,
      ratePlanId: own.ratePlanId, stayDate: own.stayDate,
      currentPrice: Number(formatMinor(own.priceMinor, own.minorUnits)),
      targetPrice: Number(formatMinor(bestMinor, own.minorUnits)),
      changePercent,
      margin: { type: own.markupType, current: own.markupValue, target },
      reason: `Rank ${1 + rows.filter(row => row.priceMinor < own.priceMinor).length}: ${changePercent}% above the same-hotel best price`,
    });
  }
  return suggestions;
}

/** The operator grants 4YIELD per DMC; the DMC package must also include the hotel module. */
const AVAILABLE_SQL = `SELECT a.type,
         EXISTS (SELECT 1 FROM package_modules pm
                  WHERE pm.package_id = a.package_id AND pm.module = 'hotel' AND pm.enabled) AS allowed,
         EXISTS (SELECT 1 FROM ai_agent_grants g
                  WHERE g.agent_id = '4yield' AND g.tenant_id = a.id) AS granted
    FROM agencies a
   WHERE a.id = $1 AND a.active`;

export async function yieldAvailable(db: Db, agencyId: string | null): Promise<boolean> {
  if (agencyId === null) return true;
  const rows = (await db.query(AVAILABLE_SQL, [agencyId])).rows as Record<string, unknown>[];
  if (!rows.length) return false;
  const row = rows[0]!;
  return row.type === "master" && row.allowed === true && row.granted === true;
}
