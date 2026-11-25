// S1.12 / S1-120: guest data retention and irreversible anonymisation.
// At the end of the retention period the guest identity is replaced with a fixed token. Nationality,
// age and every financial row (ledger, proformas) stay because they carry legal retention duties.
// A country rule wins over the NULL-country default. One transaction per booking keeps the audit row
// and the anonymisation atomic.
import { Pool } from "pg";
import { withTransaction } from "../db";
import { audit } from "../http";

/** Fixed, non-reversible token. A hash of a name is still personal data, so no hash is stored. */
export const ANONYMISATION_TOKEN = "[redacted]";

/** Session flag the 114 trigger accepts for the narrow booking_guests bypass. */
export const RETENTION_BYPASS_SETTING = "app.privacy_retention_anonymise";

export type RetentionAction = "anonymise" | "delete";

export interface RetentionRule {
  category: string;
  countryCode: string | null;
  retainDays: number;
  action: RetentionAction;
  legalHoldDays: number;
}

export interface RetentionRunResult {
  bookings: number;
  guests: number;
}

type Db = Pick<Pool, "query">;

const DAY_MS = 86_400_000;
const asDateMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Latest row per category and country. A later operator change wins over an older duplicate. */
export async function listRetentionRules(db: Db): Promise<RetentionRule[]> {
  const rows = (await db.query(
    `SELECT DISTINCT ON (category, country_code) category, country_code, retain_days, action, legal_hold_days
       FROM data_retention_rules
      ORDER BY category, country_code, id DESC`)).rows;
  return rows.map((r: any) => ({
    category: r.category,
    countryCode: r.country_code ? String(r.country_code).trim() : null,
    retainDays: Number(r.retain_days),
    action: r.action as RetentionAction,
    legalHoldDays: Number(r.legal_hold_days)
  }));
}

function ruleFor(rules: Map<string, RetentionRule[]>, category: string, country: string | null): RetentionRule | null {
  const scoped = rules.get(category) ?? [];
  return scoped.find(r => r.countryCode === country) ?? scoped.find(r => r.countryCode === null) ?? null;
}

/**
 * Anonymises (or deletes) guest identity for every booking whose retention period has expired.
 * `now` is injected so tests and the scheduler share the same code path.
 */
export async function anonymiseExpiredGuestData(db: Pool, now = new Date()): Promise<RetentionRunResult> {
  const bookings = (await db.query(
    `SELECT id, check_out::text AS check_out, guest_nationality
       FROM bookings
      WHERE guest_data_anonymised_at IS NULL AND check_out IS NOT NULL`)).rows;

  const today = asDateMs(now.toISOString().slice(0, 10));
  const rules = await loadRules(db);
  const due: { id: string; checkOut: string; country: string | null }[] = [];
  for (const booking of bookings) {
    const country = booking.guest_nationality ? String(booking.guest_nationality).trim() : null;
    const rule = ruleFor(rules, "guest_identity", country);
    if (!rule) continue;
    if (!expired(booking.check_out, rule, today)) continue;
    due.push({ id: booking.id, checkOut: booking.check_out, country });
  }

  const result: RetentionRunResult = { bookings: 0, guests: 0 };
  for (const item of due) {
    // An operator may change the rule while this batch runs: re-read it before each booking so the
    // committed policy decides, never the snapshot taken when the batch started.
    const rule = ruleFor(await loadRules(db), "guest_identity", item.country);
    if (!rule || !expired(item.checkOut, rule, today)) continue;
    const applied = await anonymiseBooking(db, item.id, rule, item.country);
    if (applied === null) continue;
    result.bookings += 1;
    result.guests += applied;
  }
  return result;
}

async function loadRules(db: Db): Promise<Map<string, RetentionRule[]>> {
  const byCategory = new Map<string, RetentionRule[]>();
  for (const rule of await listRetentionRules(db)) {
    const list = byCategory.get(rule.category) ?? [];
    list.push(rule);
    byCategory.set(rule.category, list);
  }
  return byCategory;
}

function expired(checkOut: string, rule: RetentionRule, today: number): boolean {
  return asDateMs(checkOut) + (rule.retainDays + rule.legalHoldDays) * DAY_MS <= today;
}

/** Returns the number of guest rows handled, or null when another run already anonymised the booking. */
async function anonymiseBooking(db: Pool, bookingId: string, rule: RetentionRule, country: string | null): Promise<number | null> {
  return withTransaction(async client => {
    const booking = (await client.query(
      "SELECT guest_data_anonymised_at FROM bookings WHERE id = $1 FOR UPDATE", [bookingId])).rows[0];
    if (!booking || booking.guest_data_anonymised_at) return null;

    await client.query("SELECT set_config($1, 'on', true)", [RETENTION_BYPASS_SETTING]);
    const guests = rule.action === "delete"
      ? (await client.query("DELETE FROM booking_guests WHERE booking_id = $1", [bookingId])).rowCount ?? 0
      : (await client.query(
          "UPDATE booking_guests SET first_name = $2, last_name = $2 WHERE booking_id = $1",
          [bookingId, ANONYMISATION_TOKEN])).rowCount ?? 0;

    await client.query(
      `UPDATE bookings
          SET guest_first_name = $2, guest_last_name = $2, guest_email = NULL, guest_phone = NULL,
              guest_data_anonymised_at = now(), updated_at = now()
        WHERE id = $1`, [bookingId, ANONYMISATION_TOKEN]);

    // No name, e-mail or other personal value may enter the audit payload.
    await audit(client, null, null, "privacy.guest_anonymised", "booking", bookingId, {
      after: {
        category: "guest_identity",
        action: rule.action,
        countryCode: country,
        retainDays: rule.retainDays,
        legalHoldDays: rule.legalHoldDays,
        guestRows: guests
      }
    });
    return guests;
  });
}

let timer: NodeJS.Timeout | null = null;

/** Registers the scheduled anonymisation. Tests disable it with PRIVACY_RETENTION_WORKER=off. */
export function startPrivacyRetentionWorker(db: Pool, intervalMs = 24 * 60 * 60_000) {
  if (timer || process.env.PRIVACY_RETENTION_WORKER === "off") return;
  const tick = () => {
    anonymiseExpiredGuestData(db).catch(e => console.error("privacy retention worker", e?.message || e));
  };
  timer = setInterval(tick, intervalMs);
  timer.unref();
}
