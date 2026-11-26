// S1-188 (S1.21 / CRM5): a survey invitation is planned once per finished stay and mailed on check_out + 1
// through the seller DMC's own mail settings (never platform mail); one submission stores one score 1-5 and
// fans out one score event per real subject; a score at or below the threshold raises exactly one alert per
// subject per day; supplier and DMC scores are operator-only, so a DMC gets 403 for a supplier score and 404
// for another DMC's score. Issue #381 overrides docs/analysis/CRM5_surveys.md on one point: the scale is 1-5,
// not the doc's 0-10 NPS. Slice A is the scoring core, aggregates, alerts and visibility; slice B is the
// trigger and the mail, so the two modules are imported separately.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm-surveys-integration-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.CRM_REMINDER_WORKER = "off";
process.env.CRM_SURVEY_WORKER = "off";

const SURVEY_TABLES = `survey_templates, survey_invitations, survey_responses,
  crm_score_events, crm_score_alerts`;

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
let surveys: any;

async function request(method: string, path: string, token: string | null, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await r.text();
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? JSON.parse(raw) : raw };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  surveys = await import("../../server/crm/surveys");
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip && server) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE supplier_bookings, email_outbox, tenant_mail_settings, bookings, rate_plans,
    rooms, hotels, ledger_lines, ledger_entries, audit_logs, agencies, users,
    ${SURVEY_TABLES} CASCADE`);
});

const dayDate = (n: number) => new Date(Date.now() + n * 86400000);
const day = (n: number) => dayDate(n).toISOString().slice(0, 10);
const runId = () => randomUUID().slice(0, 8);

interface World {
  dmcA: string; dmcB: string; subA: string; subB: string;
  admin: { token: string }; aAdmin: { token: string }; bAdmin: { token: string }; aAgent: { token: string };
}

async function world(): Promise<World> {
  const id = () => randomUUID(), tag = runId();
  const dmcA = id(), dmcB = id(), subA = id(), subB = id();
  await pool.query(
    "INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'DMC A','master',NULL),($2,'DMC B','master',NULL),($3,'Sub A','sub',$1),($4,'Sub B','sub',$2)",
    [dmcA, dmcB, subA, subB]);
  const mkUser = async (role: string, agencyId: string | null, prefix: string) => {
    const uid = id(), email = `${prefix}-${tag}@crm5.test`;
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, email, hashPassword("integration-password-1"), role, agencyId]);
    return { id: uid, token: issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!) };
  };
  return {
    dmcA, dmcB, subA, subB,
    admin: await mkUser("system_admin", null, "admin"),
    aAdmin: await mkUser("master_agency", dmcA, "a-admin"),
    bAdmin: await mkUser("master_agency", dmcB, "b-admin"),
    aAgent: await mkUser("sub_agency", subA, "a-agent")
  };
}

/**
 * A hotel owned by a DMC. `hotels.owner_agency_id` is NOT NULL in this base, so every hotel has a seller DMC
 * and a "product the operator sells directly" cannot be built here; the supplier subject therefore comes from
 * `supplier_bookings`, never from the absence of an owning DMC. Question raised on #381.
 */
async function hotel(ownerAgencyId: string) {
  const h = randomUUID(), r = randomUUID(), p = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'CRM5 Hotel','Antalya','active')",
    [h, ownerAgencyId]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES ($1,$2,'BB','EUR','{}'::jsonb)", [p, r]);
  return { hotel: h, room: r, ratePlan: p };
}

/**
 * A booking whose stay ended `checkOutOffset` days from today (-1 = yesterday). status stays 'approved':
 * the stay finished, and the money is not what is under test here. guest_survey_consent arrives with the
 * CRM5 migration; slice B reads it to decide whether a guest is asked at all.
 */
async function stay(o: { buyer: string; hotel: string; ratePlan: string; checkOutOffset: number; status?: string; guestConsent?: boolean; guestEmail?: string | null }) {
  const b = randomUUID();
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,adults,children,guest_survey_consent,guest_email)
     VALUES ($1,$2,$3,$4,$5,($6::date - 2),$6::date,1,100,'EUR',$7,'Guest','Test',2,0,$8,$9)`,
    [b, "B-" + b.slice(0, 8), o.buyer, o.hotel, o.ratePlan, day(o.checkOutOffset), o.status ?? "approved", o.guestConsent ?? false,
     o.guestEmail === undefined ? "guest@example.test" : o.guestEmail]);
  return b;
}

