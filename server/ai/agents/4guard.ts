// 4GUARD: allotment and credit guard. Detection is read-only. Every proposed change is queued for a human.
import type { Db } from "../store";
import { recordOwnerNotification } from "../owner-notify";

export const GUARD_LIMITS = {
  /** Alert when remaining allotment on a stay date drops below this number of rooms. */
  allotmentRemaining: 3,
  /** Alert when open credit exposure reaches this percentage of the configured limit. */
  creditUsagePercent: 80,
  /** Only future stay dates inside this horizon are inspected. */
  horizonDays: 30,
} as const;

export interface GuardScope { agencyId: string | null }

interface BreachBase {
  dedupeKey: string;
  agencyId: string;
  severity: "critical";
}

export interface AllotmentBreach extends BreachBase {
  kind: "allotment_low";
  hotelId: string;
  hotelName: string;
  roomId: string;
  roomName: string;
  ratePlanId: string;
  stayDate: string;
  remaining: number;
  threshold: number;
}

export interface CreditBreach extends BreachBase {
  kind: "credit_over_threshold";
  agencyName: string;
  agencyType: string;
  exposureEur: number;
  limitEur: number;
  usagePercent: number;
}

export type GuardBreach = AllotmentBreach | CreditBreach;

export function guardSummary(breach: GuardBreach): string {
  if (breach.kind === "allotment_low") {
    return `Allotment low: ${breach.hotelName} / ${breach.roomName} on ${breach.stayDate} has ${breach.remaining} left (threshold ${breach.threshold}).`;
  }
  return `Credit ${breach.usagePercent}% used: ${breach.agencyName} has ${breach.exposureEur.toFixed(2)} EUR of ${breach.limitEur.toFixed(2)} EUR limit.`;
}

const number = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Breaches visible in one scope. A DMC scope includes its own hotels and its sub-agencies, never another DMC. */
export async function detectGuardBreaches(db: Db, scope: GuardScope): Promise<GuardBreach[]> {
  const allotmentRows = (await db.query(
    `SELECT i.rate_plan_id, i.stay_date::text AS stay_date, (i.allotment - i.reserved) AS remaining,
            h.id AS hotel_id, h.name AS hotel_name, r.id AS room_id, r.name AS room_name,
            owner.id AS agency_id
       FROM inventory_daily i
       JOIN rate_plans rp ON rp.id = i.rate_plan_id
       JOIN rooms r ON r.id = rp.room_id
       JOIN hotels h ON h.id = r.hotel_id
       JOIN agencies owner ON owner.id = h.owner_agency_id
      WHERE i.stay_date >= CURRENT_DATE AND i.stay_date <= CURRENT_DATE + ($3::int)
        AND (i.allotment - i.reserved) < $1
        AND ($2::uuid IS NULL OR owner.id = $2 OR owner.parent_agency_id = $2)
      ORDER BY remaining, i.stay_date, i.rate_plan_id`,
    [GUARD_LIMITS.allotmentRemaining, scope.agencyId, GUARD_LIMITS.horizonDays],
  )).rows;

  const creditRows = (await db.query(
    `SELECT a.id AS agency_id, a.name AS agency_name, a.type AS agency_type,
            a.credit_limit_eur::text AS credit_limit_eur,
            COALESCE(SUM(COALESCE(s.payment_amount * s.payment_eur_per_unit,
              CASE WHEN b.currency = 'EUR' THEN b.total ELSE 0 END)), 0)::text AS exposure_eur
       FROM agencies a
       LEFT JOIN bookings b ON b.agency_id = a.id AND b.status IN ('pending', 'approved')
       LEFT JOIN booking_price_snapshots s ON s.booking_id = b.id
      WHERE a.credit_limit_eur IS NOT NULL
        AND ($1::uuid IS NULL OR a.id = $1 OR a.parent_agency_id = $1)
      GROUP BY a.id, a.name, a.type, a.credit_limit_eur
     HAVING COALESCE(SUM(COALESCE(s.payment_amount * s.payment_eur_per_unit,
              CASE WHEN b.currency = 'EUR' THEN b.total ELSE 0 END)), 0)
            > a.credit_limit_eur * ($2::numeric / 100)
      ORDER BY a.id`,
    [scope.agencyId, GUARD_LIMITS.creditUsagePercent],
  )).rows;

  const allotment: AllotmentBreach[] = allotmentRows.map(row => ({
    kind: "allotment_low",
    dedupeKey: `allotment:${String(row.rate_plan_id)}:${String(row.stay_date)}`,
    agencyId: String(row.agency_id),
    hotelId: String(row.hotel_id),
    hotelName: String(row.hotel_name),
    roomId: String(row.room_id),
    roomName: String(row.room_name),
    ratePlanId: String(row.rate_plan_id),
    stayDate: String(row.stay_date),
    remaining: number(row.remaining),
    threshold: GUARD_LIMITS.allotmentRemaining,
    severity: "critical",
  }));

  const credit: CreditBreach[] = creditRows.map(row => {
    const exposureEur = number(row.exposure_eur);
    const limitEur = number(row.credit_limit_eur);
    return {
      kind: "credit_over_threshold",
      dedupeKey: `credit:${String(row.agency_id)}`,
      agencyId: String(row.agency_id),
      agencyName: String(row.agency_name),
      agencyType: String(row.agency_type),
      exposureEur,
      limitEur,
      usagePercent: limitEur > 0 ? Math.round((exposureEur / limitEur) * 100) : 100,
      severity: "critical",
    };
  });

  return [...allotment, ...credit];
}

