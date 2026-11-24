// Receivables ageing (S1-094). Read-only over the append-only ledger, no new tables: a receivable is the net debit
// a party still owes on a booking (its lines minus the reversals), aged from the booking due date
// (check_in - payment term, the same rule as booking-reminders.ts). The operator book ages DMC balances only; a DMC
// book ages that DMC's own sub-agencies only. Reminders reuse the mail outbox and leave with the DMC's own settings
// (S1-061); a DMC without them is skipped, never sent from a BED4BOOK address.
import { enqueueMail, tenantOf, Rendered } from "./mail/outbox";
import { receivableReminder } from "./mail/templates";

export interface Db { query: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }> }
export const BUCKETS = ["0-30", "31-60", "61-90", "90+"] as const;
export type Bucket = (typeof BUCKETS)[number];
type BucketKey = Bucket | "notDue" | "undated";
export const REMINDER_INTERVAL_MS = 6 * 60 * 60_000;

/** Bucket for n days overdue; null while the item is not due yet. */
export function bucketOf(daysOverdue: number): Bucket | null {
  if (!Number.isFinite(daysOverdue) || daysOverdue < 0) return null;
  if (daysOverdue <= 30) return "0-30";
  if (daysOverdue <= 60) return "31-60";
  if (daysOverdue <= 90) return "61-90";
  return "90+";
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);

export interface AgeingItem { bookingId: string; bookingNo: string | null; dueDate: string | null; daysOverdue: number | null; bucket: Bucket | null; amount: string }
export interface AgeingRow { partyId: string; party: string; currency: string; notDue: string; "0-30": string; "31-60": string; "61-90": string; "90+": string; undated: string; total: string; items: AgeingItem[] }
export interface AgeingReport { book: string | null; asOf: string; rows: AgeingRow[] }
export interface ReportOptions { book: string | null; asOf: Date | string; onlyParty?: string | null }

/** Integer minor units -> decimal string. A zero-decimal currency (JPY) has no fractional part. */
export const money = (cents: bigint, minorUnits: number) => {
  const neg = cents < 0n; const v = neg ? -cents : cents;
  const unit = 10n ** BigInt(minorUnits);
  const whole = (v / unit).toString();
  const s = minorUnits > 0 ? `${whole}.${(v % unit).toString().padStart(minorUnits, "0")}` : whole;
  return neg && v !== 0n ? `-${s}` : s;
};

/** Ages one book. `book: null` = the operator book (DMC balances); `book: <DMC>` = that DMC's own book (sub-agencies). */
export async function report(db: Db, opts: ReportOptions): Promise<AgeingReport> {
  const asOf = day(typeof opts.asOf === "string" ? new Date(opts.asOf + "T00:00:00Z") : opts.asOf);
  const rows = (await db.query(
    `WITH owing AS (
       SELECT e.booking_id, trim(e.currency) AS currency, l.party_agency_id, sum(l.debit - l.credit) AS amount
         FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
        WHERE e.book_owner_id IS NOT DISTINCT FROM $1::uuid
          AND l.party_kind = CASE WHEN $1::uuid IS NULL THEN 'dmc' ELSE 'sub' END
          AND ($2::uuid IS NULL OR l.party_agency_id = $2::uuid)
        GROUP BY e.booking_id, e.currency, l.party_agency_id)
     SELECT o.party_agency_id, pa.name AS party_name, o.currency, cur.minor_units, o.booking_id, b.booking_no,
            (b.check_in - ((rp.payment_terms->>'dueDaysBeforeCheckIn')::int))::text AS due_date,
            round(o.amount, cur.minor_units)::text AS amount
       FROM owing o JOIN agencies pa ON pa.id = o.party_agency_id JOIN currencies cur ON cur.code = o.currency
       LEFT JOIN bookings b ON b.id = o.booking_id
       LEFT JOIN rate_plans rp ON rp.id = b.rate_plan_id AND jsonb_typeof(rp.payment_terms->'dueDaysBeforeCheckIn') = 'number'
      WHERE round(o.amount, cur.minor_units) > 0
      ORDER BY pa.name, o.currency, b.check_in, b.booking_no`, [opts.book, opts.onlyParty ?? null])).rows;

  const grouped = new Map<string, { partyId: string; party: string; currency: string; minor: number; cents: Record<BucketKey, bigint>; items: AgeingItem[] }>();
  for (const r of rows) {
    const key = `${r.party_agency_id}:${r.currency}`;
    let g = grouped.get(key);
    if (!g) {
      g = { partyId: r.party_agency_id, party: r.party_name, currency: r.currency, minor: r.minor_units,
        cents: { notDue: 0n, undated: 0n, "0-30": 0n, "31-60": 0n, "61-90": 0n, "90+": 0n }, items: [] };
      grouped.set(key, g);
    }
    const cents = BigInt(String(r.amount).replace(".", "").replace("-", "")) * (String(r.amount).startsWith("-") ? -1n : 1n);
    const dueDate: string | null = r.due_date ?? null;
    const daysOverdue = dueDate ? daysBetween(dueDate, asOf) : null;
    const bucket = daysOverdue === null ? null : bucketOf(daysOverdue);
    g.items.push({ bookingId: r.booking_id, bookingNo: r.booking_no ?? null, dueDate, daysOverdue, bucket, amount: money(cents, g.minor) });
    if (!dueDate) g.cents.undated += cents;
    else if (!bucket) g.cents.notDue += cents;
    else g.cents[bucket] += cents;
  }

  const out: AgeingRow[] = [...grouped.values()].map(g => {
    const total = BUCKETS.reduce((s, b) => s + g.cents[b], 0n) + g.cents.notDue + g.cents.undated;
    return { partyId: g.partyId, party: g.party, currency: g.currency,
      notDue: money(g.cents.notDue, g.minor), "0-30": money(g.cents["0-30"], g.minor), "31-60": money(g.cents["31-60"], g.minor),
      "61-90": money(g.cents["61-90"], g.minor), "90+": money(g.cents["90+"], g.minor), undated: money(g.cents.undated, g.minor),
      total: money(total, g.minor), items: g.items };
  });
  return { book: opts.book, asOf, rows: out };
}