async function mailSettings(tenantId: string, domain: string) {
  await pool.query(
    `INSERT INTO tenant_mail_settings(tenant_id,credentials_enc,from_address,from_name,verified_domain,inbound_key,active)
     VALUES ($1,'enc',$2,'CRM5',$2,$3,true)`,
    [tenantId, `crm5@${domain}`, randomBytes(9).toString("hex")]);
}

/**
 * Marks a booking as taken from a real supplier. `supplier_bookings.client_reference` must match 'B4B-%' and
 * `state` is an uppercase enum whose CONFIRMED value requires a supplier_ref, so both are supplied here.
 */
async function supplierRow(bookingId: string, supplierCode: string) {
  await pool.query(
    "INSERT INTO supplier_bookings(booking_id,supplier_code,client_reference,supplier_ref,state) VALUES ($1,$2,$3,$4,'CONFIRMED')",
    [bookingId, supplierCode, `B4B-${runId()}`, `SR-${runId()}`]);
}

const invitations = (bookingId: string) =>
  pool.query("SELECT audience,state,send_on,skip_reason FROM survey_invitations WHERE booking_id=$1 ORDER BY audience", [bookingId]);
const count = async (sql: string, ...params: any[]) => Number((await pool.query(sql, params)).rows[0].n);

/** Plan, mail, and answer the buyer invitation of one booking with `score`. */
async function answer(bookingId: string, score: number) {
  await surveys.planSurveyInvitations(pool, dayDate(0));
  await surveys.sendDueInvitations(pool, dayDate(0));
  const { token } = (await pool.query("SELECT token FROM survey_invitations WHERE booking_id=$1 AND audience='buyer'", [bookingId])).rows[0];
  return request("POST", `/s/${token}/responses`, null, { score });
}

// S1-188-01/02 — the planner: one invitation per finished stay, idempotent, never for a live or dead stay.
test("S1-188-01 planning a finished stay queues exactly one buyer invitation and is idempotent", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  const b = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });

  assert.deepEqual(await surveys.planSurveyInvitations(pool, dayDate(0)), { planned: 1, skipped: 0 });
  const rows = (await invitations(b)).rows;
  assert.equal(rows.length, 1, "one row per (booking, audience)");
  assert.deepEqual({ audience: rows[0].audience, state: rows[0].state, send_on: String(rows[0].send_on).slice(0, 10) },
    { audience: "buyer", state: "scheduled", send_on: day(0) }, "sent on check_out + 1");

  assert.deepEqual(await surveys.planSurveyInvitations(pool, dayDate(0)), { planned: 0, skipped: 0 }, "a second run plans nothing");
  assert.equal(await count("SELECT count(*) n FROM survey_invitations WHERE booking_id=$1", b), 1);
});

test("S1-188-02 a stay that has not ended and a cancelled stay are never invited", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  const future = await stay({ buyer: w.subA, ...prod, checkOutOffset: 0 });
  const dead = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1, status: "cancelled" });

  await surveys.planSurveyInvitations(pool, dayDate(0));
  assert.equal((await invitations(future)).rows.length, 0, "check_out + 1 has not arrived");
  assert.equal((await invitations(dead)).rows.length, 0, "cancelled stays are not surveyed");
});

