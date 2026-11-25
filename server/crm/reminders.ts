// CRM3 (S1-184, S1.21 §3): rule-based follow-up / reminder e-mails.
// A rule says which trigger and how many days before it fires. The planner turns each rule into one reminder row
// per subject and period; the sender mails the recipient agency's active users on that day.
// Mail path follows the rule's owner: a DMC-owned rule leaves with that DMC's own mail settings (without them
// nothing is sent and the decision is recorded as skipped); an operator-owned rule uses platform mail, because
// S1.21 forbids BED4BOOK mail only on a DMC's behalf.
// This slice implements the triggers whose data exists on base: contract end and payment due.
import { enqueueMail, tenantOf } from "../mail/outbox";
import { contractExpiry, paymentReminder } from "../mail/templates";
import type { Rendered } from "../mail/outbox";
import { audit } from "../http";

export interface Db { query: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }> }

export const TRIGGERS = ["contract_ending", "payment_due"] as const;
export type Trigger = (typeof TRIGGERS)[number];

export const MIN_DAYS = 1;
export const MAX_DAYS = 365;

const day = (d: Date) => d.toISOString().slice(0, 10);

interface Subject { subject_id: string; recipient_agency_id: string; anchor: string }

/** Contract end dates approaching, newest contract version per DMC. Operator scope covers every DMC. */
async function contractSubjects(db: Db, ownerAgencyId: string | null): Promise<Subject[]> {
  return (await db.query(
    `SELECT DISTINCT ON (c.agency_id) c.id AS subject_id, c.agency_id AS recipient_agency_id, c.ends_on::text AS anchor
       FROM dmc_contracts c JOIN agencies a ON a.id = c.agency_id AND a.type = 'master'
      WHERE ($1::uuid IS NULL OR c.agency_id = $1)
      ORDER BY c.agency_id, c.version DESC`, [ownerAgencyId])).rows;
}

/** Payment dates approaching on open bookings. A DMC scope covers its sub-agencies' bookings; operator scope
 *  covers DMC customers only, so an operator reminder never reaches a sub-agency (S1.21 rule 1, S1.8). */
async function paymentSubjects(db: Db, ownerAgencyId: string | null): Promise<Subject[]> {
  return (await db.query(
    `SELECT b.id AS subject_id, b.agency_id AS recipient_agency_id,
            (b.check_in - ((rp.payment_terms->>'dueDaysBeforeCheckIn')::int))::text AS anchor
       FROM bookings b
       JOIN rate_plans rp ON rp.id = b.rate_plan_id
       JOIN agencies a ON a.id = b.agency_id
      WHERE b.status IN ('pending','approved')
        AND jsonb_typeof(rp.payment_terms->'dueDaysBeforeCheckIn') = 'number'
        AND (($1::uuid IS NULL AND a.type = 'master') OR ($1::uuid IS NOT NULL AND a.parent_agency_id = $1))`,
    [ownerAgencyId])).rows;
}

/** Creates the reminder rows that fall on or after today. Existing subject/period rows are never duplicated. */
export async function planReminders(db: Db, now: Date = new Date()): Promise<number> {
  const rules = (await db.query(
    "SELECT id, owner_agency_id, trigger, days_before FROM crm_reminder_rules WHERE active ORDER BY id")).rows;
  const today = day(now);
  let created = 0;
  for (const rule of rules) {
    const subjects = rule.trigger === "contract_ending"
      ? await contractSubjects(db, rule.owner_agency_id)
      : await paymentSubjects(db, rule.owner_agency_id);
    const subjectType = rule.trigger === "contract_ending" ? "contract" : "booking";
    for (const s of subjects) {
      const sendOn = (await db.query(
        "SELECT ($1::date - $2::int)::text AS send_on", [s.anchor, rule.days_before])).rows[0].send_on;
      if (sendOn < today) continue;
      const ins = await db.query(
        `INSERT INTO crm_reminders(rule_id, owner_agency_id, subject_type, subject_id, recipient_agency_id, period_key, send_on)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7::date)
         ON CONFLICT (rule_id, subject_type, subject_id, period_key) DO NOTHING`,
        [rule.id, rule.owner_agency_id, subjectType, s.subject_id, s.recipient_agency_id, s.anchor, sendOn]);
      created += ins.rowCount ?? 0;
    }
  }
  return created;
}

