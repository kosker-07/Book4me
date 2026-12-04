// S1-186 (DMC_Panel_Departmanlar): an inbound complaint e-mail becomes a case on the right booking.
//
// Matching is conservative. A booking reference (booking_no) in the subject or body wins. Without one the
// sender address plus the stay dates must point at exactly one booking. Anything else goes to a triage
// list with the reason and the candidate ids; mail is never attached to a guessed booking. A reference to
// a booking the sender has nothing to do with is not a match either (mutation M130: wrong-booking link).
// Reprocessing the same inbox row returns the same case, never a second one.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm4b-complaint-mail-integration-secret-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";
process.env.CRM_STALL_WORKER = "off";
process.env.CRM_CASE_WORKER = "off";

let pool: any;
let routeComplaintMail: (db: any, inboxId: string) => Promise<any>;
let handleInbound: (deps: any, tenantId: string | null, event: any) => Promise<{ stored: boolean; deduplicated: boolean }>;

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ routeComplaintMail } = await import("../../server/crm/complaint-mail"));
  ({ handleInbound } = await import("../../server/mail/inbound"));
});
after(async () => { if (!skip) await pool.end(); });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE ai_jobs, crm_mail_triage, crm_case_escalations, crm_case_events, crm_cases, crm_case_sla,
    email_inbox, bookings, rate_plans, rooms, hotels, audit_logs, agencies, users CASCADE`);
});

// Real booking numbers are `B4B-` + 8 digits (server/app.ts booking_no_seq). Uniqueness inside one test
// matters, and the exact production shape is what the reference regex must match.
let bookingSeq = 12345678;
const realBookingNo = () => `B4B-${++bookingSeq}`;

const dayDate = (n: number) => new Date(Date.now() + n * 86400000);
const day = (n: number) => dayDate(n).toISOString().slice(0, 10);

async function world() {
  const id = () => randomUUID();
  const dmcA = id(), dmcB = id(), subA = id();
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
       ($1,'DMC Alpha','master',NULL),($2,'DMC Beta','master',NULL),($3,'Sub Alpha','sub',$1)`,
    [dmcA, dmcB, subA]);
  const user = id();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'sub_agency',$4)",
    [user, "agent@alpha.crm4b.test", "x", subA]);
  await pool.query("INSERT INTO crm_case_sla(agency_id, priority, hours) VALUES (NULL,'normal',24),(NULL,'high',4)");
  return { dmcA, dmcB, subA };
}

async function booking(o: {
  dmcA: string; dmcB: string; checkInDays: number; guestEmail: string; bookingNo?: string; hotelId?: string | null;
}) {
  const h = randomUUID(), r = randomUUID(), p = randomUUID(), b = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Beta Bay Hotel','Antalya','active')", [h, o.dmcB]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES ($1,$2,'BB','EUR','{}'::jsonb)", [p, r]);
  const bookingNo = o.bookingNo ?? realBookingNo();
  const hotelId = o.hotelId === undefined ? h : o.hotelId;
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,guest_email)
     VALUES ($1,$2,$3,$4,$5,$6::date,($6::date + 2),1,100,'EUR','approved','Ada','Yilmaz',$7)`,
    [b, bookingNo, o.dmcA, hotelId, p, day(o.checkInDays), o.guestEmail]);
  return { id: b, bookingNo };
}

async function inbox(o: { from: string; subject: string; body: string; daysAgo?: number; verified?: boolean }) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO email_inbox(id,tenant_id,provider_email_id,to_address,from_address,subject,text_body,body_status,received_at,sender_verified)
     VALUES ($1,NULL,$2,'support@bed4book.test',$3,$4,$5,'fetched', now() - ($6::int * interval '1 day'), $7)`,
    [id, "prov-" + id, o.from, o.subject, o.body, o.daysAgo ?? 0, o.verified ?? false]);
  return id;
}

const caseRows = () => pool.query("SELECT * FROM crm_cases").then((r: any) => r.rows);
const triageRows = () => pool.query("SELECT * FROM crm_mail_triage").then((r: any) => r.rows);