export type GuardNotifier = (db: Db, eventKey: string, summary: string, now: Date) => Promise<unknown>;

/** Panel + e-mail through the owner notification rules (notify.ts classifies "alert" as instant). */
const notifyOwner: GuardNotifier = (db, eventKey, summary, now) =>
  recordOwnerNotification(db, eventKey, { kind: "alert", function: "operations" }, summary, now);

/** One alert per breach per UTC day. Duplicate checks are guarded by the unique key on the alerts table. */
export async function raiseGuardAlerts(
  db: Db,
  scope: GuardScope,
  options: { now?: Date; notify?: GuardNotifier } = {},
): Promise<{ breaches: GuardBreach[]; alerts: string[] }> {
  const now = options.now ?? new Date();
  const notify = options.notify ?? notifyOwner;
  const day = now.toISOString().slice(0, 10);
  const breaches = await detectGuardBreaches(db, scope);
  const alerts: string[] = [];

  for (const breach of breaches) {
    const inserted = (await db.query(
      `INSERT INTO ai_guard_alerts(dedupe_key, dedupe_day, kind, agency_id, detail, created_at)
       VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (dedupe_key, dedupe_day) DO NOTHING RETURNING id`,
      [breach.dedupeKey, day, breach.kind, breach.agencyId, JSON.stringify(breach), now.toISOString()],
    )).rows[0];
    if (!inserted) continue;
    await notify(db, `guard:${breach.dedupeKey}:${day}`, guardSummary(breach), now);
    alerts.push(breach.dedupeKey);
  }

  return { breaches, alerts };
}

/** Platform scope always runs. A tenant runs only when it is a DMC whose package includes hotel or finance. */
export async function guardAvailable(db: Db, agencyId: string | null): Promise<boolean> {
  if (agencyId === null) return true;
  const row = (await db.query(
    `SELECT a.type,
            COALESCE((SELECT bool_or(pm.enabled) FROM package_modules pm
                       WHERE pm.package_id = a.package_id AND pm.module IN ('hotel', 'finance')), false) AS allowed
       FROM agencies a WHERE a.id = $1`,
    [agencyId],
  )).rows[0];
  return row?.type === "master" && row.allowed === true;
}