async function render(db: Db, r: any): Promise<{ mail: Rendered; kind: string } | null> {
  if (r.subject_type === "contract") {
    const c = (await db.query(
      `SELECT c.version, a.name FROM dmc_contracts c JOIN agencies a ON a.id = c.agency_id WHERE c.id = $1`, [r.subject_id])).rows[0];
    if (!c) return null;
    return { kind: "crm_contract_reminder", mail: contractExpiry({ contractNumber: `${c.name} v${c.version}`, endDate: r.period_key }) };
  }
  const b = (await db.query(
    "SELECT booking_no, total::text AS total, currency FROM bookings WHERE id = $1", [r.subject_id])).rows[0];
  if (!b) return null;
  return {
    kind: "crm_payment_reminder",
    mail: paymentReminder({ reference: b.booking_no, amountDue: b.total, currency: String(b.currency).trim(), dueDate: r.period_key })
  };
}

/**
 * Sends every reminder whose day has come. One reminder = one mail per active user of the recipient agency.
 * Returns how many reminders left and how many were recorded as not sent.
 */
export async function sendDueReminders(db: Db, now: Date = new Date()): Promise<{ sent: number; skipped: number }> {
  const due = (await db.query(
    `SELECT r.id, r.subject_type, r.subject_id, r.recipient_agency_id, r.period_key::text AS period_key,
            r.owner_agency_id, rule.created_by
       FROM crm_reminders r JOIN crm_reminder_rules rule ON rule.id = r.rule_id
      WHERE r.state = 'scheduled' AND r.send_on <= $1::date
      ORDER BY r.send_on, r.id LIMIT 500`, [day(now)])).rows;
  let sent = 0, skipped = 0;
  for (const r of due) {
    // Operator rule -> platform mail (tenant null). DMC rule -> that DMC's own settings, never platform mail.
    let tenant: string | null = null;
    if (r.owner_agency_id) {
      tenant = await tenantOf(db, r.recipient_agency_id);
      const configured = (await db.query(
        "SELECT 1 FROM tenant_mail_settings WHERE tenant_id = $1 AND active AND verified_domain IS NOT NULL", [tenant])).rows[0];
      if (!configured) {
        await db.query("UPDATE crm_reminders SET state = 'skipped', skip_reason = 'NO_DMC_MAIL_SETTINGS' WHERE id = $1 AND state = 'scheduled'", [r.id]);
        skipped++;
        continue;
      }
    }
    const users = (await db.query("SELECT id, email FROM users WHERE agency_id = $1 AND active ORDER BY email", [r.recipient_agency_id])).rows;
    if (!users.length) {
      await db.query("UPDATE crm_reminders SET state = 'skipped', skip_reason = 'NO_RECIPIENTS' WHERE id = $1 AND state = 'scheduled'", [r.id]);
      skipped++;
      continue;
    }
    const rendered = await render(db, r);
    if (!rendered) {
      await db.query("UPDATE crm_reminders SET state = 'skipped', skip_reason = 'SUBJECT_GONE' WHERE id = $1 AND state = 'scheduled'", [r.id]);
      skipped++;
      continue;
    }
    const claimed = await db.query("UPDATE crm_reminders SET state = 'sent', sent_at = $2 WHERE id = $1 AND state = 'scheduled'", [r.id, now]);
    if (!claimed.rowCount) continue;
    let delivered = 0;
    for (const u of users) {
      try {
        await enqueueMail(db, { tenantId: tenant, kind: rendered.kind, to: u.email, mail: rendered.mail,
                                idempotencyKey: `crm-reminder:${r.id}:${u.id}` });
        delivered++;
      } catch (e) { console.error("crm reminder recipient skipped", (e as Error).message); }
    }
    if (!delivered) {
      await db.query("UPDATE crm_reminders SET state = 'skipped', skip_reason = 'NO_RECIPIENTS' WHERE id = $1", [r.id]);
      skipped++;
      continue;
    }
    await audit(db, r.created_by, r.owner_agency_id ?? null, "crm.reminder.sent", "crm_reminder", r.id,
      { targetAgencyId: r.recipient_agency_id, after: { subjectType: r.subject_type, sendOn: r.period_key } });
    sent++;
  }
  return { sent, skipped };
}

let timer: NodeJS.Timeout | null = null;
export function startCrmReminderWorker(db: Db, intervalMs = 15 * 60_000) {
  if (timer || process.env.CRM_REMINDER_WORKER === "off") return;
  const tick = () => { planReminders(db).then(() => sendDueReminders(db)).catch(e => console.error("crm reminder worker", e?.message || e)); };
  timer = setInterval(tick, intervalMs);
  timer.unref();
}
