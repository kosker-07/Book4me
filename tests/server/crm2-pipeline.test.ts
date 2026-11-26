// CRM2 (S1-182, S1-183): sales pipeline. Stages lead → meeting → offer → agreement → active_customer,
// or lost with a mandatory reason; owner + next step per stage; an item that sits in one stage longer than
// the operator-set duration is flagged and escalated to its owner, then to that owner's manager.
// A DMC sees only its own sub-agencies' opportunities (another DMC's row answers 404); every change is audited.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm2-pipeline-secret-at-least-32-chars";

let pool: any, server: Server, base = "";
let pipeline: any;
const PW = "crm2-password-1";
const ids = { dmcA: randomUUID(), dmcB: randomUUID(), subA1: randomUUID(), subA2: randomUUID(), subB1: randomUUID(),
  pkgA: randomUUID(), pkgB: randomUUID() };

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

const login = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return (r.body as { token: string }).token as string;
};

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  pipeline = await import("../../server/crm/pipeline");
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  const { hashPassword } = await import("../../server/security");
  await pool.query(`TRUNCATE agencies, users, packages, package_modules, agency_module_toggles,
    crm_opportunities, crm_settings, crm_stall_escalations, audit_logs, idempotency_keys, login_attempts CASCADE`);
  for (const [id, name, type, parent] of [
    [ids.dmcA, "CRM DMC A", "master", null],
    [ids.dmcB, "CRM DMC B", "master", null],
    [ids.subA1, "CRM Sub A1", "sub", ids.dmcA],
    [ids.subA2, "CRM Sub A2", "sub", ids.dmcA],
    [ids.subB1, "CRM Sub B1", "sub", ids.dmcB]
  ] as const) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  for (const [id, name] of [[ids.pkgA, "CRM package A"], [ids.pkgB, "CRM package B"]] as const)
    await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [id, name]);
  await pool.query("UPDATE agencies SET package_id=$1, contract_services='{hotel,crm}' WHERE id=$2", [ids.pkgA, ids.dmcA]);
  await pool.query("UPDATE agencies SET package_id=$1, contract_services='{hotel,crm}' WHERE id=$2", [ids.pkgB, ids.dmcB]);
  for (const pkg of [ids.pkgA, ids.pkgB]) {
    await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'crm',true)", [pkg]);
  }
  // The operator opens the CRM module per DMC (S1.3: "CRM only if the operator opens it").
  for (const dmc of [ids.dmcA, ids.dmcB])
    await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'crm',true)", [dmc]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','crm') ON CONFLICT DO NOTHING");
  const adminA = randomUUID(), salesA = randomUUID();
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'crm-admin-a@test.local',$3,'master_agency',$4),
       ($2,'crm-sales-a@test.local',$3,'master_agency',$4),
       ($5,'crm-admin-b@test.local',$3,'master_agency',$6),
       ($7,'crm-operator@test.local',$3,'system_admin',NULL),
       ($8,'crm-sub-a@test.local',$3,'sub_agency',$9)`,
    [adminA, salesA, hashPassword(PW), ids.dmcA, randomUUID(), ids.dmcB, randomUUID(), randomUUID(), ids.subA1]);
  // S1-183: the owner's manager is the second escalation step.
  await pool.query("UPDATE users SET manager_id=$1 WHERE email='crm-sales-a@test.local'", [adminA]);
});
const userId = async (email: string) => (await pool.query("SELECT id FROM users WHERE email=$1", [email])).rows[0].id;

const create = async (token: string, over: Record<string, unknown> = {}) =>
  call("POST", "/api/crm/opportunities", {
    accountAgencyId: ids.subA1, name: "Antalya summer block", ownerId: await userId("crm-sales-a@test.local"),
    nextStep: "Send price list", ...over }, token);

test("S1-182: an opportunity stores stage, owner, next step and its stage date", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const mark = await auditMark();
  const r = await create(token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const row = (await pool.query(
    "SELECT agency_id, account_agency_id, stage, owner_id, next_step, stage_since FROM crm_opportunities WHERE id=$1",
    [r.body.id])).rows[0];
  assert.ok(row, "the opportunity row exists");
  assert.equal(row.agency_id, ids.dmcA, "the book is the DMC that owns the account");
  assert.equal(row.account_agency_id, ids.subA1);
  assert.equal(row.stage, "lead");
  assert.equal(row.owner_id, await userId("crm-sales-a@test.local"));
  assert.equal(row.next_step, "Send price list");
  assert.ok(row.stage_since, "the stage entry date is set on create");
  const actions = (await auditsSince(mark)).map((a: any) => a.action);
  assert.ok(actions.includes("crm.opportunity_created"), `audit row expected, got ${actions.join(",")}`);
});

test("S1-182: an invalid stage or a skipped transition is refused and nothing is written", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  assert.equal((await create(token, { stage: "bogus" })).status, 400, "unknown stage");
  const created = await create(token);
  assert.equal(created.status, 201);
  const before = (await pool.query("SELECT stage, stage_since FROM crm_opportunities WHERE id=$1", [created.body.id])).rows[0];
  const skipped = await call("PATCH", `/api/crm/opportunities/${created.body.id}`, { stage: "agreement" }, token);
  assert.equal(skipped.status, 400, JSON.stringify(skipped.body));
  assert.equal(skipped.body.error, "INVALID_TRANSITION");
  const afterRow = (await pool.query("SELECT stage, stage_since FROM crm_opportunities WHERE id=$1", [created.body.id])).rows[0];
  assert.deepEqual(afterRow, before, "a refused transition writes nothing");
  const ok = await call("PATCH", `/api/crm/opportunities/${created.body.id}`, { stage: "meeting" }, token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.stage, "meeting");
  const moved = (await pool.query("SELECT stage, stage_since FROM crm_opportunities WHERE id=$1", [created.body.id])).rows[0];
  assert.equal(moved.stage, "meeting");
  assert.ok(moved.stage_since >= before.stage_since, "moving stage restarts the stage clock");
});

test("S1-182: lost needs a reason from the fixed list, and 'other' needs a note", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token);
  const id = created.body.id;
  const noReason = await call("PATCH", `/api/crm/opportunities/${id}`, { stage: "lost" }, token);
  assert.equal(noReason.status, 400);
  assert.equal(noReason.body.error, "LOST_REASON_REQUIRED");
  assert.equal((await pool.query("SELECT stage, lost_reason FROM crm_opportunities WHERE id=$1", [id])).rows[0].stage, "lead",
    "nothing is written without the reason");
  assert.equal((await call("PATCH", `/api/crm/opportunities/${id}`, { stage: "lost", lostReason: "cheaper" }, token)).status, 400,
    "a reason outside the list is refused");
  const otherNoNote = await call("PATCH", `/api/crm/opportunities/${id}`, { stage: "lost", lostReason: "other" }, token);
  assert.equal(otherNoNote.status, 400, "other requires a note");
  const ok = await call("PATCH", `/api/crm/opportunities/${id}`, { stage: "lost", lostReason: "other", lostNote: "Budget moved to 2027" }, token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const row = (await pool.query("SELECT stage, lost_reason, lost_note FROM crm_opportunities WHERE id=$1", [id])).rows[0];
  assert.deepEqual(row, { stage: "lost", lost_reason: "other", lost_note: "Budget moved to 2027" });
  // A lost item is terminal: it cannot move back into the pipeline.
  assert.equal((await call("PATCH", `/api/crm/opportunities/${id}`, { stage: "offer" }, token)).status, 400);
});

test("S1-183: an overdue item escalates to the owner, then to the owner's manager, exactly once", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token);
  const id = created.body.id;
  const operator = await login("crm-operator@test.local");
  const setting = await call("PUT", `/api/admin/crm/settings/${ids.dmcA}`, { stallDays: 10 }, operator);
  assert.equal(setting.status, 200, JSON.stringify(setting.body));
  assert.equal(setting.body.stallDays, 10);

  const now = new Date("2026-03-01T09:00:00Z");
  const stale = new Date(now.getTime() - 11 * 86400000);
  await pool.query("UPDATE crm_opportunities SET stage_since=$2 WHERE id=$1", [id, stale]);

  const first = await pipeline.escalateStalledOpportunities(pool, now);
  assert.equal(first.length, 1, JSON.stringify(first));
  assert.equal(first[0].level, "owner");
  assert.equal(first[0].userId, await userId("crm-sales-a@test.local"));
  assert.deepEqual(await pipeline.escalateStalledOpportunities(pool, now), [], "a second run never escalates twice");

  const later = new Date(now.getTime() + 11 * 86400000);
  const second = await pipeline.escalateStalledOpportunities(pool, later);
  assert.equal(second.length, 1, JSON.stringify(second));
  assert.equal(second[0].level, "manager");
  assert.equal(second[0].userId, await userId("crm-admin-a@test.local"));

  // A fresh item is quiet, and a terminal stage is never escalated.
  await pool.query("UPDATE crm_opportunities SET stage_since=$2 WHERE id=$1", [id, later]);
  assert.deepEqual(await pipeline.escalateStalledOpportunities(pool, later), []);
  await pool.query("UPDATE crm_opportunities SET stage='lost', lost_reason='price' WHERE id=$1", [id]);
  assert.deepEqual(await pipeline.escalateStalledOpportunities(pool, new Date(later.getTime() + 400 * 86400000)), [],
    "a lost item is not escalated");
});

test("S1-183: the flagged view marks stalled items without writing", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token);
  await pool.query("UPDATE crm_opportunities SET stage_since=now() - interval '20 days' WHERE id=$1", [created.body.id]);
  const mark = await auditMark();
  const list = await call("GET", "/api/crm/opportunities", undefined, token);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const item = list.body.items.find((o: any) => o.id === created.body.id);
  assert.ok(item, "the DMC's own item is listed");
  assert.equal(item.stalled, true, "an item past the duration is flagged");
  assert.ok(item.stageDays >= 20);
  assert.deepEqual(await auditsSince(mark), [], "reading the list writes no audit rows");
});

test("S1-182: another DMC's opportunity answers 404 for read and write, the operator sees both books", { skip }, async () => {
  const tokenA = await login("crm-admin-a@test.local");
  const tokenB = await login("crm-admin-b@test.local");
  const created = await create(tokenA);
  const id = created.body.id;
  assert.equal((await call("GET", `/api/crm/opportunities/${id}`, undefined, tokenB)).status, 404);
  assert.equal((await call("PATCH", `/api/crm/opportunities/${id}`, { nextStep: "hijack" }, tokenB)).status, 404);
  const before = (await pool.query("SELECT next_step FROM crm_opportunities WHERE id=$1", [id])).rows[0];
  assert.equal(before.next_step, "Send price list", "a refused write changes nothing");
  // A DMC may only open an opportunity on its own sub-agency.
  assert.equal((await create(tokenA, { accountAgencyId: ids.subB1 })).status, 404, "another DMC's sub is not an account");
  const bList = await call("GET", "/api/crm/opportunities", undefined, tokenB);
  assert.equal(bList.body.items.length, 0, "DMC B's book stays empty");
  const operator = await login("crm-operator@test.local");
  const all = await call("GET", "/api/crm/opportunities", undefined, operator);
  assert.equal(all.status, 200);
  assert.ok(all.body.items.some((o: any) => o.id === id), "the operator sees every DMC's book");
});

test("S1-182: the CRM module stays closed until the operator opens it for the DMC", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  try {
    const list = await call("GET", "/api/crm/opportunities", undefined, token);
    assert.equal(list.status, 403, JSON.stringify(list.body));
    assert.equal(list.body.error, "CRM_NOT_ENABLED");
    const write = await create(token);
    assert.equal(write.status, 403, JSON.stringify(write.body));
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_opportunities")).rows[0].n, 0, "a closed module writes nothing");
  } finally {
    await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  }
  assert.equal((await create(token)).status, 201, "opening the toggle opens the module");
});

test("S1-182: each change appends one audit row with before and after", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token);
  const mark = await auditMark();
  await call("PATCH", `/api/crm/opportunities/${created.body.id}`, { stage: "meeting", nextStep: "Book the call" }, token);
  const rows = await auditsSince(mark);
  assert.equal(rows.length, 1, JSON.stringify(rows.map((r: any) => r.action)));
  assert.equal(rows[0].action, "crm.opportunity_updated");
  assert.equal(rows[0].entity_type, "crm_opportunity");
  assert.equal(rows[0].entity_id, created.body.id);
  assert.equal(rows[0].after.stage, "meeting");
  assert.equal(rows[0].before.stage, "lead");
});

test("S1-182: the owner must be a user of the caller's DMC, and owner defaults to the caller", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const mark = await auditMark();
  const foreignOwner = await userId("crm-admin-b@test.local");
  const refused = await create(token, { ownerId: foreignOwner });
  assert.equal(refused.status, 404, JSON.stringify(refused.body));
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_opportunities")).rows[0].n, 0,
    "an owner from another DMC writes nothing");
  assert.deepEqual(await auditsSince(mark), [], "a refused create writes no audit row");

  const created = await create(token, { ownerId: undefined });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const row = (await pool.query("SELECT owner_id FROM crm_opportunities WHERE id=$1", [created.body.id])).rows[0];
  assert.equal(row.owner_id, await userId("crm-admin-a@test.local"), "the owner defaults to the caller (S1-183 needs one)");
});

test("S1-182: lost is refused from a terminal stage", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token);
  const id = created.body.id;
  for (const stage of ["meeting", "offer", "agreement", "active_customer"])
    assert.equal((await call("PATCH", `/api/crm/opportunities/${id}`, { stage }, token)).status, 200, stage);
  const lost = await call("PATCH", `/api/crm/opportunities/${id}`, { stage: "lost", lostReason: "price" }, token);
  assert.equal(lost.status, 400, JSON.stringify(lost.body));
  assert.equal(lost.body.error, "INVALID_TRANSITION");
  assert.equal((await pool.query("SELECT stage FROM crm_opportunities WHERE id=$1", [id])).rows[0].stage, "active_customer",
    "a won deal is terminal");
});

test("S1-182: lostReason/lostNote without stage:'lost', and a no-op stage, are refused without an audit row", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token);
  const id = created.body.id;
  const mark = await auditMark();
  for (const body of [{ lostReason: "price" }, { lostNote: "note" }, { nextStep: "x", lostReason: "price" }, { stage: "lead" }]) {
    const r = await call("PATCH", `/api/crm/opportunities/${id}`, body, token);
    assert.equal(r.status, 400, JSON.stringify(body) + " -> " + JSON.stringify(r.body));
  }
  const row = (await pool.query("SELECT stage, next_step, lost_reason FROM crm_opportunities WHERE id=$1", [id])).rows[0];
  assert.deepEqual(row, { stage: "lead", next_step: "Send price list", lost_reason: null });
  assert.deepEqual(await auditsSince(mark), [], "refused no-op patches write no audit rows");
  const ok = await call("PATCH", `/api/crm/opportunities/${id}`, { nextStep: "Call the sub-agency" }, token);
  assert.equal(ok.status, 200, "a real partial update still works");
});

test("S1-182: closing the CRM module also blocks single-opportunity reads", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token);
  assert.equal(created.status, 201);
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  try {
    const read = await call("GET", `/api/crm/opportunities/${created.body.id}`, undefined, token);
    assert.equal(read.status, 403, JSON.stringify(read.body));
    assert.equal(read.body.error, "CRM_NOT_ENABLED");
  } finally {
    await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  }
  assert.equal((await call("GET", `/api/crm/opportunities/${created.body.id}`, undefined, token)).status, 200,
    "opening the toggle reopens reads");
});

async function auditMark() {
  return Number((await pool.query("SELECT coalesce(max(id),0) AS m FROM audit_logs")).rows[0].m);
}
async function auditsSince(mark: number) {
  return (await pool.query(
    "SELECT action, entity_type, entity_id, before, after FROM audit_logs WHERE id > $1 ORDER BY id", [mark])).rows;
}

// S1-183: a DMC sets its own stall days through the DMC-facing route; the operator route stays as it is.
const settings = (token: string) => call("GET", "/api/crm/settings", undefined, token);

test("S1-183d a DMC reads and sets its own stall days within bounds, and the flag follows the new value", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const read = await settings(token);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(read.body.agencyId, ids.dmcA, "the settings are the caller's own agency");
  assert.equal(read.body.stallDays, pipeline.DEFAULT_STALL_DAYS, "with no row the default applies");

  const written = await call("PUT", "/api/crm/settings", { stallDays: 5 }, token);
  assert.equal(written.status, 200, JSON.stringify(written.body));
  assert.deepEqual(written.body, { agencyId: ids.dmcA, stallDays: 5 });
  assert.deepEqual((await settings(token)).body, { agencyId: ids.dmcA, stallDays: 5 }, "the write is readable back");
  assert.equal((await pool.query("SELECT stall_days FROM crm_settings WHERE agency_id=$1", [ids.dmcA])).rows[0].stall_days, 5);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_settings WHERE agency_id=$1", [ids.dmcA])).rows[0].n, 1,
    "a second write updates the same row");

  // The boundary values on both sides of the allowed range.
  assert.equal((await call("PUT", "/api/crm/settings", { stallDays: 1 }, token)).status, 200);
  assert.equal((await call("PUT", "/api/crm/settings", { stallDays: 365 }, token)).status, 200);
  // Out of bounds and non-integers are refused and the stored value does not move.
  for (const bad of [0, 366, -1, 1.5, "5", null, undefined]) {
    const r = await call("PUT", "/api/crm/settings", bad === undefined ? {} : { stallDays: bad }, token);
    assert.equal(r.status, 400, `${JSON.stringify(bad)} -> ${r.status} ${JSON.stringify(r.body)}`);
    assert.equal(r.body.error, "INVALID_STALL_DAYS");
  }
  assert.equal((await pool.query("SELECT stall_days FROM crm_settings WHERE agency_id=$1", [ids.dmcA])).rows[0].stall_days, 365,
    "a refused write changes nothing");

  // The stall flag uses the value the DMC just set: 10 days old is stalled at 5, quiet at 20.
  const created = await create(token);
  await pool.query("UPDATE crm_opportunities SET stage_since=now() - interval '10 days' WHERE id=$1", [created.body.id]);
  await call("PUT", "/api/crm/settings", { stallDays: 5 }, token);
  let list = await call("GET", "/api/crm/opportunities", undefined, token);
  assert.equal(list.body.items.find((o: any) => o.id === created.body.id).stalled, true, "10 days is past 5");
  await call("PUT", "/api/crm/settings", { stallDays: 20 }, token);
  list = await call("GET", "/api/crm/opportunities", undefined, token);
  assert.equal(list.body.items.find((o: any) => o.id === created.body.id).stalled, false, "10 days is inside 20");

  // And the escalation job reads the same value: at 5 the 10-day item goes to its owner.
  await call("PUT", "/api/crm/settings", { stallDays: 5 }, token);
  const now = new Date("2026-03-01T09:00:00Z");
  await pool.query("UPDATE crm_opportunities SET stage_since=$2 WHERE id=$1",
    [created.body.id, new Date(now.getTime() - 10 * 86400000)]);
  const escalated = await pipeline.escalateStalledOpportunities(pool, now);
  assert.equal(escalated.length, 1, JSON.stringify(escalated));
  assert.equal(escalated[0].level, "owner");

  // One audit row per accepted write, in the operator-visible NULL scope like the operator route, naming the target.
  const audits = (await pool.query("SELECT action, agency_id, after FROM audit_logs WHERE action='crm.settings_updated' ORDER BY id")).rows;
  assert.equal(audits.length, 6, `one row per accepted write, got ${audits.length}`);
  assert.equal(audits[audits.length - 1].after.stallDays, 5);
});

test("S1-183d a DMC cannot read or write another agency's settings, and a sub-agency role gets 403", { skip }, async () => {
  const tokenA = await login("crm-admin-a@test.local");
  const tokenB = await login("crm-admin-b@test.local");
  const operator = await login("crm-operator@test.local");

  // DMC B seeds its own row so A cannot reach it by accident of absence.
  assert.equal((await call("PUT", "/api/crm/settings", { stallDays: 21 }, tokenB)).status, 200);
  assert.deepEqual((await settings(tokenB)).body, { agencyId: ids.dmcB, stallDays: 21 });

  // A cannot name B's agency in any way: the body carries no agency id and the route takes no id.
  const cross = await call("PUT", "/api/crm/settings", { stallDays: 9, agencyId: ids.dmcB }, tokenA);
  assert.equal(cross.status, 200, "the route ignores an agency id and writes only its own book");
  assert.deepEqual((await settings(tokenA)).body, { agencyId: ids.dmcA, stallDays: 9 });
  assert.deepEqual((await settings(tokenB)).body, { agencyId: ids.dmcB, stallDays: 21 }, "B's row is untouched");
  const bRow = (await pool.query("SELECT stall_days FROM crm_settings WHERE agency_id=$1", [ids.dmcB])).rows[0];
  assert.equal(bRow.stall_days, 21);

  // The sub-agency book has no CRM settings of its own: the role is refused.
  const sub = await login("crm-sub-a@test.local");
  assert.equal((await settings(sub)).status, 403);
  assert.equal((await call("PUT", "/api/crm/settings", { stallDays: 7 }, sub)).status, 403);
  // A closed module closes the settings too.
  await pool.query("UPDATE agency_module_toggles SET enabled=false WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  try {
    assert.equal((await settings(tokenA)).status, 403);
    assert.equal((await call("PUT", "/api/crm/settings", { stallDays: 3 }, tokenA)).status, 403);
    assert.equal((await pool.query("SELECT stall_days FROM crm_settings WHERE agency_id=$1", [ids.dmcA])).rows[0].stall_days, 9,
      "a closed module writes nothing");
  } finally {
    await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  }

  // The operator route keeps working and still wins over the DMC write.
  const adminSet = await call("PUT", `/api/admin/crm/settings/${ids.dmcA}`, { stallDays: 40 }, operator);
  assert.equal(adminSet.status, 200, JSON.stringify(adminSet.body));
  assert.deepEqual((await settings(tokenA)).body, { agencyId: ids.dmcA, stallDays: 40 }, "the DMC reads the operator's value");
  // A DMC cannot use the operator route.
  assert.equal((await call("PUT", `/api/admin/crm/settings/${ids.dmcB}`, { stallDays: 2 }, tokenA)).status, 403);
  // Anonymous.
  assert.equal((await settings("")).status, 401);
});