// S1-188-06 — one answer per invitation, on the 1-5 scale the issue mandates.
test("S1-188-06 submitting the token stores one 1-5 score; a second submit is 409 and cannot change it", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  const b = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });
  await surveys.planSurveyInvitations(pool, dayDate(0));
  await surveys.sendDueInvitations(pool, dayDate(0));
  const { token } = (await pool.query("SELECT token FROM survey_invitations WHERE booking_id=$1 AND audience='buyer'", [b])).rows[0];

  const ok = await request("POST", `/s/${token}/responses`, null, { score: 4, comment: "Good", commentConsent: false });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal((await pool.query("SELECT score FROM survey_responses")).rows[0].score, 4);

  const twice = await request("POST", `/s/${token}/responses`, null, { score: 1 });
  assert.equal(twice.status, 409, "one answer per invitation");
  assert.equal((await pool.query("SELECT score FROM survey_responses")).rows[0].score, 4, "the stored answer is untouched");

  for (const score of [0, 6, "4", null])
    assert.equal((await request("POST", `/s/${randomUUID()}/responses`, null, { score })).status, 400, `${score} is off the 1-5 scale`);
});

// S1-188-07 — fan-out: only subjects that really exist for this booking.
test("S1-188-07 one response writes a hotel event always, a supplier event only for a supplier booking, and one each for DMC and buyer", { skip }, async () => {
  const w = await world();
  const owned = await hotel(w.dmcA);
  const otherDmc = await hotel(w.dmcB);

  const direct = await stay({ buyer: w.subB, ...owned, checkOutOffset: -1 });
  const supplied = await stay({ buyer: w.subA, ...otherDmc, checkOutOffset: -1 });
  await supplierRow(supplied, 'ATLAS');

  await surveys.planSurveyInvitations(pool, dayDate(0));
  await surveys.sendDueInvitations(pool, dayDate(0));
  for (const bookingId of [direct, supplied]) {
    const { token } = (await pool.query("SELECT token FROM survey_invitations WHERE booking_id=$1 AND audience='buyer'", [bookingId])).rows[0];
    assert.equal((await request("POST", `/s/${token}/responses`, null, { score: 5 })).status, 201);
  }

  const kinds = async (bookingId: string) => (await pool.query(
    `SELECT subject_kind,subject_id FROM crm_score_events e JOIN survey_responses r ON r.id=e.response_id
     JOIN survey_invitations i ON i.id=r.invitation_id WHERE i.booking_id=$1 ORDER BY subject_kind`, [bookingId])).rows;

  assert.deepEqual(await kinds(direct), [
    { subject_kind: "agency", subject_id: w.subB },
    { subject_kind: "dmc", subject_id: w.dmcA },
    { subject_kind: "hotel", subject_id: owned.hotel }
  ], "a direct stay has no supplier subject");
  assert.deepEqual(await kinds(supplied), [
    { subject_kind: "agency", subject_id: w.subA },
    { subject_kind: "dmc", subject_id: w.dmcB },
    { subject_kind: "hotel", subject_id: otherDmc.hotel },
    { subject_kind: "supplier", subject_id: "ATLAS" }
  ], "a supplier subject only exists for a booking that really has a supplier_bookings row");
});

// S1-188-08 — the aggregate must equal a hand-computed mean over the window.
test("S1-188-08 the hotel aggregate equals the hand-computed mean over the 90-day window", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  for (const [i, s] of [5, 4, 3].entries())
    await answer(await stay({ buyer: w.subA, ...prod, checkOutOffset: -2 - i }), s);

  const agg = await request("GET", `/api/crm/scores?subjectKind=hotel&subjectId=${prod.hotel}`, w.admin.token);
  assert.equal(agg.status, 200, JSON.stringify(agg.body));
  assert.deepEqual({ subjectId: agg.body.subjectId, responses: agg.body.responses, average: Number(agg.body.average) },
    { subjectId: prod.hotel, responses: 3, average: 4 }, "mean of 5, 4, 3");

  const old = await stay({ buyer: w.subA, ...prod, checkOutOffset: -200 });
  await answer(old, 1);
  await pool.query(
    `UPDATE crm_score_events e SET occurred_at = e.occurred_at - interval '200 days'
       FROM survey_responses r JOIN survey_invitations i ON i.id = r.invitation_id
      WHERE e.response_id = r.id AND i.booking_id = $1`, [old]);

  const again = await request("GET", `/api/crm/scores?subjectKind=hotel&subjectId=${prod.hotel}`, w.admin.token);
  assert.equal(again.status, 200);
  assert.deepEqual({ responses: again.body.responses, average: Number(again.body.average) },
    { responses: 3, average: 4 }, "an event outside the 90-day window is not counted");
});