test("S1-186a booking reference in the subject opens a case on that booking", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({
    from: "ada@guest.test",
    subject: `Complaint about stay ${b.bookingNo}`,
    body: "The room was not clean on arrival.",
    verified: true
  });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "case_created", JSON.stringify(result));
  assert.equal(result.matchKind, "reference");
  const cases = await caseRows();
  assert.equal(cases.length, 1);
  assert.equal(cases[0].booking_id, b.id, "case is linked to the referenced booking");
  assert.equal(cases[0].agency_id, w.dmcA, "the buyer DMC's book owns the case");
  assert.equal(cases[0].counterpart_agency_id, w.dmcB, "the hotel owner is the seller");
  assert.equal(cases[0].origin_inbox_id, mail);
  assert.match(cases[0].subject, /Complaint about stay/);
  assert.equal((await triageRows()).length, 0);
});

test("S1-186b booking reference in the body is matched too", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: -5, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "ada@guest.test", subject: "Re: our holiday", body: `Booking ${b.bookingNo} — the pool was closed.`, verified: true });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "case_created", JSON.stringify(result));
  assert.equal((await caseRows())[0].booking_id, b.id);
});

test("S1-186c no reference: sender address plus stay dates match one booking", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: -10, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "Ada@Guest.Test", subject: "Complaint", body: `Check-in: ${day(-10)}; Check-out: ${day(-8)}. Air conditioning did not work.`, verified: true });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "case_created", JSON.stringify(result));
  assert.equal(result.matchKind, "sender_dates");
  assert.equal((await caseRows())[0].booking_id, b.id);
});

test("S1-186d unmatched mail goes to triage and opens no case", { skip }, async () => {
  const w = await world();
  await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "stranger@elsewhere.test", subject: "Complaint", body: "Something went wrong.", verified: true });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "triage", JSON.stringify(result));
  assert.equal(result.reason, "unmatched");
  const triage = await triageRows();
  assert.equal(triage.length, 1);
  assert.equal(triage[0].inbox_id, mail);
  assert.equal(triage[0].reason, "unmatched");
  assert.equal((await caseRows()).length, 0);
});

test("S1-186e two possible bookings for the same sender and dates go to triage", { skip }, async () => {
  const w = await world();
  await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: -10, guestEmail: "ada@guest.test" });
  await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: -10, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "ada@guest.test", subject: "Complaint", body: `Giriş: ${day(-10)}; Çıkış: ${day(-8)}. The transfer was late.`, verified: true });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "triage", JSON.stringify(result));
  assert.equal(result.reason, "ambiguous");
  assert.equal((await caseRows()).length, 0);
  const [row] = await triageRows();
  assert.equal(row.reason, "ambiguous");
  assert.equal(row.candidates.length, 2, "both candidate bookings are recorded for the operator");
});

test("S1-186 sender fallback refuses missing or contradictory explicit stay dates", { skip }, async () => {
  const w = await world();
  await booking({ dmcA:w.dmcA, dmcB:w.dmcB, checkInDays:-10, guestEmail:"ada@guest.test" });
  for (const body of [
    "Air conditioning did not work.",
    `Check-in: ${day(-10)}; Check-out: ${day(-7)}.`,
    `Check-in: 2032-02-31; Check-out: ${day(-8)}.`,
    `Check-in: ${day(-10)}; Check-in: ${day(-9)}; Check-out: ${day(-8)}.`,
  ]) {
    const mail = await inbox({ from:"ada@guest.test", subject:"Complaint", body, verified:true });
    const result = await routeComplaintMail(pool, mail);
    assert.equal(result.status, "triage", JSON.stringify(result));
    assert.equal(result.reason, "unmatched");
  }
  assert.equal((await caseRows()).length, 0);
  assert.equal((await triageRows()).length, 4);
});

test("S1-186 two distinct booking references go to triage instead of selecting the first", { skip }, async () => {
  const w = await world();
  const a = await booking({ dmcA:w.dmcA, dmcB:w.dmcB, checkInDays:-10, guestEmail:"ada@guest.test" });
  const b = await booking({ dmcA:w.dmcA, dmcB:w.dmcB, checkInDays:-5, guestEmail:"ada@guest.test" });
  const mail = await inbox({ from:"ada@guest.test", subject:`Complaint ${a.bookingNo}`, body:`Please review ${b.bookingNo}`, verified:true });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "triage", JSON.stringify(result));
  assert.equal(result.reason, "ambiguous");
  assert.equal((await caseRows()).length, 0);
});

