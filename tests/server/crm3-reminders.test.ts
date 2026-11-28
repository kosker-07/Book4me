// S1-184 (S1.21 §3 auto follow-up): rule-based reminders fire on the day the rule says and only once per
// subject/period; a DMC's reminder leaves through that DMC's own mail settings (never platform mail) and
// without those settings nothing is sent but the decision is recorded. Rules belong to one tenant: the
// operator sees platform rules, a DMC sees only its own, another DMC's rule is 404. Every rule change and
// every send writes an audit row.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm3-reminders-integration-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.CRM_REMINDER_WORKER = "off";

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string, crm: any, routes: any;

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
  crm = await import("../../server/crm/reminders");
  routes = await import("../../server/crm-routes");
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  // Heal a schema left relaxed by a previous run that was killed inside the unscoped-session block below.
  await restoreRoleScopeConstraint();
});
after(async () => { if (!skip && server) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE crm_reminders, crm_reminder_rules, dmc_contracts, email_outbox, tenant_mail_settings,
    bookings, rate_plans, rooms, hotels, audit_logs, agency_module_toggles, package_modules, agencies, users, packages CASCADE`);
});

const dayDate = (n: number) => new Date(Date.now() + n * 86400000);
const day = (n: number) => dayDate(n).toISOString().slice(0, 10);

interface User { id: string; email: string; token: string }
async function world() {
  const id = () => randomUUID();
  const dmcA = id(), dmcB = id(), subA = id(), subB = id(), pkgA = id(), pkgB = id();
  await pool.query("INSERT INTO packages(id,name) VALUES ($1,'CRM3 A'),($2,'CRM3 B')", [pkgA, pkgB]);
  await pool.query(
    "INSERT INTO agencies(id,name,type,parent_agency_id,package_id,contract_services) VALUES ($1,'DMC A','master',NULL,$5,$7),($2,'DMC B','master',NULL,$6,$7),($3,'Sub A','sub',$1,$5,$7),($4,'Sub B','sub',$2,$6,$7)",
    [dmcA, dmcB, subA, subB, pkgA, pkgB, ["hotel", "crm"]]);
  // CRM is operator-opened per DMC (S1.2/S1.21): package module, agency toggle and role template must all be on.
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES ($1,'crm',true),($2,'crm',true)", [pkgA, pkgB]);
  await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES ($1,'crm',true),($2,'crm',true)", [dmcA, dmcB]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES ('master_agency','crm') ON CONFLICT DO NOTHING");
  const mkUser = async (role: string, agencyId: string | null, prefix: string): Promise<User> => {
    const uid = id(), email = `${prefix}@crm3.test`;
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, email, hashPassword("integration-password-1"), role, agencyId]);
    return { id: uid, email, token: issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!) };
  };
  return {
    dmcA, dmcB, subA, subB,
    admin: await mkUser("system_admin", null, "admin"),
    aAdmin: await mkUser("master_agency", dmcA, "a-admin"),
    bAdmin: await mkUser("master_agency", dmcB, "b-admin"),
    aAgent: await mkUser("sub_agency", subA, "a-agent"),
    bAgent: await mkUser("sub_agency", subB, "b-agent")
  };
}

async function contract(agencyId: string, endsOn: string) {
  const cid = randomUUID();
  await pool.query(
    `INSERT INTO dmc_contracts(id,agency_id,version,starts_on,ends_on,services,currencies)
     VALUES ($1,$2,1,$3,$4,ARRAY['Hotel']::text[],ARRAY['EUR']::text[])`,
    [cid, agencyId, day(-30), endsOn]);
  return cid;
}

async function booking(subAgencyId: string, ownerDmc: string, checkIn: string, dueDaysBeforeCheckIn = 14) {
  const h = randomUUID(), r = randomUUID(), p = randomUUID(), b = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'CRM Hotel','Antalya','active')", [h, ownerDmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb)",
    [p, r, JSON.stringify({ dueDaysBeforeCheckIn })]);
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
     VALUES ($1,$2,$3,$4,$5,$6::date,($6::date + 2),1,100,'EUR','pending','Test','Guest')`,
    [b, "B-" + b.slice(0, 8), subAgencyId, h, p, checkIn]);
  return b;
}