// S1-188-09 — the threshold alert, once per subject per UTC day. The threshold is read from the seeded
// settings row instead of being hardcoded, so the spec does not fix a default the operator may change.
test("S1-188-09 a score at the threshold raises one alert per subject per day; one point above raises none", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  const threshold = Number((await pool.query("SELECT thresholds->>'singleLow' AS v FROM crm_score_settings")).rows[0].v);
  assert.ok(Number.isFinite(threshold), "the settings row seeds a singleLow threshold");
  const alerts = () => count("SELECT count(*) n FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1", prod.hotel);

  for (const _ of [0, 1]) assert.equal((await answer(await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 }), threshold)).status, 201);
  assert.equal(await alerts(), 1, "two low answers on the same day raise one alert");

  assert.equal((await answer(await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 }), threshold + 1)).status, 201);
  assert.equal(await alerts(), 1, "one point above the threshold is not low");

  const open = (await pool.query("SELECT rule,score,state FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1", [prod.hotel])).rows[0];
  assert.deepEqual({ rule: open.rule, score: Number(open.score), state: open.state },
    { rule: "single_low", score: threshold, state: "open" });
});

// S1-188-10 — the persistence rule: enough low answers inside one UTC month raise one `persistent_low`
// alert for that month, and a month that stays above the threshold raises none.
test("S1-188-10 persistent low scores raise one persistent_low alert per subject per month", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  const { singleLow, minResponsesPerPeriod } = (await pool.query(
    "SELECT (thresholds->>'singleLow')::int AS \"singleLow\", (thresholds->>'minResponsesPerPeriod')::int AS \"minResponsesPerPeriod\" FROM crm_score_settings")).rows[0];
  const persistent = () => count(
    "SELECT count(*) n FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1 AND rule='persistent_low'", prod.hotel);

  for (let i = 1; i <= minResponsesPerPeriod; i++)
    assert.equal((await answer(await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 - i }), singleLow - 1)).status, 201,
      "each low answer is accepted");

  const alert = (await pool.query(
    "SELECT score, responses, period_key, state FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1 AND rule='persistent_low'",
    [prod.hotel])).rows[0];
  assert.ok(alert, "the month of low answers raises a persistent_low alert");
  assert.deepEqual({ score: Number(alert.score), responses: alert.responses, state: alert.state },
    { score: singleLow - 1, responses: minResponsesPerPeriod, state: "open" });
  assert.equal(String(alert.period_key).slice(0, 10), new Date().toISOString().slice(0, 7) + "-01",
    "the period key is the first day of the UTC month");

  assert.equal((await answer(await stay({ buyer: w.subA, ...prod, checkOutOffset: -9 }), singleLow - 1)).status, 201);
  assert.equal(await persistent(), 1, "a further low answer in the same month does not raise a second alert");

  const good = await hotel(w.dmcA);
  for (let i = 1; i <= minResponsesPerPeriod; i++)
    await answer(await stay({ buyer: w.subA, ...good, checkOutOffset: -1 - i }), 5);
  assert.equal(await count("SELECT count(*) n FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1 AND rule='persistent_low'", good.hotel), 0,
    "a month above the threshold raises no persistent alert");
});

