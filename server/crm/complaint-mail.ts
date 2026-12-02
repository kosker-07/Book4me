// S1-186 (DMC_Panel_Departmanlar): route an inbound complaint e-mail to the right booking.
//
// Matching is deliberately conservative and runs in two passes:
//   1. a booking number found in the subject or body,
//   2. the sender address plus the stay dates (a unique booking).
// The reference pass also checks that the sender is entitled to the booking: the guest, or a user of the
// DMC book that sold it. Anything else — no match, more than one candidate, or an unauthorized reference —
// goes to crm_mail_triage with the reason and the candidates, so an operator decides. No case is ever opened
// on a guessed booking. origin_inbox_id is unique: a re-delivered mail returns the same case.

import type { Db } from "../mail/outbox";

// Real booking numbers are `B4B-` + 8 digits (server/app.ts, booking_no_seq). Mutant M403: widening this
// back to a bare `B-` prefix makes a real reference never match (S1-186h fails).
const BOOKING_NO_RE = /\bB4B-\d{8}\b/i;
const URGENT_RE = /\b(urgent|urgently|asap|immediate(ly)?|acil|derhal)\b/i;
const STAY_WINDOW_BEFORE_DAYS = 90;
const STAY_WINDOW_AFTER_DAYS = 30;

export type TriageReason = "unmatched" | "ambiguous" | "reference_not_authorized" | "sla_not_configured" | "no_owner" | "routing_error";
export type RouteResult =
  | { status: "case_created"; caseId: string; matchKind: "reference" | "sender_dates" }
  | { status: "case_exists"; caseId: string }
  | { status: "triage"; reason: TriageReason; candidates: string[] }
  | { status: "ignored" };

interface MailRow {
  id: string; from_address: string; subject: string; sender_verified: boolean; text_body: string | null; received_at: Date;
}

const normalize = (s: string) => s.trim().toLowerCase();

/** Buyer book of a booking: a sub-agency's parent DMC, or the DMC itself. */
const buyerOf = (row: { agency_id: string; agency_type: string; parent_agency_id: string | null }) =>
  row.agency_type === "sub" ? row.parent_agency_id : row.agency_id;