async function mailSettings(tenantId: string) {
  await pool.query(
    `INSERT INTO tenant_mail_settings(tenant_id,credentials_enc,from_address,from_name,verified_domain,inbound_key,active)
     VALUES ($1,'enc','crm@dmc.test','DMC','dmc.test',$2,true)`,
    [tenantId, randomBytes(9).toString("hex")]);
}

test("S1-184a rules are CRUD-scoped per tenant and audited; a sub-agency has no CRM access", { skip }, async () => {
  const w = await world();
  const created = await request("POST", "/api/crm/reminder-rules", w.admin.token, { trigger: "contract_ending", daysBefore: 30 });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual({ trigger: created.body.trigger, daysBefore: created.body.daysBefore, active: created.body.active },
    { trigger: "contract_ending", daysBefore: 30, active: true });
  const createdAudit = (await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1", [created.body.id])).rows;
  assert.deepEqual(createdAudit.map((r: any) => r.action), ["crm.reminder_rule.created"]);

  const own = await request("POST", "/api/crm/reminder-rules", w.aAdmin.token, { trigger: "payment_due", daysBefore: 7 });
  assert.equal(own.status, 201, JSON.stringify(own.body));

  // The operator sees only platform rules; a DMC sees only its own.
  assert.equal((await request("GET", "/api/crm/reminder-rules", w.admin.token)).body.items.length, 1);
  const aList = await request("GET", "/api/crm/reminder-rules", w.aAdmin.token);
  assert.deepEqual(aList.body.items.map((r: any) => r.trigger), ["payment_due"]);
  assert.equal((await request("GET", "/api/crm/reminder-rules", w.bAdmin.token)).body.items.length, 0);

  // Another DMC's rule is invisible and untouchable.
  assert.equal((await request("PUT", `/api/crm/reminder-rules/${own.body.id}`, w.bAdmin.token, { daysBefore: 2 })).status, 404);
  assert.equal((await request("DELETE", `/api/crm/reminder-rules/${own.body.id}`, w.bAdmin.token)).status, 404);
  const updated = await request("PUT", `/api/crm/reminder-rules/${own.body.id}`, w.aAdmin.token, { daysBefore: 3 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.daysBefore, 3);
  const deleted = await request("DELETE", `/api/crm/reminder-rules/${own.body.id}`, w.aAdmin.token);
  assert.equal(deleted.status, 204);
  const actions = (await pool.query("SELECT action FROM audit_logs WHERE entity_id=$1 ORDER BY id", [own.body.id])).rows.map((r: any) => r.action);
  assert.deepEqual(actions, ["crm.reminder_rule.created", "crm.reminder_rule.updated", "crm.reminder_rule.deleted"]);

  // Not a CRM user.
  assert.equal((await request("GET", "/api/crm/reminder-rules", w.aAgent.token)).status, 403);

  // Only implemented triggers and sane durations.
  assert.equal((await request("POST", "/api/crm/reminder-rules", w.admin.token, { trigger: "sales_dropped", daysBefore: 30 })).status, 400);
  assert.equal((await request("POST", "/api/crm/reminder-rules", w.admin.token, { trigger: "contract_ending", daysBefore: 0 })).status, 400);
});

test("S1-184b a rule fires on its day, never before and never twice per subject/period; the duration comes from the rule", { skip }, async () => {
  const w = await world();
  const contractA = await contract(w.dmcA, day(60));
  // Operator CRM: platform mail, so no DMC mail settings are needed for this reminder to leave.
  const rule = await request("POST", "/api/crm/reminder-rules", w.admin.token, { trigger: "contract_ending", daysBefore: 30 });
  assert.equal(rule.status, 201);

  await crm.planReminders(pool, dayDate(29));
  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(29)), { sent: 0, skipped: 0 }, "nothing before the rule's day");

  await crm.planReminders(pool, dayDate(30));
  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(30)), { sent: 1, skipped: 0 });
  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(30)), { sent: 0, skipped: 0 }, "never twice");

  const reminder = (await pool.query("SELECT send_on::text, subject_id, state FROM crm_reminders")).rows[0];
  assert.deepEqual([reminder.send_on, reminder.subject_id, reminder.state], [day(30), contractA, "sent"]);
  const mails = (await pool.query("SELECT tenant_id, function_name, to_address, subject, status FROM email_outbox")).rows;
  assert.equal(mails.length, 1);
  assert.equal(mails[0].tenant_id, null, "operator reply leaves with platform mail, not a DMC tenant");
  assert.equal(mails[0].function_name, "noreply");
  assert.equal(mails[0].to_address, w.aAdmin.email);
  assert.match(mails[0].subject, /^Contract .* ends on /);
  const operatorAudit = (await pool.query(
    "SELECT agency_id FROM audit_logs WHERE action='crm.reminder.sent'")).rows;
  assert.deepEqual(operatorAudit.map((r: any) => r.agency_id), [null], "operator send is audited in platform scope");

  // A new duration applies to the next subject: contract B ends on day 80; 10 days before is day 70, not day 50.
  const put = await request("PUT", `/api/crm/reminder-rules/${rule.body.id}`, w.admin.token, { daysBefore: 10 });
  assert.equal(put.status, 200);
  await contract(w.dmcB, day(80));
  await crm.planReminders(pool, dayDate(69));
  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(69)), { sent: 0, skipped: 0 });
  await crm.planReminders(pool, dayDate(70));
  const bReminder = (await pool.query(
    "SELECT r.send_on::text FROM crm_reminders r JOIN dmc_contracts c ON c.id = r.subject_id WHERE c.agency_id = $1", [w.dmcB])).rows[0];
  assert.equal(bReminder.send_on, day(70));
});

