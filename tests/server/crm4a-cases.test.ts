// S1-185 / S1-187 (S1.21 §4): booking cases with SLA auto-escalation and cross-DMC identity masking.
//
// A case is always tied to one booking. Stages move forward only:
//   opened → investigating → supplier_informed → resolved → closed
// The SLA target per priority is an operator setting (crm_case_sla), never a code constant. A case past
// its due time escalates in two steps: first to the assignee's manager ("authorised"), then to the DMC
// owner. The job takes an injected clock and never escalates the same case and level twice.
//
// A case about another DMC's product is visible to both sides, but the buyer never sees the seller's
// identity and the seller never sees the buyer's identity. Supplier/DMC scores are operator-only.
// Every write appends one audit row. Another tenant's case answers 404.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm4a-cases-integration-secret-at-least-32";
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

const dayDate = (n: number) => new Date(Date.now() + n * 86400000);
const day = (n: number) => dayDate(n).toISOString().slice(0, 10);

interface User { id: string; email: string; token: string }

async function world() {
  const id = () => randomUUID();
  const dmcA = id(), dmcB = id(), dmcC = id(), subA = id(), subB = id();
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id) VALUES
       ($1,'DMC Alpha','master',NULL),($2,'DMC Beta','master',NULL),($3,'DMC Gamma','master',NULL),
       ($4,'Sub Alpha','sub',$1),($5,'Sub Beta','sub',$2)`,
    [dmcA, dmcB, dmcC, subA, subB]);
  const mkUser = async (role: string, agencyId: string | null, prefix: string, managerId: string | null = null): Promise<User> => {
    const uid = id(), email = `${prefix}@crm4a.test`;
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id,manager_id) VALUES ($1,$2,$3,$4,$5,$6)",
      [uid, email, hashPassword("integration-password-1"), role, agencyId, managerId]);
    return { id: uid, email, token: issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!) };
  };
  const aOwner = await mkUser("master_agency", dmcA, "a-owner");
  const aAdmin = await mkUser("master_agency", dmcA, "a-admin", aOwner.id);
  const aAgent = await mkUser("sub_agency", subA, "a-agent", aAdmin.id);
  return {
    dmcA, dmcB, dmcC, subA, subB,
    admin: await mkUser("system_admin", null, "admin"),
    aAdmin, aOwner, aAgent,
    bAdmin: await mkUser("master_agency", dmcB, "b-admin"),
    cAdmin: await mkUser("master_agency", dmcC, "c-admin")
  };
}

/** Booking sold by a sub-agency of DMC A, product owned by DMC B ("another DMC's product"). */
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

/** Operator-set SLA targets. A case cannot invent its own target. */
async function slaSettings(priorityHours: Record<string, number>, agencyId: string | null = null) {
  for (const [priority, hours] of Object.entries(priorityHours))
    await pool.query("INSERT INTO crm_case_sla(agency_id, priority, hours) VALUES ($1,$2,$3)", [agencyId, priority, hours]);
}

const createCase = (token: string, bookingId: string, extra: Record<string, unknown> = {}) =>
  request("POST", "/api/crm/cases", token, { bookingId, subject: "Air conditioning broken", priority: "high", ...extra });

test("S1-185a a case is opened on a booking and moves forward only; invalid transitions are 400; a sub-agency has no access", { skip }, async () => {
  const w = await world();
  await slaSettings({ high: 4, normal: 24 });
  const b = await booking(w.dmcA, w.dmcB, 30);

  const created = await createCase(w.aAdmin.token, b, { assigneeId: w.aAgent.id, description: "Guest reports no AC in room 214." });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.stage, "opened");
  assert.equal(created.body.slaHours, 4, "SLA comes from the operator setting for the priority");
  assert.equal(created.body.assigneeId, w.aAgent.id);
  assert.equal(created.body.bookingId, b);

  // Forward-only stage flow.
  for (const next of ["investigating", "supplier_informed", "resolved", "closed"]) {
    const moved = await request("PATCH", `/api/crm/cases/${created.body.id}`, w.aAdmin.token, { stage: next });
    assert.equal(moved.status, 200, `${next}: ${JSON.stringify(moved.body)}`);
    assert.equal(moved.body.stage, next);
  }
  // Closed is terminal and stages cannot skip forward.
  assert.equal((await request("PATCH", `/api/crm/cases/${created.body.id}`, w.aAdmin.token, { stage: "investigating" })).status, 400);

  const second = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 20));
  assert.equal(second.status, 201);
  const skipped = await request("PATCH", `/api/crm/cases/${second.body.id}`, w.aAdmin.token, { stage: "resolved" });
  assert.equal(skipped.status, 400);
  assert.equal(skipped.body.error, "INVALID_STAGE_TRANSITION");
  assert.equal((await request("PATCH", `/api/crm/cases/${second.body.id}`, w.aAdmin.token, { stage: "nonsense" })).status, 400);

  // Every change leaves an audit row.
  const actions = (await pool.query("SELECT action FROM audit_logs WHERE entity_id IN ($1,$2) ORDER BY id", [created.body.id, second.body.id]))
    .rows.map((r: any) => r.action);
  assert.deepEqual(actions, ["crm.case.created", "crm.case.stage_changed", "crm.case.stage_changed",
    "crm.case.stage_changed", "crm.case.stage_changed", "crm.case.created"]);

  // Support lives under Reservations: a sub-agency has no access, and a case needs an existing booking.
  assert.equal((await request("GET", "/api/crm/cases", w.aAgent.token)).status, 403);
  assert.equal((await request("POST", "/api/crm/cases", w.aAdmin.token, { bookingId: randomUUID(), subject: "x", priority: "high" })).status, 404);
  assert.equal((await request("POST", "/api/crm/cases", w.aAdmin.token, { subject: "x", priority: "high" })).status, 400);
});

test("S1-185b a breached SLA escalates to the authorised user first and then to the owner, once per level", { skip }, async () => {
  const w = await world();
  await slaSettings({ high: 4 });
  const created = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 30), { assigneeId: w.aAgent.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const dueAt = new Date(created.body.dueAt);

  const cases = await import("../../server/crm/cases");
  assert.equal(typeof cases.escalateBreachedCases, "function", "escalateBreachedCases(db, now) must be exported");

  const before = await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() - 60_000));
  assert.deepEqual(before, [], "nothing escalates before the due time");

  const first = await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() + 60_000));
  assert.deepEqual(first.map((e: any) => [e.caseId, e.level, e.userId]), [[created.body.id, "authorised", w.aAdmin.id]]);
  assert.deepEqual(await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() + 120_000)), [], "never the same level twice");

  const second = await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() + 5 * 3600_000));
  assert.deepEqual(second.map((e: any) => [e.caseId, e.level, e.userId]), [[created.body.id, "owner", w.aOwner.id]]);

  const rows = (await pool.query("SELECT level, user_id FROM crm_case_escalations WHERE case_id = $1 ORDER BY id", [created.body.id])).rows;
  assert.deepEqual(rows.map((r: any) => r.level), ["authorised", "owner"]);
  const detail = await request("GET", `/api/crm/cases/${created.body.id}`, w.aAdmin.token);
  assert.equal(detail.body.escalationLevel, "owner");

  const escalations = (await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='crm.case.escalated'")).rows[0].n;
  assert.equal(escalations, 2);

  // A resolved case stops escalating.
  const other = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 25), { assigneeId: w.aAgent.id });
  assert.equal((await request("PATCH", `/api/crm/cases/${other.body.id}`, w.aAdmin.token, { stage: "investigating" })).status, 200);
  assert.equal((await request("PATCH", `/api/crm/cases/${other.body.id}`, w.aAdmin.token, { stage: "supplier_informed" })).status, 200);
  assert.equal((await request("PATCH", `/api/crm/cases/${other.body.id}`, w.aAdmin.token, { stage: "resolved" })).status, 200);
  assert.deepEqual(await cases.escalateBreachedCases(pool, new Date(Date.now() + 30 * 86400_000)), []);
});

test("S1-185 a case resolved after the read is not escalated", { skip }, async () => {
  const w = await world();
  await slaSettings({ high: 4 });
  const created = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 30), { assigneeId: w.aAgent.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const dueAt = new Date(created.body.dueAt);
  const cases = await import("../../server/crm/cases");

  // The worker reads the breached case, then another request resolves it on its own connection before the
  // worker's transaction takes the row lock.
  let injected = false;
  const racing = {
    query: async (sql: string, params?: unknown[]) => {
      const result = await pool.query(sql, params);
      if (!injected && /FROM crm_cases c/.test(sql)) {
        injected = true;
        await pool.query("UPDATE crm_cases SET stage = 'resolved', updated_at = now() WHERE id = $1", [created.body.id]);
      }
      return result;
    }
  };
  assert.deepEqual(await cases.escalateBreachedCases(racing, new Date(dueAt.getTime() + 60_000)), [],
    "a case resolved between the read and the transaction is not escalated");
  assert.equal(injected, true, "the race was actually injected");

  const count = async (sql: string, params: unknown[]) => (await pool.query(sql, params)).rows[0].n;
  assert.equal(await count("SELECT count(*)::int AS n FROM crm_case_escalations WHERE case_id = $1", [created.body.id]), 0);
  assert.equal(await count("SELECT count(*)::int AS n FROM crm_case_events WHERE case_id = $1 AND kind = 'escalated'", [created.body.id]), 0);
  assert.equal((await pool.query("SELECT escalation_level FROM crm_cases WHERE id = $1", [created.body.id])).rows[0].escalation_level, "none");
});

test("S1-185c cases with the nearest check-in come first; another tenant's case is 404", { skip }, async () => {
  const w = await world();
  await slaSettings({ high: 4 });
  const far = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 40), { subject: "Far", priority: "high", assigneeId: w.aAgent.id });
  const near = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 2), { subject: "Near", priority: "high", assigneeId: w.aAgent.id });
  assert.equal(far.status, 201);
  assert.equal(near.status, 201);

  const list = await request("GET", "/api/crm/cases", w.aAdmin.token);
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items.map((c: any) => c.subject), ["Near", "Far"]);

  const foreign = await request("GET", `/api/crm/cases/${far.body.id}`, w.cAdmin.token);
  assert.equal(foreign.status, 404);
  assert.equal((await request("PATCH", `/api/crm/cases/${far.body.id}`, w.cAdmin.token, { stage: "investigating" })).status, 404);
  assert.deepEqual((await request("GET", "/api/crm/cases", w.cAdmin.token)).body.items, []);

  // The operator sees every tenant's cases.
  assert.equal((await request("GET", "/api/crm/cases", w.admin.token)).body.items.length, 2);
});

test("S1-187 a case about another DMC's product hides each side's identity from the other; scores stay operator-only", { skip }, async () => {
  const w = await world();
  await slaSettings({ high: 4 });
  const b = await booking(w.dmcA, w.dmcB, 5);
  const created = await createCase(w.aAdmin.token, b, { assigneeId: w.aAgent.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  const buyerView = await request("GET", `/api/crm/cases/${created.body.id}`, w.aAdmin.token);
  assert.equal(buyerView.status, 200);
  assert.equal(buyerView.body.seller.masked, true);
  assert.equal(buyerView.body.seller.name, null);
  assert.equal(buyerView.body.seller.agencyId, null);
  assert.equal(buyerView.body.buyer.masked, false);
  assert.doesNotMatch(buyerView.raw, /DMC Beta/);
  assert.doesNotMatch(buyerView.raw, new RegExp(w.dmcB));

  const sellerView = await request("GET", `/api/crm/cases/${created.body.id}`, w.bAdmin.token);
  assert.equal(sellerView.status, 200);
  assert.equal(sellerView.body.buyer.masked, true);
  assert.equal(sellerView.body.buyer.name, null);
  assert.equal(sellerView.body.buyer.agencyId, null);
  assert.equal(sellerView.body.seller.masked, false);
  for (const secret of [w.dmcA, w.subA, "DMC Alpha", "Sub Alpha"])
    assert.doesNotMatch(sellerView.raw, new RegExp(secret));

  // Scores are the operator's data, never a tenant's.
  const operatorView = await request("GET", `/api/crm/cases/${created.body.id}`, w.admin.token);
  assert.equal(operatorView.body.buyer.masked, false);
  assert.equal(operatorView.body.seller.masked, false);
  assert.equal(operatorView.body.buyer.name, "DMC Alpha");
  assert.equal(operatorView.body.seller.name, "DMC Beta");
  assert.ok(operatorView.body.scores && typeof operatorView.body.scores.supplier === "number");
  assert.equal(buyerView.body.scores, undefined);
  assert.equal(sellerView.body.scores, undefined);

  // A same-tenant case (own hotel) is not masked for its owner.
  const ownHotel = await booking(w.dmcA, w.dmcA, 10);
  const own = await createCase(w.aAdmin.token, ownHotel, { priority: "high", assigneeId: w.aAgent.id });
  assert.equal(own.status, 201);
  const ownView = await request("GET", `/api/crm/cases/${own.body.id}`, w.aAdmin.token);
  assert.equal(ownView.body.seller.masked, false);
  assert.equal(ownView.body.seller.name, "DMC Alpha");
});

test("S1-185d the SLA target is an operator setting: audited, 1-720 h, platform default plus agency override", { skip }, async () => {
  const w = await world();
  const b1 = await booking(w.dmcA, w.dmcB, 10);
  // Nothing configured: a case refuses to invent its own target.
  const unset = await createCase(w.aAdmin.token, b1);
  assert.equal(unset.status, 400);
  assert.equal(unset.body.error, "SLA_NOT_CONFIGURED");

  // A DMC (and its sub-agencies) cannot read or write the operator setting.
  assert.equal((await request("GET", "/api/crm/case-sla", w.aAdmin.token)).status, 403);
  assert.equal((await request("PUT", "/api/crm/case-sla", w.aAdmin.token, { high: 6 })).status, 403);
  assert.equal((await request("GET", "/api/crm/case-sla", w.aAgent.token)).status, 403);

  // The platform rows are the default for every book.
  const put = await request("PUT", "/api/crm/case-sla", w.admin.token, { high: 6, normal: 24 });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.deepEqual(put.body.hours, { low: null, normal: 24, high: 6 });
  const created = await createCase(w.aAdmin.token, b1);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.slaHours, 6, "a new case takes the platform default");

  // An agency row overrides the platform default for that DMC only.
  assert.equal((await request("PUT", "/api/crm/case-sla", w.admin.token, { agencyId: w.dmcA, high: 2 })).status, 200);
  assert.equal((await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 11))).body.slaHours, 2);
  const otherBook = await createCase(w.bAdmin.token, await booking(w.dmcB, w.dmcA, 12));
  assert.equal(otherBook.status, 201, JSON.stringify(otherBook.body));
  assert.equal(otherBook.body.slaHours, 6, "another DMC keeps the platform default");

  const list = await request("GET", "/api/crm/case-sla", w.admin.token);
  assert.deepEqual(list.body.platform, { low: null, normal: 24, high: 6 });
  assert.deepEqual(list.body.agencies.map((a: any) => [a.agencyId, a.priority, a.hours]), [[w.dmcA, "high", 2]]);
  const scoped = await request("GET", `/api/crm/case-sla?agencyId=${w.dmcA}`, w.admin.token);
  assert.deepEqual(scoped.body.agencies.map((a: any) => [a.priority, a.hours]), [["high", 2]]);

  // 1-720, integers, and only real DMC agencies.
  for (const bad of [0, 721, 1.5, "4", null])
    assert.equal((await request("PUT", "/api/crm/case-sla", w.admin.token, { high: bad })).status, 400, `high=${bad}`);
  assert.equal((await request("PUT", "/api/crm/case-sla", w.admin.token, {})).status, 400);
  assert.equal((await request("PUT", "/api/crm/case-sla", w.admin.token, { agencyId: "nope", high: 5 })).status, 400);
  assert.equal((await request("PUT", "/api/crm/case-sla", w.admin.token, { agencyId: randomUUID(), high: 5 })).status, 404);
  assert.equal((await request("PUT", "/api/crm/case-sla", w.admin.token, { agencyId: w.subA, high: 5 })).status, 404);

  // One audit row per changed priority, with the value it replaced.
  const rows = (await pool.query(
    "SELECT entity_id, agency_id, before, after FROM audit_logs WHERE action = 'crm.case_sla.updated' ORDER BY id")).rows;
  assert.equal(rows.length, 3, JSON.stringify(rows));
  assert.equal(rows[0].entity_id, "00000000-0000-4000-8000-000000000001");
  assert.equal(rows[0].agency_id, null);
  assert.equal(rows[0].before.hours, null);
  assert.deepEqual(rows.map((r: any) => [r.after.priority, r.after.hours]), [["normal", 24], ["high", 6], ["high", 2]]);
  assert.equal(rows[2].entity_id, w.dmcA, "the agency row is audited against that DMC");
  assert.equal(rows[2].agency_id, w.dmcA);
  assert.equal(rows[2].before.hours, null);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_case_sla WHERE agency_id IS NULL")).rows[0].n, 2,
    "two platform rows after two updates; the third priority stays unset");
});

test("S1-185e an escalation whose audit write fails leaves no level row and no partial case state", { skip }, async () => {
  const w = await world();
  await slaSettings({ high: 4 });
  const created = await createCase(w.aAdmin.token, await booking(w.dmcA, w.dmcB, 30), { assigneeId: w.aAgent.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const dueAt = new Date(created.body.dueAt);
  const cases = await import("../../server/crm/cases");

  await pool.query("DROP TRIGGER IF EXISTS crm4a_fail_escalation_audit ON audit_logs");
  await pool.query(`CREATE OR REPLACE FUNCTION crm4a_fail_escalation_audit() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.action = 'crm.case.escalated' THEN RAISE EXCEPTION 'audit write refused'; END IF;
      RETURN NEW;
    END $$`);
  await pool.query(`CREATE TRIGGER crm4a_fail_escalation_audit BEFORE INSERT ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION crm4a_fail_escalation_audit()`);
  try {
    assert.deepEqual(await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() + 60_000)), [],
      "a case whose writes fail is not reported as escalated");
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS crm4a_fail_escalation_audit ON audit_logs");
    await pool.query("DROP FUNCTION IF EXISTS crm4a_fail_escalation_audit()");
  }

  // Nothing survived the rollback: no level row, no case level, no timeline entry, no audit row.
  const count = async (sql: string, params: unknown[]) => (await pool.query(sql, params)).rows[0].n;
  assert.equal(await count("SELECT count(*)::int AS n FROM crm_case_escalations WHERE case_id = $1", [created.body.id]), 0);
  assert.equal(await count("SELECT count(*)::int AS n FROM crm_case_events WHERE case_id = $1 AND kind = 'escalated'", [created.body.id]), 0);
  assert.equal(await count("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'crm.case.escalated'", []), 0);
  assert.equal((await pool.query("SELECT escalation_level FROM crm_cases WHERE id = $1", [created.body.id])).rows[0].escalation_level, "none");

  // The next tick retries from a clean state and escalates once.
  const first = await cases.escalateBreachedCases(pool, new Date(dueAt.getTime() + 60_000));
  assert.deepEqual(first.map((e: any) => [e.caseId, e.level, e.userId]), [[created.body.id, "authorised", w.aAdmin.id]]);
  assert.equal(await count("SELECT count(*)::int AS n FROM crm_case_escalations WHERE case_id = $1", [created.body.id]), 1);
});