// S1-187 / S1-188-11 — who may read a score.
test("S1-188-11 supplier, DMC and agency scores are operator-only; a DMC reads only a hotel score it owns", { skip }, async () => {
  const w = await world();
  const supplied = await stay({ buyer: w.subA, ...(await hotel(w.dmcB)), checkOutOffset: -1 });
  await supplierRow(supplied, 'ATLAS');
  await stay({ buyer: w.subA, ...(await hotel(w.dmcA)), checkOutOffset: -1 });
  await stay({ buyer: w.subA, ...(await hotel(w.dmcB)), checkOutOffset: -1 });

  await surveys.planSurveyInvitations(pool, dayDate(0));
  await surveys.sendDueInvitations(pool, dayDate(0));
  for (const { token } of (await pool.query("SELECT token FROM survey_invitations WHERE audience='buyer'")).rows)
    await request("POST", `/s/${token}/responses`, null, { score: 5 });

  assert.equal((await request("GET", "/api/crm/scores?subjectKind=supplier&subjectId=ATLAS", w.admin.token)).status, 200);
  assert.equal((await request("GET", "/api/crm/scores?subjectKind=supplier&subjectId=ATLAS", w.aAdmin.token)).status, 403,
    "a DMC may not read a supplier score");
  assert.equal((await request("GET", `/api/crm/scores?subjectKind=dmc&subjectId=${w.dmcA}`, w.aAdmin.token)).status, 403,
    "not even its own DMC score");
  assert.equal((await request("GET", `/api/crm/scores?subjectKind=dmc&subjectId=${w.dmcB}`, w.aAdmin.token)).status, 403,
    "another DMC's score is operator-only too, not a 404");
  assert.equal((await request("GET", `/api/crm/scores?subjectKind=agency&subjectId=${w.subA}`, w.aAdmin.token)).status, 403,
    "an agency score is operator-only");
  assert.equal((await request("GET", "/api/crm/scores", w.aAdmin.token)).status, 403, "the cross-tenant list is operator-only");
  assert.equal((await request("GET", "/api/crm/scores", w.aAgent.token)).status, 403, "a sub-agency has no CRM access");
});

// S1-188-03/04/05 — the mail path (slice B).
test("S1-188-03 buyer mail leaves once per invitation with the DMC tenant and an idempotency key", { skip }, async () => {
  const w = await world();
  await mailSettings(w.dmcA, "dmca.test");
  const prod = await hotel(w.dmcA);
  const b = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });
  await surveys.planSurveyInvitations(pool, dayDate(0));

  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(0)), { sent: 1, skipped: 0 });
  const mail = (await pool.query("SELECT tenant_id,function_name,to_address,status,idempotency_key FROM email_outbox")).rows;
  assert.equal(mail.length, 1, "one outbox row per invitation");
  assert.deepEqual({ tenant_id: mail[0].tenant_id, function_name: mail[0].function_name, status: mail[0].status },
    { tenant_id: w.dmcA, function_name: null, status: "queued" }, "DMC mail, never platform mail");
  assert.ok(mail[0].idempotency_key, "the row carries an idempotency key");

  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(0)), { sent: 0, skipped: 0 }, "a retry sends nothing twice");
  assert.equal(await count("SELECT count(*) n FROM email_outbox"), 1);
  assert.equal((await invitations(b)).rows[0].state, "sent");
});

test("S1-188-04 a seller DMC without verified mail settings gets no mail, stays scheduled with the reason, and platform mail is never used", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  const b = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });
  await surveys.planSurveyInvitations(pool, dayDate(0));

  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(0)), { sent: 0, skipped: 1 });
  const row = (await invitations(b)).rows[0];
  assert.deepEqual({ audience: row.audience, state: row.state, send_on: String(row.send_on).slice(0, 10), skip_reason: row.skip_reason },
    { audience: "buyer", state: "scheduled", send_on: day(0), skip_reason: "NO_SELLER_MAIL_SETTINGS" },
    "the skip is recorded and the invitation waits for the retry window");
  assert.equal(await count("SELECT count(*) n FROM email_outbox"), 0, "no silent fallback to platform mail");
});

