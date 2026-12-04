// TOUR-1 (S1.29 §1, S1-300..302): tour product shape and validation.
//
// A tour is loaded by its owner: the owner comes from the session, never from the request body
// (S1.26). Prices, child bands and cancellation terms belong to the loader (S1.23 principle).
// Validation is fail-closed and returns the field map the form and the Excel importer both use.
import type { PoolClient } from "pg";
import { pool, withTransaction } from "./db";
import { audit, httpError, isPlatformWide } from "./http";
import { PERMISSION_SQL, fromRow } from "./permissions";

export const TOUR_KINDS = ["half_day", "full_day", "multi_day"] as const;
export type TourKind = (typeof TOUR_KINDS)[number];
export const MAX_TOURS_PER_IMPORT = 500;

export interface ChildBand { minAge: number; maxAge: number; price: number }
export interface TourPeriodInput { from: string; to: string; currency: string; adult: number; infant: number; childBands: ChildBand[] }
export interface TourPickupInput { hotelId: string | null; region: string | null; time: string }
export interface TourCancellationInput { daysBefore: number; feePercent: number }
export interface TourInput {
  name: string; region: string; kind: TourKind; durationMinutes: number;
  operatingDays: number[]; startTime: string | null; languages: string[];
  included: string; excluded: string; minPax: number; maxPax: number;
  privateTour: boolean; specialOffer: boolean; belowMinFeePercent: number;
  periods: TourPeriodInput[]; pickups: TourPickupInput[]; cancellation: TourCancellationInput[];
}
export type FieldErrors = Record<string, string>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : typeof v === "string" && /^-?\d+$/.test(v.trim()) ? Number(v.trim()) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const isDate = (v: string) => {
  if (!DATE_RE.test(v)) return false;
  const date = new Date(v + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v;
};

/** True when the caller's DMC may use Tour at all: contract scope, package, role template, toggle, user row. */
export async function tourAllowed(agencyId: string | null, role: string, userId: string | null): Promise<boolean> {
  if (!agencyId) return false;
  const row = (await pool.query(PERMISSION_SQL, [agencyId, role, userId, ["tour"]])).rows[0];
  return row ? fromRow(row as any) : false;
}

/** Validates one tour body. Missing or out-of-range values land in `fields` and nothing is written. */
export function parseTourInput(body: any): { value?: TourInput; fields: FieldErrors } {
  const fields: FieldErrors = {};
  const src = body && typeof body === "object" ? body : {};
  const name = text(src.name), region = text(src.region), kind = text(src.kind) || "half_day";
  if (!name) fields.name = "Required";
  else if (name.length > 200) fields.name = "At most 200 characters";
  if (!region) fields.region = "Required";
  else if (region.length > 120) fields.region = "At most 120 characters";
  if (!(TOUR_KINDS as readonly string[]).includes(kind)) fields.kind = "One of " + TOUR_KINDS.join(", ");

  const durationMinutes = int(src.durationMinutes);
  if (durationMinutes === null || durationMinutes <= 0) fields.durationMinutes = "A positive whole number of minutes";
  else if (durationMinutes > 10_080) fields.durationMinutes = "At most 10080 (7 days)";

  const startTime = text(src.startTime) || null;
  if (startTime && !TIME_RE.test(startTime)) fields.startTime = "HH:MM";

  let operatingDays: number[] = [1, 2, 3, 4, 5, 6, 7];
  if (src.operatingDays !== undefined) {
    const days: (number | null)[] = Array.isArray(src.operatingDays) ? src.operatingDays.map((v: unknown) => int(v)) : [];
    if (!days.length || days.some((d) => d === null || d < 1 || d > 7)) fields.operatingDays = "Days 1..7";
    else operatingDays = [...new Set(days as number[])].sort((a, b) => a - b);
  }

  const languages = Array.isArray(src.languages) ? src.languages.map((l: unknown) => text(l).toUpperCase()).filter(Boolean) : [];
  if (languages.length > 10 || languages.some((l: string) => !/^[A-Z]{2,3}$/.test(l))) fields.languages = "Up to 10 ISO language codes";

  const minPax = int(src.minPax ?? 1), maxPax = int(src.maxPax ?? 50);
  if (minPax === null || minPax < 1) fields.minPax = "At least 1";
  if (maxPax === null || maxPax < 1 || maxPax > 500) fields.maxPax = "1..500";
  else if (minPax !== null && maxPax < minPax) fields.maxPax = "Not below minPax";

  const belowMinFeePercent = num(src.belowMinFeePercent ?? 0);
  if (belowMinFeePercent === null || belowMinFeePercent < 0 || belowMinFeePercent > 100)
    fields.belowMinFeePercent = "0..100";

  const rawPeriods = Array.isArray(src.periods) ? src.periods : [];
  const periods: TourPeriodInput[] = [];
  if (!rawPeriods.length) fields.periods = "At least one price period";
  else if (rawPeriods.length > 50) fields.periods = "At most 50 periods";
  rawPeriods.slice(0, 50).forEach((p: any, i: number) => {
    const from = text(p?.from), to = text(p?.to), currency = text(p?.currency).toUpperCase();
    const adult = num(p?.adult), infant = num(p?.infant ?? 0);
    const key = `periods[${i}]`;
    if (!isDate(from)) fields[key + ".from"] = "YYYY-MM-DD";
    if (!isDate(to)) fields[key + ".to"] = "YYYY-MM-DD";
    if (isDate(from) && isDate(to) && to < from) fields[key + ".to"] = "Not before the start";
    if (!CURRENCY_RE.test(currency)) fields[key + ".currency"] = "ISO currency";
    if (adult === null || adult < 0) fields[key + ".adult"] = "Zero or more";
    if (infant === null || infant < 0) fields[key + ".infant"] = "Zero or more";
    const bands: ChildBand[] = [];
    for (const [j, b] of (Array.isArray(p?.childBands) ? p.childBands : []).entries()) {
      const minAge = int(b?.minAge), maxAge = int(b?.maxAge), price = num(b?.price);
      if (minAge === null || minAge < 0 || maxAge === null || maxAge > 17 || maxAge < minAge)
        fields[`${key}.childBands[${j}]`] = "Ages 0..17, maxAge >= minAge";
      else if (price === null || price < 0) fields[`${key}.childBands[${j}]`] = "Price zero or more";
      else bands.push({ minAge, maxAge, price });
    }
    periods.push({ from, to, currency, adult: adult ?? 0, infant: infant ?? 0, childBands: bands });
  });

  const pickups: TourPickupInput[] = [];
  for (const [i, p] of (Array.isArray(src.pickups) ? src.pickups : []).entries()) {
    const hotelId = text(p?.hotelId) || null, pickupRegion = text(p?.region) || null, time = text(p?.time);
    const key = `pickups[${i}]`;
    if (!hotelId && !pickupRegion) fields[key] = "A hotel or a region";
    else if (hotelId && pickupRegion) fields[key] = "A hotel or a region, not both";
    else if (hotelId && !UUID_RE.test(hotelId)) fields[key + ".hotelId"] = "A hotel id";
    if (!TIME_RE.test(time)) fields[key + ".time"] = "HH:MM";
    if (!fields[key] && !fields[key + ".time"]) pickups.push({ hotelId, region: hotelId ? null : pickupRegion, time });
  }

  const cancellation: TourCancellationInput[] = [];
  for (const [i, c] of (Array.isArray(src.cancellation) ? src.cancellation : []).entries()) {
    const daysBefore = int(c?.daysBefore), feePercent = num(c?.feePercent);
    const key = `cancellation[${i}]`;
    if (daysBefore === null || daysBefore < 0 || daysBefore > 365) fields[key + ".daysBefore"] = "0..365";
    else if (feePercent === null || feePercent < 0 || feePercent > 100) fields[key + ".feePercent"] = "0..100";
    else cancellation.push({ daysBefore, feePercent });
  }
  const distinctDays = new Set(cancellation.map((c) => c.daysBefore));
  if (distinctDays.size !== cancellation.length) fields.cancellation = "One term per day count";

  if (Object.keys(fields).length) return { fields };
  return {
    fields, value: {
      name, region, kind: kind as TourKind, durationMinutes: durationMinutes!, operatingDays, startTime,
      languages, included: text(src.included).slice(0, 4000), excluded: text(src.excluded).slice(0, 4000),
      minPax: minPax!, maxPax: maxPax!, privateTour: src.privateTour === true, specialOffer: src.specialOffer === true,
      belowMinFeePercent: belowMinFeePercent!, periods, pickups, cancellation
    }
  };
}

/** Writes one tour with its periods, pick-ups and cancellation terms inside the given client. */
export async function insertTour(client: PoolClient, ownerAgencyId: string, input: TourInput, actorId: string): Promise<string> {
  const { rows } = await client.query(
    `INSERT INTO tours(owner_agency_id,name,region,kind,duration_minutes,operating_days,start_time,languages,
                       included,excluded,min_pax,max_pax,private_tour,special_offer,below_min_fee_percent)
     VALUES($1,$2,$3,$4,$5,$6::int[],$7::time,$8::text[],$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
    [ownerAgencyId, input.name, input.region, input.kind, input.durationMinutes, input.operatingDays, input.startTime,
     input.languages, input.included, input.excluded, input.minPax, input.maxPax, input.privateTour, input.specialOffer,
     input.belowMinFeePercent]
  );
  const id = rows[0].id as string;
  await writeChildren(client, id, input);
  await audit(client, actorId, ownerAgencyId, "tour.created", "tour", id, { after: await tourJson(client, id) });
  return id;
}

/** Writes one tour in its own transaction; the single-tour form route uses this. */
export function createTour(ownerAgencyId: string, input: TourInput, actorId: string): Promise<string> {
  return withTransaction((client) => insertTour(client, ownerAgencyId, input, actorId), ownerAgencyId);
}

/** Replaces one tour and its children in one transaction, auditing the before and after shapes. */
export async function updateTour(ownerAgencyId: string, tourId: string, input: TourInput, actorId: string): Promise<void> {
  await withTransaction(async (client) => {
    const before = await tourJson(client, tourId);
    const { rowCount } = await client.query(
      `UPDATE tours SET name=$3, region=$4, kind=$5, duration_minutes=$6, operating_days=$7::int[], start_time=$8::time,
              languages=$9::text[], included=$10, excluded=$11, min_pax=$12, max_pax=$13, private_tour=$14,
              special_offer=$15, below_min_fee_percent=$16, updated_at=now()
        WHERE id=$1 AND owner_agency_id=$2`,
      [tourId, ownerAgencyId, input.name, input.region, input.kind, input.durationMinutes, input.operatingDays,
       input.startTime, input.languages, input.included, input.excluded, input.minPax, input.maxPax,
       input.privateTour, input.specialOffer, input.belowMinFeePercent]
    );
    if (!rowCount) throw httpError(404, "NOT_FOUND");
    await client.query("DELETE FROM tour_periods WHERE tour_id=$1", [tourId]);
    await client.query("DELETE FROM tour_pickups WHERE tour_id=$1", [tourId]);
    await client.query("DELETE FROM tour_cancellation_terms WHERE tour_id=$1", [tourId]);
    await writeChildren(client, tourId, input);
    await audit(client, actorId, ownerAgencyId, "tour.updated", "tour", tourId, { before, after: await tourJson(client, tourId) });
  }, ownerAgencyId);
}

async function writeChildren(client: PoolClient, tourId: string, input: TourInput) {
  for (const p of input.periods) {
    await client.query(
      `INSERT INTO tour_periods(tour_id,from_date,to_date,currency,adult_price,infant_price,child_bands)
       VALUES($1,$2::date,$3::date,$4,$5,$6,$7::jsonb)`,
      [tourId, p.from, p.to, p.currency, p.adult, p.infant, JSON.stringify(p.childBands)]
    );
  }
  for (const p of input.pickups) {
    await client.query("INSERT INTO tour_pickups(tour_id,hotel_id,region,pickup_time) VALUES($1,$2,$3,$4::time)",
      [tourId, p.hotelId, p.region, p.time]);
  }
  for (const c of input.cancellation) {
    await client.query("INSERT INTO tour_cancellation_terms(tour_id,days_before,fee_percent) VALUES($1,$2,$3)",
      [tourId, c.daysBefore, c.feePercent]);
  }
}

type Db = { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> };

export async function tourJson(db: Db, id: string) {
  const { rows } = await db.query(
    `SELECT t.id, t.owner_agency_id, t.name, t.region, t.kind, t.duration_minutes, t.operating_days, t.start_time,
            t.languages, t.included, t.excluded, t.min_pax, t.max_pax, t.private_tour, t.special_offer,
            t.below_min_fee_percent, t.sale_open, t.active, t.created_at, t.updated_at,
            COALESCE((SELECT json_agg(json_build_object('from', p.from_date, 'to', p.to_date, 'currency', p.currency,
                       'adult', p.adult_price, 'infant', p.infant_price, 'childBands', p.child_bands) ORDER BY p.from_date)
                      FROM tour_periods p WHERE p.tour_id = t.id), '[]'::json) AS periods,
            COALESCE((SELECT json_agg(json_build_object('hotelId', k.hotel_id, 'region', k.region,
                       'time', to_char(k.pickup_time,'HH24:MI')) ORDER BY k.pickup_time)
                      FROM tour_pickups k WHERE k.tour_id = t.id), '[]'::json) AS pickups,
            COALESCE((SELECT json_agg(json_build_object('daysBefore', c.days_before, 'feePercent', c.fee_percent) ORDER BY c.days_before)
                      FROM tour_cancellation_terms c WHERE c.tour_id = t.id), '[]'::json) AS cancellation
       FROM tours t WHERE t.id = $1`,
    [id]
  );
  return rows[0] ?? null;
}

/** Reads one tour the caller may see. A platform-wide caller sees every tour; a DMC only its own. */
export async function visibleTour(req: { auth?: { role: string; agencyId: string | null } }, id: string) {
  if (!UUID_RE.test(id)) throw httpError(404, "NOT_FOUND");
  const tour = await tourJson(pool, id);
  if (!tour) throw httpError(404, "NOT_FOUND");
  if (!isPlatformWide(req.auth!.role as any) && tour.owner_agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
  return tour;
}