export interface PlanOptions { asOf: Date | string; minDaysOverdue?: number; book?: string | null }
export interface PlanResult { queued: number; skipped: { partyId: string; bookingId?: string; reason: string }[] }

async function booksInPlay(db: Db, only?: string | null): Promise<(string | null)[]> {
  if (only !== undefined) return [only];
  const dmcs = (await db.query("SELECT id FROM agencies WHERE type = 'master' ORDER BY id")).rows.map(r => r.id);
  return [null, ...dmcs];
}

/** Queues one mail per due item (per debtor user) with the DMC as tenant. Idempotent per item, debtor and month. */
export async function planReminders(db: Db, opts: PlanOptions): Promise<PlanResult> {
  const asOf = day(typeof opts.asOf === "string" ? new Date(opts.asOf + "T00:00:00Z") : opts.asOf);
  const minDaysOverdue = opts.minDaysOverdue ?? 0;
  const period = asOf.slice(0, 7);
  const result: PlanResult = { queued: 0, skipped: [] };
  for (const book of await booksInPlay(db, opts.book)) {
    const aged = await report(db, { book, asOf });
    for (const row of aged.rows) {
      for (const item of row.items) {
        if (item.daysOverdue === null || item.daysOverdue < minDaysOverdue) continue;
        if (BigInt(item.amount.replace(".", "")) <= 0n) continue;
        const tenant = book ?? await tenantOf(db, row.partyId);
        const settings = (await db.query("SELECT 1 FROM tenant_mail_settings WHERE tenant_id = $1 AND active AND verified_domain IS NOT NULL", [tenant])).rows[0];
        if (!settings) {
          console.warn(`receivable reminder skipped: MAIL_NOT_CONFIGURED for ${row.party} (${item.bookingNo ?? item.bookingId})`);
          result.skipped.push({ partyId: row.partyId, bookingId: item.bookingId, reason: "MAIL_NOT_CONFIGURED" });
          continue;
        }
        const users = (await db.query("SELECT id, email FROM users WHERE agency_id = $1 AND active ORDER BY email", [row.partyId])).rows;
        if (!users.length) { result.skipped.push({ partyId: row.partyId, bookingId: item.bookingId, reason: "NO_RECIPIENTS" }); continue; }
        const mail: Rendered = receivableReminder({ reference: item.bookingNo ?? item.bookingId, partyName: row.party, amountDue: item.amount,
          currency: row.currency, dueDate: item.dueDate!, daysOverdue: item.daysOverdue });
        for (const u of users) {
          try {
            const sent = await enqueueMail(db, { tenantId: tenant, kind: "receivable_reminder", to: u.email, mail,
              idempotencyKey: `receivable:${book ?? "operator"}:${item.bookingId}:${u.id}:${period}` });
            if (!sent.deduplicated && sent.status === "queued") result.queued++;
            else if (sent.status !== "queued") result.skipped.push({ partyId: row.partyId, bookingId: item.bookingId, reason: "MAIL_NOT_CONFIGURED" });
          } catch (e) { console.error("receivable reminder recipient skipped", (e as Error).message); }
        }
      }
    }
  }
  return result;
}

let timer: NodeJS.Timeout | null = null;
export function startAgeingWorker(db: Db, intervalMs = REMINDER_INTERVAL_MS) {
  if (timer || process.env.AGEING_WORKER === "off") return;
  const tick = () => planReminders(db, { asOf: new Date(), minDaysOverdue: 1 })
    .catch(e => console.error("receivable ageing worker", e?.message || e));
  timer = setInterval(tick, intervalMs);
  timer.unref();
}