test("S1-188-05 the guest invitation exists only with consent and is addressed to the booking's guest", { skip }, async () => {
  const w = await world();
  await mailSettings(w.dmcA, "dmca.test");
  const prod = await hotel(w.dmcA);
  const silent = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });
  await surveys.planSurveyInvitations(pool, dayDate(0));
  assert.deepEqual((await invitations(silent)).rows.map((r: any) => r.audience), ["buyer"], "without consent no guest invitation is planned");

  const consented = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1, guestConsent: true, guestEmail: "guest-marta@example.test" });
  await surveys.planSurveyInvitations(pool, dayDate(0));
  const rows = (await invitations(consented)).rows;
  assert.deepEqual(rows.map((r: any) => r.audience).sort(), ["buyer", "guest"], "consent opens the guest audience");
  const guest = (await pool.query("SELECT state,recipient_email FROM survey_invitations WHERE booking_id=$1 AND audience='guest'", [consented])).rows[0];
  assert.deepEqual({ state: guest.state, recipient: guest.recipient_email }, { state: "scheduled", recipient: "guest-marta@example.test" },
    "the guest invitation carries bookings.guest_email, not a null address");

  // Three invitations are due: the silent stay's buyer one, plus this stay's buyer and guest.
  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(0)), { sent: 3, skipped: 0 }, "buyer and guest both leave");
  const mailed = (await pool.query("SELECT to_address FROM email_outbox ORDER BY to_address")).rows.map((r: any) => r.to_address);
  assert.ok(mailed.includes("guest-marta@example.test"), "the guest mail goes to the guest, never NO_RECIPIENT");
  const after = (await pool.query("SELECT state,skip_reason FROM survey_invitations WHERE booking_id=$1 AND audience='guest'", [consented])).rows[0];
  assert.deepEqual({ state: after.state, skip: after.skip_reason }, { state: "sent", skip: null });
});

// S1-188-12 — the worker pass: one sweep plans and mails without a separate call. startSurveyWorker runs this
// same function on its timer, so the tick is not a second code path.
test("S1-188-12 a worker sweep plans and mails a finished stay in one pass", { skip }, async () => {
  const w = await world();
  await mailSettings(w.dmcA, "dmca.test");
  const prod = await hotel(w.dmcA);
  const b = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });

  assert.deepEqual(await surveys.runSurveySweep(pool, dayDate(0)), { planned: 1, sent: 1 });
  const rows = (await invitations(b)).rows;
  assert.deepEqual(rows.map((r: any) => [r.audience, r.state]), [["buyer", "sent"]]);
  assert.deepEqual(await surveys.runSurveySweep(pool, dayDate(0)), { planned: 0, sent: 0 }, "a second tick changes nothing");
});

// S1-187 (CRM5-V1..V4) — the visibility rule after the 26 Nov review: supplier, DMC and agency scores are
// operator-only (403), and a DMC reads the hotel score of a hotel it owns and nothing else (404 otherwise).
test("CRM5-V1 a DMC asking for a supplier score gets 403 OPERATOR_ONLY, the operator gets 200", { skip }, async () => {
  const w = await world();
  const supplied = await stay({ buyer: w.subA, ...(await hotel(w.dmcB)), checkOutOffset: -1 });
  await supplierRow(supplied, "ATLAS");
  assert.equal((await answer(supplied, 5)).status, 201);

  const dmc = await request("GET", "/api/crm/scores?subjectKind=supplier&subjectId=ATLAS", w.aAdmin.token);
  assert.equal(dmc.status, 403);
  assert.equal(dmc.body.error, "OPERATOR_ONLY", "refused as operator-only, not hidden behind a 404");

  const op = await request("GET", "/api/crm/scores?subjectKind=supplier&subjectId=ATLAS", w.admin.token);
  assert.equal(op.status, 200, JSON.stringify(op.body));
});

