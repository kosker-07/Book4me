// S1-188 / CRM5-ALERTS (#1109): the alerts #671 produces were invisible. This slice adds the operator
// read side and the acknowledgement to `crm_score_alerts`, and the operator-editable thresholds in
// `crm_score_settings`. Alerts stay operator-only (the S1-187 rule): a DMC gets 403, and an unknown
// alert id is 404 so a random uuid is not confirmed to exist. Acknowledgements are final (409 on a
// second ack) and every settings change and ack appends one audit row.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm-alerts-integration-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.CRM_REMINDER_WORKER = "off";
process.env.CRM_SURVEY_WORKER = "off";

const DEFAULT_THRESHOLDS = { singleLow: 3, windowDays: 90, minResponsesPerPeriod: 3 };

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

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
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
// The seeded row is shared with the scoring core, so a run leaves the default thresholds behind: crm-surveys
// reads them, and a leaked 1/365/100 made its window and minResponses assertions red.
after(async () => {
  if (!skip && server) {
    await pool.query("UPDATE crm_score_settings SET thresholds = $1::jsonb, updated_at = now() WHERE id = 1",
      [JSON.stringify(DEFAULT_THRESHOLDS)]);
    server.close();
    await pool.end();
  }
});
beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE crm_score_alerts, audit_logs, agencies, users CASCADE");
  await pool.query("UPDATE crm_score_settings SET thresholds = $1::jsonb, updated_at = now() WHERE id = 1",
    [JSON.stringify(DEFAULT_THRESHOLDS)]);
});

const runId = () => randomUUID().slice(0, 8);

interface World {
  admin: { id: string; token: string };
  backOffice: { id: string; token: string };
  dmcAdmin: { id: string; token: string };
  subAgent: { id: string; token: string };
}

async function world(): Promise<World> {
  const id = () => randomUUID(), tag = runId();
  const dmc = id(), sub = id();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'Alert DMC','master',NULL),($2,'Alert Sub','sub',$1)",
    [dmc, sub]);
  const mkUser = async (role: string, agencyId: string | null, prefix: string) => {
    const uid = id(), email = `${prefix}-${tag}@crm5-alerts.test`;
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, email, hashPassword("integration-password-1"), role, agencyId]);
    return { id: uid, token: issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!) };
  };
  return {
    admin: await mkUser("system_admin", null, "admin"),
    backOffice: await mkUser("back_office", null, "backoffice"),
    dmcAdmin: await mkUser("master_agency", dmc, "dmc-admin"),
    subAgent: await mkUser("sub_agency", sub, "sub-agent")
  };
}