export async function routeComplaintMail(db: Db, inboxId: string, tenantId?: string | null): Promise<RouteResult> {
  const mail: MailRow | undefined = (await db.query(
    `SELECT id, from_address, subject, sender_verified, COALESCE(text_body, '') AS text_body, received_at
       FROM email_inbox WHERE id = $1`, [inboxId])).rows[0];
  if (!mail) return { status: "ignored" };

  const existing = (await db.query("SELECT id FROM crm_cases WHERE origin_inbox_id = $1", [inboxId])).rows[0];
  if (existing) return { status: "case_exists", caseId: existing.id };

  const from = normalize(mail.from_address);
  const haystack = `${mail.subject}\n${mail.text_body ?? ""}`;
  const reference = BOOKING_NO_RE.exec(haystack)?.[0];

  // Sender verification gate (S1-186o/p): an unverified sender is never linked automatically, on neither the
  // reference pass nor the sender+dates pass. The authenticated signal is persisted on email_inbox by
  // handleInbound(); here it is enforced before either linking path can open a case.
  if (!mail.sender_verified) {
    return triage(db, inboxId, reference ? "reference_not_authorized" : "unmatched", [], mail.from_address);
  }

  let match: { bookingId: string; kind: "reference" | "sender_dates" } | null = null;

  if (reference) {
    const refParams: unknown[] = [reference];
    let refSql = `SELECT b.id, b.booking_no, b.agency_id, b.guest_email, a.type AS agency_type, a.parent_agency_id, h.owner_agency_id
       FROM bookings b JOIN agencies a ON a.id = b.agency_id LEFT JOIN hotels h ON h.id = b.hotel_id
      WHERE upper(b.booking_no) = upper($1)`;
    if (tenantId) {
      refParams.push(tenantId);
      refSql += ` AND (b.agency_id = $${refParams.length} OR b.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $${refParams.length})
                   OR h.owner_agency_id = $${refParams.length} OR h.owner_agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $${refParams.length}))`;
    }
    const booking = (await db.query(refSql, refParams)).rows[0];
    if (booking) {
      const buyer = buyerOf(booking);
      const entitled = booking.guest_email && normalize(booking.guest_email) === from
        ? true
        : !!(await db.query(
            `SELECT 1 FROM users u
              WHERE lower(u.email) = $1
                AND (u.agency_id = $2 OR u.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $2))`,
            [from, buyer])).rows[0];
      if (!entitled) return triage(db, inboxId, "reference_not_authorized", [booking.id], mail.from_address);
      match = { bookingId: booking.id, kind: "reference" };
    } else {
      return triage(db, inboxId, "reference_not_authorized", [], mail.from_address);
    }
  }

  if (!match) {
    const sdParams: unknown[] = [from, mail.received_at, STAY_WINDOW_BEFORE_DAYS, STAY_WINDOW_AFTER_DAYS];
    let sdSql = `SELECT b.id FROM bookings b LEFT JOIN hotels h ON h.id = b.hotel_id
      WHERE lower(b.guest_email) = $1
        AND b.check_in BETWEEN $2::date - $3::int AND $2::date + $4::int`;
    if (tenantId) {
      sdParams.push(tenantId);
      sdSql += ` AND (b.agency_id = $${sdParams.length} OR b.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $${sdParams.length})
                   OR h.owner_agency_id = $${sdParams.length} OR h.owner_agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $${sdParams.length}))`;
    }
    sdSql += ` ORDER BY b.check_in DESC`;
    const candidates = (await db.query(sdSql, sdParams)).rows.map((r: { id: string }) => r.id);
    if (candidates.length === 0) return triage(db, inboxId, "unmatched", [], mail.from_address);
    if (candidates.length > 1) return triage(db, inboxId, "ambiguous", candidates, mail.from_address);
    const [candidate] = candidates;
    if (!candidate) return triage(db, inboxId, "unmatched", [], mail.from_address);
    match = { bookingId: candidate, kind: "sender_dates" };
  }

  const booking = (await db.query(
    `SELECT b.id, b.agency_id, b.guest_email, a.type AS agency_type, a.parent_agency_id, h.owner_agency_id
       FROM bookings b JOIN agencies a ON a.id = b.agency_id LEFT JOIN hotels h ON h.id = b.hotel_id
      WHERE b.id = $1`, [match.bookingId])).rows[0];
  // A transfer or tour booking has no hotel, so there is no owner agency to own the case: an operator decides.
  if (!booking || !booking.owner_agency_id) return triage(db, inboxId, "no_owner", [match.bookingId], mail.from_address);
  const buyer = buyerOf(booking);
  const priority = URGENT_RE.test(haystack) ? "high" : "normal";
  const sla = (await db.query(
    `SELECT hours FROM crm_case_sla WHERE priority = $1 AND (agency_id = $2 OR agency_id IS NULL)
      ORDER BY agency_id NULLS LAST LIMIT 1`, [priority, buyer])).rows[0];
  if (!sla) return triage(db, inboxId, "sla_not_configured", [booking.id], mail.from_address);

  const subject = (mail.subject.trim() || "Customer complaint").slice(0, 200);
  const description = (mail.text_body ?? "").trim().slice(0, 4000) || null;
  const hours = Number(sla.hours);
  // Case and its creation event are one statement, so the event write cannot fail after the case exists.
  const created = (await db.query(
    `WITH c AS (
       INSERT INTO crm_cases(agency_id, counterpart_agency_id, booking_id, subject, description, priority,
                             sla_hours, due_at, origin_inbox_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7, now() + ($7::int * interval '1 hour'), $8)
       ON CONFLICT (origin_inbox_id) WHERE origin_inbox_id IS NOT NULL DO NOTHING
       RETURNING id, stage)
     INSERT INTO crm_case_events(case_id, actor_id, kind, to_stage)
     SELECT id, NULL, 'created', stage FROM c
     RETURNING case_id`,
    [buyer, booking.owner_agency_id, booking.id, subject, description, priority, hours, inboxId])).rows[0];

  if (!created) {
    const raced = (await db.query("SELECT id FROM crm_cases WHERE origin_inbox_id = $1", [inboxId])).rows[0];
    return { status: "case_exists", caseId: raced.id };
  }
  return { status: "case_created", caseId: created.case_id, matchKind: match.kind };
}

export const senderIsVerified = async (db: Db, senderAddress: string): Promise<boolean> => {
  const from = normalize(senderAddress);
  const row = (await db.query(
    `SELECT 1 FROM bookings b WHERE lower(b.guest_email) = $1
      UNION
      SELECT 1 FROM users u WHERE lower(u.email) = $1
      LIMIT 1`, [from])).rows[0];
  return !!row;
};

export async function triage(db: Db, inboxId: string, reason: TriageReason, candidates: string[], senderAddress?: string): Promise<RouteResult> {
  const verified = senderAddress ? await senderIsVerified(db, senderAddress) : false;
  await db.query(
    `INSERT INTO crm_mail_triage(inbox_id, reason, candidates, sender_address, sender_verified) VALUES ($1,$2,$3::jsonb,$4,$5)
     ON CONFLICT (inbox_id) DO NOTHING`,
    [inboxId, reason, JSON.stringify(candidates), senderAddress ?? null, verified]);
  return { status: "triage", reason, candidates };
}