test("CRM5-V2 a DMC reads the hotel score of a hotel it owns and gets 404 for any other hotel", { skip }, async () => {
  const w = await world();
  const owned = await hotel(w.dmcA), foreign = await hotel(w.dmcB);
  const own = await stay({ buyer: w.subA, ...owned, checkOutOffset: -1 });
  const other = await stay({ buyer: w.subA, ...foreign, checkOutOffset: -1 });
  assert.equal((await answer(own, 4)).status, 201);
  assert.equal((await answer(other, 4)).status, 201);

  const mine = await request("GET", `/api/crm/scores?subjectKind=hotel&subjectId=${owned.hotel}`, w.aAdmin.token);
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  assert.deepEqual({ responses: mine.body.responses, average: Number(mine.body.average) }, { responses: 1, average: 4 });

  const theirs = await request("GET", `/api/crm/scores?subjectKind=hotel&subjectId=${foreign.hotel}`, w.aAdmin.token);
  assert.equal(theirs.status, 404);
  assert.equal(theirs.body.error, "SCORE_NOT_FOUND", "another DMC's hotel does not exist for this caller");

  const op = await request("GET", `/api/crm/scores?subjectKind=hotel&subjectId=${foreign.hotel}`, w.admin.token);
  assert.equal(op.status, 200, "the operator reads every hotel score");
});

test("CRM5-V3 DMC and agency scores are operator-only, including a DMC's own score", { skip }, async () => {
  const w = await world();
  assert.equal((await answer(await stay({ buyer: w.subA, ...(await hotel(w.dmcA)), checkOutOffset: -1 }), 4)).status, 201);
  assert.equal((await answer(await stay({ buyer: w.subA, ...(await hotel(w.dmcB)), checkOutOffset: -1 }), 4)).status, 201);

  for (const [kind, id] of [["dmc", w.dmcA], ["dmc", w.dmcB], ["agency", w.subA]] as const) {
    const r = await request("GET", `/api/crm/scores?subjectKind=${kind}&subjectId=${id}`, w.aAdmin.token);
    assert.equal(r.status, 403, `${kind} ${id} must be operator-only for a DMC`);
    assert.equal(r.body.error, "OPERATOR_ONLY");
    assert.equal((await request("GET", `/api/crm/scores?subjectKind=${kind}&subjectId=${id}`, w.admin.token)).status, 200,
      `the operator reads ${kind} ${id}`);
  }
});

test("CRM5-V4 a sub-agency still has no score access at all", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  assert.equal((await answer(await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 }), 5)).status, 201);
  const r = await request("GET", `/api/crm/scores?subjectKind=hotel&subjectId=${prod.hotel}`, w.aAgent.token);
  assert.equal(r.status, 403);
});

// S1-188 survey language (CRM5-L1/L2): the invitation mail follows the buyer agency's document_language
// (the booking's agency for the guest), and an unknown or unseeded language falls back to the en template.
test("CRM5-L1 a tr buyer agency gets the tr template for buyer and guest", { skip }, async () => {
  const w = await world();
  await mailSettings(w.dmcA, "dmca.test");
  await pool.query("UPDATE agencies SET document_language='tr' WHERE id=$1", [w.subA]);
  await pool.query(`INSERT INTO survey_templates(audience,lang,subject,body) VALUES
    ('buyer','tr','Konaklamanız nasıldı?','Deneyiminizi anlatın: {{link}}'),
    ('buyer','en','How was your stay? (en)','Tell us: {{link}}'),
    ('guest','en','How was your stay? (en)','Tell us: {{link}}')`);

  const b = await stay({ buyer: w.subA, ...(await hotel(w.dmcA)), checkOutOffset: -1, guestConsent: true });
  await surveys.planSurveyInvitations(pool, dayDate(0));
  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(0)), { sent: 2, skipped: 0 });

  const mail = (await pool.query("SELECT to_address,subject,text_body FROM email_outbox ORDER BY to_address")).rows;
  const buyer = mail.find((m: any) => !m.to_address.startsWith("guest@"));
  const guest = mail.find((m: any) => m.to_address.startsWith("guest@"));
  assert.equal(buyer.subject, "Konaklamanız nasıldı?", "the buyer mail uses the tr template");
  assert.match(buyer.text_body, /Deneyiminizi anlatın: https:\/\/.+\/s\/[0-9a-f-]{36}/, "the link is rendered");
  assert.equal(guest.subject, "How was your stay? (en)", "a language without its own guest template falls back to en");
});