/** Insert one alert directly: generation is covered by crm-surveys, this file tests the read side. */
async function alert(o: { kind?: string; subjectId?: string; rule?: string; score?: number; responses?: number;
  state?: string; createdAt?: string } = {}) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO crm_score_alerts(id,subject_kind,subject_id,rule,score,responses,period_key,state,event_key,created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10::timestamptz)`,
    [id, o.kind ?? "hotel", o.subjectId ?? randomUUID(), o.rule ?? "single_low", o.score ?? 2, o.responses ?? null,
     "2026-11-01", o.state ?? "open", `key-${id}-${o.state ?? "open"}`, o.createdAt ?? new Date().toISOString()]);
  return id;
}

const alertRow = (id: string) =>
  pool.query("SELECT state, ack_by, ack_at FROM crm_score_alerts WHERE id = $1", [id]).then((r: any) => r.rows[0]);

// CRM5-A1 — operator-only read/ack; a DMC gets 403 and an unknown alert for the operator is 404.
test("CRM5-A1 alerts are operator-only (DMC 403) and an unknown alert id is 404", { skip }, async () => {
  const w = await world();
  const id = await alert();

  const dmcList = await request("GET", "/api/crm/score-alerts", w.dmcAdmin.token);
  assert.equal(dmcList.status, 403);
  assert.equal(dmcList.body.error, "OPERATOR_ONLY", "a DMC is refused as operator-only, not hidden behind a 404");

  assert.equal((await request("GET", "/api/crm/score-alerts", w.subAgent.token)).status, 403, "a sub-agency has no alert access");
  assert.equal((await request("GET", "/api/crm/score-alerts", w.backOffice.token)).status, 200, "the operator reads the list");

  const dmcAck = await request("POST", `/api/crm/score-alerts/${id}/ack`, w.dmcAdmin.token);
  assert.equal(dmcAck.status, 403);
  assert.equal(dmcAck.body.error, "OPERATOR_ONLY");

  const missing = await request("POST", `/api/crm/score-alerts/${randomUUID()}/ack`, w.admin.token);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, "ALERT_NOT_FOUND", "a random uuid is not confirmed to exist");
  assert.equal((await request("POST", "/api/crm/score-alerts/not-a-uuid/ack", w.admin.token)).status, 404);
  assert.equal((await alertRow(id)).state, "open", "the refused calls changed nothing");
});

// CRM5-A2 — the list: newest first, filters and paging bounded at 100.
test("CRM5-A2 the alert list is newest-first and filters by state and subjectKind with limit and offset", { skip }, async () => {
  const w = await world();
  const oldest = await alert({ kind: "hotel", createdAt: "2026-11-01T00:00:00Z" });
  const middle = await alert({ kind: "supplier", subjectId: "ATLAS", state: "ack", createdAt: "2026-11-02T00:00:00Z" });
  const newest = await alert({ kind: "hotel", createdAt: "2026-11-03T00:00:00Z" });

  const all = await request("GET", "/api/crm/score-alerts", w.admin.token);
  assert.equal(all.status, 200, JSON.stringify(all.body));
  assert.deepEqual(all.body.items.map((i: any) => i.id), [newest, middle, oldest], "newest alert first");
  assert.deepEqual(all.body.items.map((i: any) => i.state), ["open", "ack", "open"]);

  const open = await request("GET", "/api/crm/score-alerts?state=open", w.admin.token);
  assert.deepEqual(open.body.items.map((i: any) => i.id), [newest, oldest], "state filter");

  const supplier = await request("GET", "/api/crm/score-alerts?subjectKind=supplier", w.admin.token);
  assert.deepEqual(supplier.body.items.map((i: any) => i.id), [middle], "subjectKind filter");
  assert.equal(supplier.body.items[0].subjectId, "ATLAS");

  const both = await request("GET", "/api/crm/score-alerts?state=ack&subjectKind=supplier", w.admin.token);
  assert.deepEqual(both.body.items.map((i: any) => i.id), [middle], "filters combine");

  const page = await request("GET", "/api/crm/score-alerts?limit=1&offset=1", w.admin.token);
  assert.deepEqual(page.body.items.map((i: any) => i.id), [middle], "limit and offset page the same order");

  const many = await Promise.all(Array.from({ length: 101 }, () => alert()));
  const capped = await request("GET", "/api/crm/score-alerts?limit=100", w.admin.token);
  assert.equal(capped.body.items.length, 100, "the operator may read at most 100 rows at once");
  assert.equal(many.length, 101);

  for (const query of ["limit=0", "limit=101", "limit=abc", "offset=-1", "state=done", "subjectKind=room"]) {
    const bad = await request("GET", `/api/crm/score-alerts?${query}`, w.admin.token);
    assert.equal(bad.status, 400, `${query} is rejected`);
    assert.equal(bad.body.error, "INVALID_ALERT_QUERY");
  }
});

// CRM5-A3 — acknowledgement: open -> ack once, a second ack is 409, and the ack identity is stamped.
test("CRM5-A3 an open alert acknowledges once and a second ack is 409 ALERT_NOT_OPEN", { skip }, async () => {
  const w = await world();
  const id = await alert();

  const ack = await request("POST", `/api/crm/score-alerts/${id}/ack`, w.admin.token);
  assert.equal(ack.status, 200, JSON.stringify(ack.body));
  assert.equal(ack.body.state, "ack");
  assert.equal(ack.body.ackBy, w.admin.id, "the ack carries the actor");
  assert.ok(ack.body.ackAt, "the ack carries a timestamp");

  const row = await alertRow(id);
  assert.equal(row.state, "ack");
  assert.equal(row.ack_by, w.admin.id);
  assert.ok(row.ack_at, "ack_at is stored");

  const twice = await request("POST", `/api/crm/score-alerts/${id}/ack`, w.admin.token);
  assert.equal(twice.status, 409);
  assert.equal(twice.body.error, "ALERT_NOT_OPEN", "a second ack does not overwrite the first");

  const dismissed = await alert({ state: "dismissed" });
  assert.equal((await request("POST", `/api/crm/score-alerts/${dismissed}/ack`, w.admin.token)).status, 409,
    "a dismissed alert is not open either");
});

// CRM5-A4 — thresholds: system_admin only, each value bounded, and the change is visible again.
test("CRM5-A4 score settings are system_admin only and every threshold is range-checked 1-5 / 7-365 / 1-100", { skip }, async () => {
  const w = await world();

  const initial = await request("GET", "/api/crm/score-settings", w.admin.token);
  assert.equal(initial.status, 200);
  assert.deepEqual({ singleLow: initial.body.singleLow, windowDays: initial.body.windowDays, minResponsesPerPeriod: initial.body.minResponsesPerPeriod },
    DEFAULT_THRESHOLDS);

  const put = await request("PUT", "/api/crm/score-settings", w.admin.token,
    { singleLow: 2, windowDays: 30, minResponsesPerPeriod: 5 });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const readBack = await request("GET", "/api/crm/score-settings", w.admin.token);
  assert.deepEqual({ singleLow: readBack.body.singleLow, windowDays: readBack.body.windowDays, minResponsesPerPeriod: readBack.body.minResponsesPerPeriod },
    { singleLow: 2, windowDays: 30, minResponsesPerPeriod: 5 }, "the change is stored");

  const partial = await request("PUT", "/api/crm/score-settings", w.admin.token, { windowDays: 7 });
  assert.equal(partial.status, 200, JSON.stringify(partial.body));
  assert.equal(partial.body.windowDays, 7);
  assert.equal(partial.body.singleLow, 2, "a partial update keeps the other thresholds");

  for (const body of [
    { singleLow: 0 }, { singleLow: 6 }, { singleLow: 2.5 },
    { windowDays: 6 }, { windowDays: 366 },
    { minResponsesPerPeriod: 0 }, { minResponsesPerPeriod: 101 },
    { singleLow: "3" }, {}
  ]) {
    const bad = await request("PUT", "/api/crm/score-settings", w.admin.token, body);
    assert.equal(bad.status, 400, `${JSON.stringify(body)} is rejected`);
    assert.equal(bad.body.error, "INVALID_SCORE_SETTINGS");
  }

  assert.equal((await request("GET", "/api/crm/score-settings", w.dmcAdmin.token)).status, 403, "a DMC may not read the thresholds");
  assert.equal((await request("PUT", "/api/crm/score-settings", w.dmcAdmin.token, { singleLow: 2 })).status, 403);
  assert.equal((await request("PUT", "/api/crm/score-settings", w.backOffice.token, { singleLow: 2 })).status, 403,
    "settings are system_admin only, not every operator role");
});

// CRM5-A5 — both writes leave one audit row each, with the actor and the changed values.
test("CRM5-A5 a settings change and an acknowledgement each append one audit row", { skip }, async () => {
  const w = await world();
  const id = await alert();

  assert.equal((await request("PUT", "/api/crm/score-settings", w.admin.token, { singleLow: 1, windowDays: 365, minResponsesPerPeriod: 100 })).status, 200);
  assert.equal((await request("POST", `/api/crm/score-alerts/${id}/ack`, w.admin.token)).status, 200);

  const audit = (await pool.query(
    "SELECT action, entity_type, entity_id, before, after FROM audit_logs WHERE actor_id = $1 ORDER BY id", [w.admin.id])).rows;
  assert.equal(audit.length, 2, "one row per write, no duplicate");
  assert.deepEqual({ action: audit[0].action, entity: audit[0].entity_type, id: String(audit[0].entity_id) },
    { action: "crm.score_settings_updated", entity: "crm_score_settings", id: "1" });
  assert.equal(audit[0].before.singleLow, DEFAULT_THRESHOLDS.singleLow);
  assert.equal(audit[0].after.singleLow, 1);
  assert.deepEqual({ action: audit[1].action, entity: audit[1].entity_type, id: String(audit[1].entity_id) },
    { action: "crm.score_alert_acknowledged", entity: "crm_score_alert", id });
  assert.equal(audit[1].after.state, "ack");
});

// CRM5-A6 parallel answers for the same subject: two invitations to the same hotel both answer low,
// the advisory lock serializes evaluation so exactly one persistent_low alert is raised for the month.
test("CRM5-A6 parallel answers for the same subject raise one persistent_low alert", async () => {
  const surveys = await import("../../server/crm/surveys");
  const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const dayDate = (n: number) => new Date(Date.now() + n * 86400000);
  const agencyId = randomUUID();
  const hotelId = randomUUID();
  const roomId = randomUUID();
  const ratePlanId = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Alert Agency','master')", [agencyId]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Alert Hotel','Antalya','active')",
    [hotelId, agencyId]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [roomId, hotelId]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES ($1,$2,'BB','EUR','{}'::jsonb)",
    [ratePlanId, roomId]);

  const makeBooking = async (no: string, id: string) => {
    await pool.query(
      `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,adults,children,guest_survey_consent,guest_email)
       VALUES ($1,$2,$3,$4,$5,($6::date - 2),$6::date,1,100,'EUR','approved','Guest','Test',2,0,false,'guest@example.test')`,
      [id, no, agencyId, hotelId, ratePlanId, day(-1)]);
    await surveys.planSurveyInvitations(pool, dayDate(0));
    await surveys.sendDueInvitations(pool, dayDate(0));
    return (await pool.query("SELECT token FROM survey_invitations WHERE booking_id=$1 AND audience='buyer'", [id])).rows[0].token;
  };

  const token1 = await makeBooking("B-ALERT-1", randomUUID());
  const token2 = await makeBooking("B-ALERT-2", randomUUID());

  await pool.query("UPDATE crm_score_settings SET thresholds = $1::jsonb, updated_at = now() WHERE id = 1",
    [JSON.stringify({ singleLow: 3, windowDays: 90, minResponsesPerPeriod: 2 })]);

  const answers = [token1, token2].flatMap(t =>
    [request("POST", `/s/${t}/responses`, null, { score: 1 }),
     request("POST", `/s/${t}/responses`, null, { score: 1 })]);
  const results = await Promise.all(answers);
  const ok = results.filter(r => r.status === 201).length;
  const conflict = results.filter(r => r.status === 409).length;
  assert.equal(ok, 2, "exactly one answer per invitation is stored");
  assert.equal(conflict, 2, "the repeat answer per invitation is 409");

  const alertRow = await pool.query(
    "SELECT count(*)::int AS n FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1 AND rule='persistent_low'",
    [hotelId]);
  assert.equal(alertRow.rows[0].n, 1, "parallel low answers raise exactly one persistent_low alert");

  const singleRow = await pool.query(
    "SELECT count(*)::int AS n FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1 AND rule='single_low'",
    [hotelId]);
  assert.equal(singleRow.rows[0].n, 1, "one single_low alert too");
});

// CRM5-A6b one low answer on one invitation raises exactly one single_low alert.
test("CRM5-A6b one low answer raises one single_low alert", async () => {
  const surveys = await import("../../server/crm/surveys");
  const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const dayDate = (n: number) => new Date(Date.now() + n * 86400000);
  const agencyId = randomUUID();
  const hotelId = randomUUID();
  const roomId = randomUUID();
  const ratePlanId = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Alert Agency','master')", [agencyId]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Alert Hotel','Antalya','active')",
    [hotelId, agencyId]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [roomId, hotelId]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES ($1,$2,'BB','EUR','{}'::jsonb)",
    [ratePlanId, roomId]);
  const bookingId = randomUUID();
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name,adults,children,guest_survey_consent,guest_email)
     VALUES ($1,$2,$3,$4,$5,($6::date - 2),$6::date,1,100,'EUR','approved','Guest','Test',2,0,false,'guest@example.test')`,
    [bookingId, "B-ALERT-" + bookingId.slice(0, 8), agencyId, hotelId, ratePlanId, day(-1)]);
  await pool.query("UPDATE crm_score_settings SET thresholds = $1::jsonb, updated_at = now() WHERE id = 1",
    [JSON.stringify({ singleLow: 3, windowDays: 90, minResponsesPerPeriod: 5 })]);
  await surveys.planSurveyInvitations(pool, dayDate(0));
  await surveys.sendDueInvitations(pool, dayDate(0));
  const { token } = (await pool.query("SELECT token FROM survey_invitations WHERE booking_id=$1 AND audience='buyer'", [bookingId])).rows[0];

  const answers = Array.from({ length: 1 }, () =>
    request("POST", `/s/${token}/responses`, null, { score: 1 }));
  const results = await Promise.all(answers);
  const ok = results.filter(r => r.status === 201).length;
  assert.equal(ok, 1, "one low answer is stored");

  const row = await pool.query("SELECT count(*)::int AS n FROM crm_score_alerts WHERE subject_kind='hotel' AND subject_id=$1 AND rule='single_low'", [hotelId]);
  assert.equal(row.rows[0].n, 1, "one low answer raises exactly one single_low alert");
});