test("S1-184c a DMC reminder leaves with that DMC's own settings, never platform mail; without settings it is not sent but recorded", { skip }, async () => {
  const w = await world();
  await mailSettings(w.dmcA);
  await booking(w.subA, w.dmcA, day(40)); // due 14 days before check-in: day 26; 7 days before: day 19
  const aRule = await request("POST", "/api/crm/reminder-rules", w.aAdmin.token, { trigger: "payment_due", daysBefore: 7 });
  assert.equal(aRule.status, 201);

  await crm.planReminders(pool, dayDate(19));
  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(19)), { sent: 1, skipped: 0 });
  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(19)), { sent: 0, skipped: 0 }, "idempotent");
  const sent = (await pool.query("SELECT id, tenant_id, function_name, to_address, subject FROM email_outbox")).rows;
  assert.equal(sent.length, 1);
  assert.equal(sent[0].tenant_id, w.dmcA);
  assert.equal(sent[0].function_name, null, "no platform function address");
  assert.equal(sent[0].to_address, w.aAgent.email);
  assert.match(sent[0].subject, /^Payment reminder /);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE tenant_id IS NULL")).rows[0].n, 0, "never platform mail");

  // A DMC with no mail settings: nothing is queued, the decision is recorded against the DMC's reminder.
  await booking(w.subB, w.dmcB, day(40));
  const bRule = await request("POST", "/api/crm/reminder-rules", w.bAdmin.token, { trigger: "payment_due", daysBefore: 7 });
  assert.equal(bRule.status, 201);
  await crm.planReminders(pool, dayDate(19));
  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(19)), { sent: 0, skipped: 1 });
  const skipped = (await pool.query(
    "SELECT state, skip_reason FROM crm_reminders WHERE owner_agency_id = $1", [w.dmcB])).rows[0];
  assert.deepEqual(skipped, { state: "skipped", skip_reason: "NO_DMC_MAIL_SETTINGS" });
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM email_outbox")).rows[0].n, 1, "nothing extra queued");

  // Audit: one send row, attributed to the rule's creator, in the DMC's own scope, pointing at the reminder.
  const audits = (await pool.query("SELECT actor_id, agency_id, action, entity_id FROM audit_logs WHERE action='crm.reminder.sent'")).rows;
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor_id, w.aAdmin.id);
  assert.equal(audits[0].agency_id, w.dmcA, "a DMC send is visible in that DMC's audit scope");
  const reminderId = (await pool.query("SELECT id FROM crm_reminders WHERE owner_agency_id = $1", [w.dmcA])).rows[0].id;
  assert.equal(audits[0].entity_id, reminderId);
});