test("CRM5-L2 an unseeded language falls back to the en template, never to a missing body", { skip }, async () => {
  const w = await world();
  await mailSettings(w.dmcA, "dmca.test");
  await pool.query("UPDATE agencies SET document_language='ar' WHERE id=$1", [w.subA]);
  await pool.query(`INSERT INTO survey_templates(audience,lang,subject,body) VALUES
    ('buyer','en','How was your stay? (en)','Tell us: {{link}}')`);

  const b = await stay({ buyer: w.subA, ...(await hotel(w.dmcA)), checkOutOffset: -1 });
  await surveys.planSurveyInvitations(pool, dayDate(0));
  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(0)), { sent: 1, skipped: 0 });
  const mail = (await pool.query("SELECT subject,text_body FROM email_outbox")).rows[0];
  assert.equal(mail.subject, "How was your stay? (en)");
  assert.match(mail.text_body, /Tell us: /);
});

// S1-188 mail retry (CRM5-R1): a seller DMC without verified settings is not terminal. The invitation stays
// scheduled with the reason and is retried until send_on + 14 days, then it is failed.
test("CRM5-R1 NO_SELLER_MAIL_SETTINGS keeps the invitation scheduled with a reason and fails it after send_on + 14 days", { skip }, async () => {
  const w = await world();
  const prod = await hotel(w.dmcA);
  const early = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });
  await surveys.planSurveyInvitations(pool, dayDate(0));

  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(0)), { sent: 0, skipped: 1 }, "the first pass records the skip");
  const skipped = (await invitations(early)).rows[0];
  assert.deepEqual({ state: skipped.state, skip_reason: skipped.skip_reason },
    { state: "scheduled", skip_reason: "NO_SELLER_MAIL_SETTINGS" }, "still scheduled, with the reason kept");

  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(13)), { sent: 0, skipped: 1 }, "retried on day 13");
  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(14)), { sent: 0, skipped: 1 }, "still retried on send_on + 14");
  assert.equal((await invitations(early)).rows[0].state, "scheduled");

  await mailSettings(w.dmcA, "dmca.test");
  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(14)), { sent: 1, skipped: 0 }, "settings added before the deadline let it send");
  const sent = (await invitations(early)).rows[0];
  assert.deepEqual({ state: sent.state, skip: sent.skip_reason }, { state: "sent", skip: null }, "a successful retry clears the reason");

  await pool.query("DELETE FROM tenant_mail_settings WHERE tenant_id=$1", [w.dmcA]);
  const late = await stay({ buyer: w.subA, ...prod, checkOutOffset: -1 });
  await surveys.planSurveyInvitations(pool, dayDate(0));
  assert.deepEqual(await surveys.sendDueInvitations(pool, dayDate(15)), { sent: 0, skipped: 1 }, "past the window");
  const dead = (await invitations(late)).rows[0];
  assert.deepEqual({ state: dead.state, skip_reason: dead.skip_reason },
    { state: "failed", skip_reason: "NO_SELLER_MAIL_SETTINGS" }, "send_on + 15 is outside the retry window");
});
