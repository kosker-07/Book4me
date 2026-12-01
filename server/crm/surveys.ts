// CRM5 (S1-188, S1.21 §S1.21): the survey job. A stay that has ended is invited once, on check_out + 1,
// and the guest is invited only when the booking carries guest consent. The invitation link is a single-use
// token; the buyer answer goes to the buyer agency's users and the mail leaves with the seller DMC's own
// settings, never platform mail (S1.21 forbids BED4BOOK mail on a DMC's behalf). The wording follows the
// booking agency's document_language, with en as the fallback.
// The scoring core and the answer route live in ./scores so the two modules can be read apart.
import { enqueueMail, tenantOf } from "../mail/outbox";
import type { Rendered } from "../mail/outbox";

export interface Db { query: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }> }

const day = (d: Date) => d.toISOString().slice(0, 10);
const link = (token: string) =>
  `${process.env.PUBLIC_BASE_URL ?? "https://app.bed4book.com"}/s/${token}`;

const LANGS = ["en", "tr", "ar", "ru"] as const;
type Lang = (typeof LANGS)[number];
const langOf = (v: unknown): Lang => (LANGS as readonly string[]).includes(String(v)) ? String(v) as Lang : "en";

const DEFAULT_MAIL: Record<"buyer" | "guest", { subject: string; body: string }> = {
  buyer: { subject: "How was your stay?", body: "Thank you for booking with us. Tell us how it went: {{link}}" },
  guest: { subject: "How was your stay?", body: "Thank you for staying with us. Tell us how it went: {{link}}" }
};

/** The active template for the audience in `lang`, or the en template, so an unseeded language never blanks a mail. */
async function templateFor(db: Db, audience: string, lang: Lang): Promise<{ id?: string; subject: string; body: string } | undefined> {
  const sql = "SELECT id, subject, body FROM survey_templates WHERE audience = $1 AND lang = $2 AND active";
  return (await db.query(sql, [audience, lang])).rows[0]
    ?? (lang === "en" ? undefined : (await db.query(sql, [audience, "en"])).rows[0]);
}

async function render(db: Db, audience: string, lang: Lang, token: string): Promise<Rendered> {
  const t = await templateFor(db, audience, lang) ?? DEFAULT_MAIL[audience === "guest" ? "guest" : "buyer"];
  const body = String(t.body).replace(/\{\{link\}\}/g, link(token));
  return { subject: String(t.subject), html: `<p>${body}</p>`, text: body };
}

/** A buyer invitation is addressed to a user of the buyer agency. */
async function buyerRecipient(db: Db, agencyId: string): Promise<string | null> {
  const row = (await db.query(
    "SELECT email FROM users WHERE agency_id = $1 ORDER BY created_at, id LIMIT 1", [agencyId])).rows[0];
  return row?.email ?? null;
}

/**
 * Plans one invitation per finished stay per audience. The UNIQUE (booking_id, audience) is what makes a
 * second run a no-op even when two workers race. The recipient is resolved here but the sender records the
 * missing-address skip, so the invitation still exists (and is answerable by token).
 */
export async function planSurveyInvitations(db: Db, now: Date = new Date()): Promise<{ planned: number; skipped: number }> {
  const today = day(now);
  const bookings = (await db.query(
    `SELECT b.id, b.agency_id, b.guest_survey_consent, b.guest_email, (b.check_out + 1)::text AS send_on, a.document_language
       FROM bookings b JOIN agencies a ON a.id = b.agency_id
      WHERE b.status = 'approved' AND b.check_out + 1 <= $1::date
      ORDER BY b.check_out, b.id`, [today])).rows;
  let planned = 0, skipped = 0;
  for (const b of bookings) {
    const audiences = b.guest_survey_consent ? ["buyer", "guest"] : ["buyer"];
    const lang = langOf(b.document_language);
    for (const audience of audiences) {
      const recipient = audience === "buyer" ? await buyerRecipient(db, b.agency_id) : b.guest_email ?? null;
      const templateId = (await templateFor(db, audience, lang))?.id ?? null;
      const inserted = (await db.query(
        `INSERT INTO survey_invitations(booking_id, audience, template_id, recipient_email, send_on, expires_at)
         VALUES ($1,$2,$3,$4,$5::date, ($5::date + interval '30 days')::date)
         ON CONFLICT (booking_id, audience) DO NOTHING RETURNING id`,
        [b.id, audience, templateId, recipient, b.send_on])).rows[0];
      if (inserted) planned++;
    }
  }
  return { planned, skipped };
}