test("S1-184d an operator payment rule covers DMC customers only, never a sub-agency", { skip }, async () => {
  const w = await world();
  const dmcBooking = await booking(w.dmcA, w.dmcA, day(40)); // The operator's customer is the DMC itself.
  const subBooking = await booking(w.subA, w.dmcA, day(40)); // A sub-agency booking must stay out of the operator's CRM.
  const rule = await request("POST", "/api/crm/reminder-rules", w.admin.token, { trigger: "payment_due", daysBefore: 7 });
  assert.equal(rule.status, 201);

  await crm.planReminders(pool, dayDate(19));
  const planned = (await pool.query("SELECT recipient_agency_id, subject_id FROM crm_reminders")).rows;
  assert.deepEqual(planned, [{ recipient_agency_id: w.dmcA, subject_id: dmcBooking }]);
  assert.equal(planned.some((r: any) => r.subject_id === subBooking), false);

  assert.deepEqual(await crm.sendDueReminders(pool, dayDate(19)), { sent: 1, skipped: 0 });
  const out = (await pool.query("SELECT tenant_id, to_address FROM email_outbox")).rows;
  assert.deepEqual(out, [{ tenant_id: null, to_address: w.aAdmin.email }], "operator reminder uses platform mail");
});

/** One reminder row in a chosen state, so the history can be read without running the worker. */
async function reminderRow(ruleId: string, ownerAgencyId: string | null, recipientAgencyId: string, state: string) {
  const rid = randomUUID();
  await pool.query(
    `INSERT INTO crm_reminders(id,rule_id,owner_agency_id,subject_type,subject_id,recipient_agency_id,period_key,send_on,state,skip_reason,sent_at)
     VALUES ($1,$2,$3,'booking',$4,$5,$6::date,$7::date,$8,$9,$10::timestamptz)`,
    [rid, ruleId, ownerAgencyId, randomUUID(), recipientAgencyId, day(20), day(19), state,
      state === "skipped" ? "NO_DMC_MAIL_SETTINGS" : null,
      state === "sent" ? dayDate(19).toISOString() : null]);
  return rid;
}