test("S1-186f M130: a reference the sender is not entitled to is never linked", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "stranger@elsewhere.test", subject: `About ${b.bookingNo}`, body: "Refund please.", verified: true });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "triage", JSON.stringify(result));
  assert.equal(result.reason, "reference_not_authorized");
  assert.equal((await caseRows()).length, 0, "mail is never linked to a booking the sender cannot see");
});

test("S1-186g the same mail is processed once and returns the same case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "ada@guest.test", subject: b.bookingNo, body: "Late check-in.", verified: true });
  const first = await routeComplaintMail(pool, mail);
  const second = await routeComplaintMail(pool, mail);
  assert.equal(first.status, "case_created");
  assert.equal(second.status, "case_exists", JSON.stringify(second));
  assert.equal(second.caseId, first.caseId);
  assert.equal((await caseRows()).length, 1);
});

test("S1-186h real-format B4B- reference in mixed case opens the case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  assert.match(b.bookingNo, /^B4B-\d{8}$/, "test bookings use the production booking-number shape");
  const mail = await inbox({
    from: "ada@guest.test",
    subject: `Re: ${b.bookingNo.toLowerCase()}`,
    body: "The beach shuttle left without us.",
    verified: true
  });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "case_created", JSON.stringify(result));
  assert.equal(result.matchKind, "reference");
  assert.equal((await caseRows())[0].booking_id, b.id);
});

const inboundEvent = (o: { emailId: string; from: string; to: string; subject: string; messageId?: string }) => ({
  type: "email.received",
  data: { email_id: o.emailId, from: o.from, to: [o.to], subject: o.subject, message_id: o.messageId ?? "msg-" + o.emailId }
});

test("S1-186i handleInbound routes a platform support mail to the booking", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const emailId = "resend-" + randomUUID();
  const deps = {
    db: pool,
    apiKey: "test-key",
    // CHANGED on purpose: mocks the documented Resend Receiving API shape (body.authentication with
    // string SPF/DKIM/DMARC statuses, provider-computed and non-forgable), per the provider contract.
    fetchEmail: async () => ({ text: `Booking ${b.bookingNo}: the pool was closed.`, html: null, messageId: emailId, attachments: [], headers: {}, authentication: { spf: "pass", dkim: "pass", dmarc: "pass" } })
  };
  const out = await handleInbound(deps, null, inboundEvent({
    emailId, from: "ada@guest.test", to: "support@bed4book.com", subject: "Complaint"
  }));
  assert.equal(out.stored, true);
  assert.equal(out.deduplicated, false);
  const cases = await caseRows();
  assert.equal(cases.length, 1, "the inbound mail became one case on the referenced booking");
  assert.equal(cases[0].booking_id, b.id);
});

test("S1-186i2 missing provider authentication fails closed: unverified, triaged, no case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const emailId = "resend-" + randomUUID();
  const deps = {
    db: pool,
    apiKey: "test-key",
    fetchEmail: async () => ({ text: `Booking ${b.bookingNo}: complaint.`, html: null, messageId: emailId, attachments: [], headers: {}, authentication: undefined })
  };
  const out = await handleInbound(deps, null, inboundEvent({
    emailId, from: "ada@guest.test", to: "support@bed4book.com", subject: `Complaint about stay ${b.bookingNo}`
  }));
  assert.equal(out.stored, true, "the mail is still stored");
  const row = await pool.query("SELECT sender_verified FROM email_inbox WHERE provider_email_id = $1", [emailId]);
  assert.equal(row.rows.length, 1);
  assert.equal(row.rows[0].sender_verified, false, "missing provider authentication fails closed");
  const triage = await triageRows();
  assert.equal(triage.length, 1);
  assert.equal(triage[0].reason, "sender_unverified");
  assert.equal((await caseRows()).length, 0, "no case is opened without a provider-computed auth result");
});

test("S1-186i3 explicit provider fail statuses fail closed: unverified, triaged, no case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const emailId = "resend-" + randomUUID();
  const deps = {
    db: pool,
    apiKey: "test-key",
    fetchEmail: async () => ({ text: `Booking ${b.bookingNo}: complaint.`, html: null, messageId: emailId, attachments: [], headers: {}, authentication: { spf: "fail", dkim: "fail", dmarc: "fail" } })
  };
  const out = await handleInbound(deps, null, inboundEvent({
    emailId, from: "ada@guest.test", to: "support@bed4book.com", subject: `Complaint about stay ${b.bookingNo}`
  }));
  assert.equal(out.stored, true);
  const row = await pool.query("SELECT sender_verified FROM email_inbox WHERE provider_email_id = $1", [emailId]);
  assert.equal(row.rows[0].sender_verified, false, "failing provider authentication stays unverified");
  const triage = await triageRows();
  assert.equal(triage.length, 1);
  assert.equal(triage[0].reason, "sender_unverified");
  assert.equal((await caseRows()).length, 0);
});

