// S1-185 / S1-187 (S1.21 §4) — gaps left by the CRM4a/CRM4b specs.
//
// CRM4a pins the happy path of the stage flow and the two-step escalation with an assignee present.
// This file pins the three behaviours the spec states but no test asserted:
//   - a case without an assignee escalates straight to the DMC owner, once;
//   - an assignee outside the buyer's book is refused, so escalation never leaves the tenant;
//   - the counter-party may read a case but never move it, and no list payload carries a name or a score.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm4c-cases-integration-secret-at-least-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.MAIL_WORKER = "off";
process.env.CRM_STALL_WORKER = "off";
process.env.CRM_CASE_WORKER = "off";

let pool: any, server: Server, base: string;
let hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function request(method: string, path: string, token: string | null, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await r.text();
  return { status: r.status, body: (r.headers.get("content-type") ?? "").includes("json") ? JSON.parse(raw) : raw, raw };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip && server) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE crm_case_escalations, crm_case_events, crm_cases, crm_case_sla,
    bookings, rate_plans, rooms, hotels, audit_logs, agencies, users CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

interface User { id: string; email: string; token: string }

async function world() {
  const id = () => randomUUID();
  const dmcA = id(), dmcB = id(), subA = id();
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
       ($1,'DMC Alpha','master',NULL),($2,'DMC Beta','master',NULL),($3,'Sub Alpha','sub',$1)`,
    [dmcA, dmcB, subA]);
  const mkUser = async (role: string, agencyId: string | null, prefix: string, managerId: string | null = null): Promise<User> => {
    const uid = id(), email = `${prefix}@crm4c.test`;
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id,manager_id) VALUES ($1,$2,$3,$4,$5,$6)",
      [uid, email, hashPassword("integration-password-1"), role, agencyId, managerId]);
    return { id: uid, email, token: issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!) };
  };
  const aOwner = await mkUser("master_agency", dmcA, "a-owner");
  const aAdmin = await mkUser("master_agency", dmcA, "a-admin", aOwner.id);
  return {
    dmcA, dmcB, subA, aOwner, aAdmin,
    admin: await mkUser("system_admin", null, "admin"),
    aAgent: await mkUser("sub_agency", subA, "a-agent", aAdmin.id),
    bAdmin: await mkUser("master_agency", dmcB, "b-admin")
  };
}

/** Booking sold by a sub-agency of DMC A on a hotel owned by DMC B. */
async function booking(buyerDmc: string, sellerDmc: string, checkInDays: number) {
  const subAgency = (await pool.query("SELECT id FROM agencies WHERE parent_agency_id = $1", [buyerDmc])).rows[0].id;
  const h = randomUUID(), r = randomUUID(), p = randomUUID(), b = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Beta Bay Hotel','Antalya','active')", [h, sellerDmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES ($1,$2,'BB','EUR','{}'::jsonb)", [p, r]);
  await pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
     VALUES ($1,$2,$3,$4,$5,$6::date,($6::date + 2),1,100,'EUR','approved','Ada','Yilmaz')`,
    [b, "B-" + b.slice(0, 8), subAgency, h, p, day(checkInDays)]);
  return b;
}

async function sla(priority: string, hours: number) {
  await pool.query("INSERT INTO crm_case_sla(agency_id, priority, hours) VALUES (NULL,$1,$2)", [priority, hours]);
}

const createCase = (token: string, bookingId: string, extra: Record<string, unknown> = {}) =>
  request("POST", "/api/crm/cases", token, { bookingId, subject: "Air conditioning broken", priority: "high", ...extra });

test("S1-185b a case with no assignee escalates straight to the DMC owner, once", { skip }, async () => {
  const w = await world();
  await sla("high", 4);
  const created = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 20));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.assigneeId, null);
  const dueAt = new Date(created.body.dueAt);

  const cases = await import("../../server/crm/cases");
  const first = await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() + 60_000));
  assert.deepEqual(first.map((e: any) => [e.caseId, e.level, e.userId]), [[created.body.id, "owner", w.aOwner.id]]);
  assert.deepEqual(await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() + 2 * 3600_000)), [],
    "the owner is told once, not once per SLA period");

  const rows = (await pool.query("SELECT level, user_id FROM crm_case_escalations WHERE case_id = $1", [created.body.id])).rows;
  assert.deepEqual(rows.map((r: any) => [r.level, r.user_id]), [["owner", w.aOwner.id]]);
  const detail = await request("GET", `/api/crm/cases/${created.body.id}`, w.aAdmin.token);
  assert.equal(detail.body.escalationLevel, "owner");
  const audited = (await pool.query(
    "SELECT count(*)::int AS n FROM audit_logs WHERE action='crm.case.escalated' AND entity_id=$1", [created.body.id])).rows[0].n;
  assert.equal(audited, 1);
});

test("S1-185a an assignee outside the buyer's book is refused and writes nothing", { skip }, async () => {
  const w = await world();
  await sla("high", 4);
  const b = await booking(w.dmcA, w.dmcB, 20);

  const refused = await createCase(w.aAdmin.token, b, { assigneeId: w.bAdmin.id });
  assert.equal(refused.status, 404, "another DMC's user is never the assignee");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_cases")).rows[0].n, 0);

  // The buyer's own sub-agency user is inside the book and accepted.
  const accepted = await createCase(w.aAdmin.token, b, { assigneeId: w.aAgent.id });
  assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
  assert.equal(accepted.body.assigneeId, w.aAgent.id);
});

test("S1-187 the counter-party reads a case but cannot move it; no list payload carries names or scores", { skip }, async () => {
  const w = await world();
  await sla("high", 4);
  const created = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 20), { assigneeId: w.aAgent.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  // Detail masking and operator-only scores are CRM4a's test; here the seller may read the case only.
  assert.equal((await request("GET", `/api/crm/cases/${created.body.id}`, w.bAdmin.token)).status, 200);

  const moved = await request("PATCH", `/api/crm/cases/${created.body.id}`, w.bAdmin.token, { stage: "investigating" });
  assert.equal(moved.status, 404, "only the book that opened the case moves it");
  assert.equal((await request("GET", `/api/crm/cases/${created.body.id}`, w.aAdmin.token)).body.stage, "opened");

  for (const [who, token, secret] of [["buyer", w.aAdmin.token, "DMC Beta"], ["seller", w.bAdmin.token, "DMC Alpha"],
                                      ["operator", w.admin.token, "DMC Alpha"]] as const) {
    const list = await request("GET", "/api/crm/cases", token);
    assert.equal(list.status, 200, who);
    assert.equal(list.body.items.length, 1, who);
    for (const key of ["buyer", "seller", "scores", "description"])
      assert.equal(list.body.items[0][key], undefined, `${who} list leaks ${key}`);
    assert.doesNotMatch(list.raw, new RegExp(secret), who);
  }
});