test("S1-184e the reminder history lists a DMC's own rows only, filters by rule and pages; a closed module is 403", { skip }, async () => {
  const w = await world();
  const aRule = await request("POST", "/api/crm/reminder-rules", w.aAdmin.token, { trigger: "payment_due", daysBefore: 7 });
  assert.equal(aRule.status, 201, JSON.stringify(aRule.body));
  const bRule = await request("POST", "/api/crm/reminder-rules", w.bAdmin.token, { trigger: "payment_due", daysBefore: 7 });
  assert.equal(bRule.status, 201, JSON.stringify(bRule.body));
  const pRule = await request("POST", "/api/crm/reminder-rules", w.admin.token, { trigger: "contract_ending", daysBefore: 30 });
  assert.equal(pRule.status, 201, JSON.stringify(pRule.body));

  const aSent = await reminderRow(aRule.body.id, w.dmcA, w.dmcA, "sent");
  const aSkipped = await reminderRow(aRule.body.id, w.dmcA, w.dmcA, "skipped");
  const aScheduled = await reminderRow(aRule.body.id, w.dmcA, w.dmcA, "scheduled");
  const bRow = await reminderRow(bRule.body.id, w.dmcB, w.dmcB, "scheduled");
  const pRow = await reminderRow(pRule.body.id, null, w.dmcA, "sent");
  const auditMark = Number((await pool.query("SELECT coalesce(max(id),0) AS m FROM audit_logs")).rows[0].m);

  const aList = await request("GET", "/api/crm/reminders", w.aAdmin.token);
  assert.equal(aList.status, 200, JSON.stringify(aList.body));
  assert.deepEqual([...aList.body.items.map((i: any) => i.id)].sort(), [aSent, aSkipped, aScheduled].sort(),
    "a DMC sees exactly its own rows");
  assert.equal(aList.body.total, 3);
  const byId: Record<string, any> = Object.fromEntries(aList.body.items.map((i: any) => [i.id, i]));
  assert.deepEqual({ state: byId[aSent].state, skipReason: byId[aSent].skipReason, sentAt: !!byId[aSent].sentAt },
    { state: "sent", skipReason: null, sentAt: true });
  assert.deepEqual({ state: byId[aSkipped].state, skipReason: byId[aSkipped].skipReason },
    { state: "skipped", skipReason: "NO_DMC_MAIL_SETTINGS" });
  assert.equal(byId[aScheduled].sentAt, null, "a scheduled row has no send time");
  assert.equal(byId[aSent].ruleId, aRule.body.id);
  assert.equal(byId[aSent].subjectType, "booking");
  assert.ok(byId[aSent].subjectId, "the subject is exposed so the DMC can act on the row");
  assert.ok(byId[aSent].sendOn, "the fire date is exposed");

  // Another DMC's rows are invisible, in the list and through its rule id; a platform row is not DMC A's either.
  const bList = await request("GET", "/api/crm/reminders", w.bAdmin.token);
  assert.equal(bList.status, 200);
  assert.deepEqual(bList.body.items.map((i: any) => i.id), [bRow]);
  assert.equal(bList.body.items.some((i: any) => [aSent, aSkipped, aScheduled].includes(i.id)), false);
  const viaRule = await request("GET", `/api/crm/reminders?rule=${aRule.body.id}`, w.bAdmin.token);
  assert.equal(viaRule.status, 200);
  assert.deepEqual(viaRule.body.items, [], "another tenant's rule yields nothing");

  // The operator sits outside a DMC contract and sees every scope, platform rows included.
  const all = await request("GET", "/api/crm/reminders", w.admin.token);
  assert.equal(all.status, 200);
  assert.equal(all.body.total, 5, "the operator sees the platform row too");
  assert.ok(all.body.items.some((i: any) => i.id === pRow));

  // ?rule= narrows to one rule; an unknown rule is simply empty, a malformed one is 400.
  const oneRule = await request("GET", `/api/crm/reminders?rule=${aRule.body.id}`, w.aAdmin.token);
  assert.equal(oneRule.status, 200);
  assert.equal(oneRule.body.total, 3);
  assert.deepEqual([...oneRule.body.items.map((i: any) => i.id)].sort(), [aSent, aSkipped, aScheduled].sort());
  assert.deepEqual((await request("GET", `/api/crm/reminders?rule=${randomUUID()}`, w.aAdmin.token)).body.items, []);
  assert.equal((await request("GET", "/api/crm/reminders?rule=not-a-uuid", w.aAdmin.token)).status, 400);

  // Pagination: pages are disjoint, cover the result, and total is the unpaginated count.
  const p1 = await request("GET", "/api/crm/reminders?limit=2&offset=0", w.aAdmin.token);
  const p2 = await request("GET", "/api/crm/reminders?limit=2&offset=2", w.aAdmin.token);
  assert.equal(p1.status, 200);
  assert.equal(p1.body.items.length, 2);
  assert.equal(p1.body.total, 3);
  assert.equal(p2.body.items.length, 1);
  const paged = [...p1.body.items, ...p2.body.items].map((i: any) => i.id);
  assert.equal(new Set(paged).size, 3, "no row is repeated or lost across pages");
  assert.equal((await request("GET", "/api/crm/reminders?limit=0", w.aAdmin.token)).status, 400);
  assert.equal((await request("GET", "/api/crm/reminders?limit=101", w.aAdmin.token)).status, 400);
  assert.equal((await request("GET", "/api/crm/reminders?offset=-1", w.aAdmin.token)).status, 400);

  // Reading history writes nothing.
  assert.deepEqual((await pool.query("SELECT id FROM audit_logs WHERE id > $1", [auditMark])).rows, [],
    "a history read appends no audit row");

  // A closed CRM module answers 403 on the history read as well (S1-011/S1-013).
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [w.dmcA]);
  try {
    const closed = await request("GET", "/api/crm/reminders", w.aAdmin.token);
    assert.equal(closed.status, 403, JSON.stringify(closed.body));
    assert.equal(closed.body.error, "CRM_NOT_ENABLED");
  } finally {
    await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [w.dmcA]);
  }
  assert.equal((await request("GET", "/api/crm/reminders", w.aAdmin.token)).status, 200, "opening the toggle reopens history");

  // A sub-agency user has no CRM access; an anonymous caller has none either.
  assert.equal((await request("GET", "/api/crm/reminders", w.aAgent.token)).status, 403);
  assert.equal((await request("GET", "/api/crm/reminders", null)).status, 401);

  // The unscoped session of issue #874: a NULL scope means "every book", so it must never be handed to a
  // non-platform role. The guard is historyScope, checked directly for every role (the SQL predicate is
  // dropped exactly when the scope is NULL, so this is where the leak would be).
  assert.equal(routes.historyScope({ role: "system_admin", agencyId: null }), null);
  assert.equal(routes.historyScope({ role: "back_office", agencyId: null }), null);
  assert.equal(routes.historyScope({ role: "master_agency", agencyId: w.dmcA }), w.dmcA);
  assert.throws(() => routes.historyScope({ role: "master_agency", agencyId: null }),
    (e: any) => e.status === 403 && e.message === "CRM_NOT_ENABLED",
    "an unscoped master_agency must not read the platform-wide history");
  assert.throws(() => routes.historyScope({ role: "sub_agency", agencyId: null }),
    (e: any) => e.status === 403, "the same holds for a sub_agency");

  // End to end, such a caller fails closed instead of listing every book. requireCrmModule answers first
  // today, so this guards the route rather than historyScope alone: whichever gate stands, an unscoped
  // session must never get an unscoped read. Both users_role_agency_scope and users_role_matches_agency_type
  // forbid such a row, so the block lifts them, commits the insert (the route reads it on another pooled
  // connection) and puts them back BEFORE asserting, so a failed assert cannot leave the schema relaxed.
  const uid = randomUUID();
  let res: { status: number; body: any };
  await pool.query("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_agency_scope");
  await pool.query("DROP TRIGGER IF EXISTS users_role_matches_agency_type ON users");
  try {
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'master_agency',NULL)",
      [uid, "orphan@crm3.test", hashPassword("integration-password-1")]);
    const orphan = issueSession({ sub: uid, role: "master_agency", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
    res = await request("GET", "/api/crm/reminders", orphan);
  } finally {
    await pool.query("DELETE FROM users WHERE id=$1", [uid]);
    await restoreRoleScopeConstraint();
  }
  assert.equal(res.status, 403, JSON.stringify(res.body));
  assert.equal(res.body.error, "CRM_NOT_ENABLED");
});

/**
 * Re-applies the two users scope guards the block above lifts. Idempotent, so a run that was killed while
 * the schema was relaxed heals itself on the next pass.
 */
async function restoreRoleScopeConstraint() {
  await pool.query(`DO $$ BEGIN
      ALTER TABLE users ADD CONSTRAINT users_role_agency_scope CHECK (
        (role IN ('system_admin', 'back_office') AND agency_id IS NULL) OR
        (role IN ('master_agency', 'sub_agency') AND agency_id IS NOT NULL));
    EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
  await pool.query(`DROP TRIGGER IF EXISTS users_role_matches_agency_type ON users`);
  await pool.query(`CREATE TRIGGER users_role_matches_agency_type
      BEFORE INSERT OR UPDATE OF role, agency_id ON users
      FOR EACH ROW EXECUTE FUNCTION users_role_matches_agency_type()`);
}