test("S1-186i4 standalone SPF pass with failed alignment (DMARC fail) fails closed: unverified, triaged, no case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const emailId = "resend-" + randomUUID();
  const deps = {
    db: pool,
    apiKey: "test-key",
    fetchEmail: async () => ({ text: `Booking ${b.bookingNo}: complaint.`, html: null, messageId: emailId, attachments: [], headers: {}, authentication: { spf: "pass", dkim: "fail", dmarc: "fail" } })
  };
  const out = await handleInbound(deps, null, inboundEvent({
    emailId, from: "ada@guest.test", to: "support@bed4book.com", subject: `Complaint about stay ${b.bookingNo}`
  }));
  assert.equal(out.stored, true);
  const row = await pool.query("SELECT sender_verified FROM email_inbox WHERE provider_email_id = $1", [emailId]);
  assert.equal(row.rows[0].sender_verified, false, "standalone SPF pass with failed alignment stays unverified");
  const triage = await triageRows();
  assert.equal(triage.length, 1);
  assert.equal(triage[0].reason, "sender_unverified");
  assert.equal((await caseRows()).length, 0, "no case is opened when alignment fails");
});

test("S1-186i5 standalone DKIM pass with failed alignment (DMARC fail) fails closed: unverified, triaged, no case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const emailId = "resend-" + randomUUID();
  const deps = {
    db: pool,
    apiKey: "test-key",
    fetchEmail: async () => ({ text: `Booking ${b.bookingNo}: complaint.`, html: null, messageId: emailId, attachments: [], headers: {}, authentication: { spf: "fail", dkim: "pass", dmarc: "fail" } })
  };
  const out = await handleInbound(deps, null, inboundEvent({
    emailId, from: "ada@guest.test", to: "support@bed4book.com", subject: `Complaint about stay ${b.bookingNo}`
  }));
  assert.equal(out.stored, true);
  const row = await pool.query("SELECT sender_verified FROM email_inbox WHERE provider_email_id = $1", [emailId]);
  assert.equal(row.rows[0].sender_verified, false, "standalone DKIM pass with failed alignment stays unverified");
  const triage = await triageRows();
  assert.equal(triage.length, 1);
  assert.equal(triage[0].reason, "sender_unverified");
  assert.equal((await caseRows()).length, 0, "no case is opened when alignment fails");
});

test("S1-186i2 a routing error never fails the webhook", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const emailId = "resend-" + randomUUID();
  const failingDb = {
    query: (sql: string, params?: any[]) => {
      if (/\bcrm_(cases|mail_triage)\b/i.test(sql)) return Promise.reject(new Error("routing exploded"));
      return pool.query(sql, params);
    }
  };
  const deps = {
    db: failingDb,
    apiKey: "test-key",
    fetchEmail: async () => ({ text: `Booking ${b.bookingNo}: complaint.`, html: null, messageId: emailId, attachments: [], headers: {} })
  };
  const out = await handleInbound(deps, null, inboundEvent({
    emailId, from: "ada@guest.test", to: "support@bed4book.com", subject: "Complaint"
  }));
  assert.equal(out.stored, true, "the webhook still reports the mail as stored");
  const inbox = await pool.query("SELECT id, body_status FROM email_inbox WHERE provider_email_id = $1", [emailId]);
  assert.equal(inbox.rows.length, 1);
  assert.equal(inbox.rows[0].body_status, "fetched", "a routing failure is not a body-fetch failure");
});

test("S1-186k a failed case-event write leaves no orphan case behind", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "ada@guest.test", subject: b.bookingNo, body: "Noise every night.", verified: true });
  const failingDb = {
    query: (sql: string, params?: any[]) =>
      /\bcrm_case_events\b/i.test(sql) ? Promise.reject(new Error("event write failed")) : pool.query(sql, params)
  };
  await assert.rejects(() => routeComplaintMail(failingDb, mail), /event write failed/);
  assert.equal((await caseRows()).length, 0, "the case and its creation event are written together or not at all");
});