/** One worker pass: plan the finished stays, then mail every invitation whose day has come. */
export async function runSurveySweep(db: Db, now: Date = new Date()): Promise<{ planned: number; sent: number }> {
  const planned = await planSurveyInvitations(db, now);
  const mailed = await sendDueInvitations(db, now);
  return { planned: planned.planned, sent: mailed.sent };
}

let timer: NodeJS.Timeout | null = null;

/** Runs {@link runSurveySweep} on a timer. `CRM_SURVEY_WORKER=off` keeps the tick out of tests. */
export function startSurveyWorker(db: Db, intervalMs = 15 * 60_000) {
  if (timer || process.env.CRM_SURVEY_WORKER === "off") return;
  const tick = () => {
    runSurveySweep(db).catch(e => console.error("crm survey worker", e?.message || e));
  };
  timer = setInterval(tick, intervalMs);
  timer.unref();
}

/**
 * Mails every scheduled invitation whose day has come, once. The outbox idempotency key carries the
 * invitation id, so a retry cannot create a second row. A seller DMC without verified settings is a
 * recorded skip, not a platform send: the invitation stays scheduled with the reason and is retried until
 * send_on + 14 days, then it is failed.
 */
export async function sendDueInvitations(db: Db, now: Date = new Date()): Promise<{ sent: number; skipped: number }> {
  const due = (await db.query(
    `SELECT i.id, i.audience, i.recipient_email, i.token, i.send_on, h.owner_agency_id, a.document_language
       FROM survey_invitations i
       JOIN bookings b ON b.id = i.booking_id
       JOIN hotels h ON h.id = b.hotel_id
       JOIN agencies a ON a.id = b.agency_id
      WHERE i.state = 'scheduled' AND i.send_on <= $1::date
      ORDER BY i.send_on, i.id`, [day(now)])).rows;
  let sent = 0, skipped = 0;
  for (const inv of due) {
    const tenantId = await tenantOf(db, inv.owner_agency_id);
    const configured = (await db.query(
      "SELECT 1 FROM tenant_mail_settings WHERE tenant_id = $1 AND active AND verified_domain IS NOT NULL",
      [tenantId])).rows[0];
    if (!configured) {
      await db.query(
        `UPDATE survey_invitations
            SET state = CASE WHEN $2::date > send_on + 14 THEN 'failed' ELSE 'scheduled' END,
                skip_reason = 'NO_SELLER_MAIL_SETTINGS'
          WHERE id = $1`, [inv.id, day(now)]);
      skipped++; continue;
    }
    if (!inv.recipient_email) {
      await db.query("UPDATE survey_invitations SET state='failed', skip_reason='NO_RECIPIENT' WHERE id=$1", [inv.id]);
      skipped++; continue;
    }
    const queued = await enqueueMail(db as any, {
      tenantId, kind: "crm_survey_invitation", to: inv.recipient_email,
      mail: await render(db, inv.audience, langOf(inv.document_language), inv.token),
      idempotencyKey: `crm-survey:${inv.id}`
    });
    if (queued.status !== "queued") {
      await db.query("UPDATE survey_invitations SET state='failed', skip_reason='MAIL_NOT_CONFIGURED' WHERE id=$1", [inv.id]);
      skipped++; continue;
    }
    await db.query("UPDATE survey_invitations SET state='sent', sent_at=$2, skip_reason=NULL WHERE id=$1", [inv.id, now]);
    sent++;
  }
  return { sent, skipped };
}