test("S1-186j a booking without a hotel goes to triage and never crashes", { skip }, async () => {
  const w = await world();
  await pool.query("ALTER TABLE bookings ALTER COLUMN hotel_id DROP NOT NULL");
  try {
    const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test", hotelId: null });
    const mail = await inbox({ from: "ada@guest.test", subject: b.bookingNo, body: "Airport transfer never arrived.", verified: true });
    const result = await routeComplaintMail(pool, mail);
    assert.equal(result.status, "triage", JSON.stringify(result));
    assert.equal(result.reason, "no_owner");
    assert.equal((await caseRows()).length, 0);
    const [row] = await triageRows();
    assert.equal(row.inbox_id, mail);
    assert.deepEqual(row.candidates, [b.id]);
  } finally {
    await pool.query("DELETE FROM bookings WHERE hotel_id IS NULL");
    await pool.query("ALTER TABLE bookings ALTER COLUMN hotel_id SET NOT NULL");
  }
});

test("S1-186l hotel-owner tenant can route a case on its hotel's booking by reference", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({
    from: "ada@guest.test",
    subject: `Complaint about stay ${b.bookingNo}`,
    body: "The room was not clean on arrival.",
    verified: true
  });
  const result = await routeComplaintMail(pool, mail, w.dmcB);
  assert.equal(result.status, "case_created", JSON.stringify(result));
  assert.equal(result.matchKind, "reference");
  const cases = await caseRows();
  assert.equal(cases.length, 1);
  assert.equal(cases[0].booking_id, b.id, "case is linked to the referenced booking");
  assert.equal(cases[0].agency_id, w.dmcA, "the buyer DMC's book owns the case");
  assert.equal(cases[0].counterpart_agency_id, w.dmcB, "the hotel owner is the counterpart");
  assert.equal((await triageRows()).length, 0);
});

test("S1-186m hotel-owner tenant can route a case by sender and stay dates", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: -10, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "Ada@Guest.Test", subject: "Complaint", body: `Check-in: ${day(-10)}; Check-out: ${day(-8)}. Air conditioning did not work.`, verified: true });
  const result = await routeComplaintMail(pool, mail, w.dmcB);
  assert.equal(result.status, "case_created", JSON.stringify(result));
  assert.equal(result.matchKind, "sender_dates");
  assert.equal((await caseRows())[0].booking_id, b.id);
  assert.equal((await triageRows()).length, 0);
});

test("S1-186n explicit reference excluded by tenant scope goes to reference_not_authorized triage", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "ada@guest.test", subject: `About ${b.bookingNo}`, body: "Refund please.", verified: true });
  const result = await routeComplaintMail(pool, mail, "00000000-0000-0000-0000-000000000000");
  assert.equal(result.status, "triage", JSON.stringify(result));
  assert.equal(result.reason, "reference_not_authorized");
  assert.equal((await caseRows()).length, 0, "no case is opened when the reference is outside the tenant scope");
  const [row] = await triageRows();
  assert.equal(row.reason, "reference_not_authorized");
});

test("S1-186o unverified sender with a valid reference is triaged, no case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "ada@guest.test", subject: `Complaint about stay ${b.bookingNo}`, body: "The room was not clean on arrival.", verified: false });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "triage", JSON.stringify(result));
  assert.equal(result.reason, "sender_unverified", "an unverified sender is never linked, even with a valid reference");
  const [row] = await triageRows();
  assert.equal(row.sender_address, "ada@guest.test");
  assert.equal(row.sender_verified, false, "an unverified sender is not verified on triage");
  assert.equal((await caseRows()).length, 0, "no case is opened for an unverified sender");
});

test("S1-186p verified sender with a valid reference is linked to a case", { skip }, async () => {
  const w = await world();
  const b = await booking({ dmcA: w.dmcA, dmcB: w.dmcB, checkInDays: 30, guestEmail: "ada@guest.test" });
  const mail = await inbox({ from: "ada@guest.test", subject: `Complaint about stay ${b.bookingNo}`, body: "The room was not clean on arrival.", verified: true });
  const result = await routeComplaintMail(pool, mail);
  assert.equal(result.status, "case_created", JSON.stringify(result));
  assert.equal(result.matchKind, "reference");
  assert.equal((await caseRows())[0].booking_id, b.id, "a verified sender opens a case on the referenced booking");
  assert.equal((await triageRows()).length, 0);
});
