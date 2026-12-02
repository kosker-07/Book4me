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
       ($7,'crm-operator@test.local',$3,'system_admin',NULL)`,
    [adminA, salesA, hashPassword(PW), ids.dmcA, randomUUID(), ids.dmcB, randomUUID()]);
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
  const list = await call("GET", "/api/crm/opportunities", undefined, token);
  assert.equal(list.status, 403, JSON.stringify(list.body));
  assert.equal(list.body.error, "CRM_NOT_ENABLED");
  const write = await create(token);
  assert.equal(write.status, 403, JSON.stringify(write.body));
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_opportunities")).rows[0].n, 0, "a closed module writes nothing");
  await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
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
  const read = await call("GET", `/api/crm/opportunities/${created.body.id}`, undefined, token);
  assert.equal(read.status, 403, JSON.stringify(read.body));
  assert.equal(read.body.error, "CRM_NOT_ENABLED");
  await pool.query("UPDATE agency_module_toggles SET enabled=true WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  assert.equal((await call("GET", `/api/crm/opportunities/${created.body.id}`, undefined, token)).status, 200,
    "opening the toggle reopens reads");
});

test("S1-182: an opportunity stores its deal value and currency and returns them", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const mark = await auditMark();
  const created = await create(token, { value: 12500.5, currency: "EUR" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.value, 12500.5, "the create response carries the amount as a number");
  assert.equal(created.body.currency, "EUR");
  const row = (await pool.query("SELECT value, currency FROM crm_opportunities WHERE id=$1", [created.body.id])).rows[0];
  assert.equal(Number(row.value), 12500.5, "numeric(14,2) stores two decimals");
  assert.equal(row.currency, "EUR");
  const read = await call("GET", `/api/crm/opportunities/${created.body.id}`, undefined, token);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(read.body.value, 12500.5);
  assert.equal(read.body.currency, "EUR");
  const list = await call("GET", "/api/crm/opportunities", undefined, token);
  const card = list.body.items.find((o: any) => o.id === created.body.id);
  assert.equal(card.value, 12500.5, "the pipeline card carries the amount (S1-182)");
  assert.equal(card.currency, "EUR");
  const createdAudit = (await auditsSince(mark)).find((a: any) => a.action === "crm.opportunity_created");
  assert.equal(createdAudit.after.value, 12500.5, "the created audit row records the amount");
  assert.equal(createdAudit.after.currency, "EUR");
  // The amount is tenant data: another DMC's read answers 404 and never leaks it.
  const tokenB = await login("crm-admin-b@test.local");
  const foreign = await call("GET", `/api/crm/opportunities/${created.body.id}`, undefined, tokenB);
  assert.equal(foreign.status, 404, JSON.stringify(foreign.body));
  assert.equal(foreign.body.value, undefined, "another DMC's response carries no value");
  assert.equal((await call("GET", "/api/crm/opportunities", undefined, tokenB)).body.items.length, 0);
});

test("S1-182: a negative, non-numeric or over-range value and an unknown currency are refused", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const mark = await auditMark();
  for (const over of [
    { value: -1 }, { value: "12500" }, { value: 1.5, currency: "EURO" }, { value: 1.5, currency: "XYZ" },
    { value: 1_000_000_000_000 }, { value: null, currency: "not-a-code" }
  ]) {
    const r = await create(token, over);
    assert.equal(r.status, 400, JSON.stringify(over) + " -> " + JSON.stringify(r.body));
    assert.equal(r.body.error, "INVALID_OPPORTUNITY");
  }
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_opportunities")).rows[0].n, 0,
    "a refused amount writes nothing");
  assert.deepEqual(await auditsSince(mark), [], "a refused amount writes no audit row");

  const created = await create(token, { value: 500, currency: "TRY" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  const before = (await pool.query("SELECT value, currency FROM crm_opportunities WHERE id=$1", [id])).rows[0];
  for (const patch of [{ value: -0.01 }, { currency: "EURO" }, { currency: "XYZ" }, { value: "lots" }]) {
    const r = await call("PATCH", `/api/crm/opportunities/${id}`, patch, token);
    assert.equal(r.status, 400, JSON.stringify(patch) + " -> " + JSON.stringify(r.body));
  }
  const afterRow = (await pool.query("SELECT value, currency FROM crm_opportunities WHERE id=$1", [id])).rows[0];
  assert.deepEqual(afterRow, before, "a refused value patch changes nothing");
});

test("S1-182: an amount without a currency is refused", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const noCurrency = await create(token, { value: 100 });
  assert.equal(noCurrency.status, 400, JSON.stringify(noCurrency.body));
  assert.equal(noCurrency.body.error, "INVALID_OPPORTUNITY");

  const created = await create(token, { value: 500, currency: "TRY" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const before = (await pool.query("SELECT value, currency FROM crm_opportunities WHERE id=$1", [created.body.id])).rows[0];
  const cleared = await call("PATCH", `/api/crm/opportunities/${created.body.id}`, { currency: null }, token);
  assert.equal(cleared.status, 400, JSON.stringify(cleared.body));
  assert.equal(cleared.body.error, "INVALID_OPPORTUNITY");
  const after = (await pool.query("SELECT value, currency FROM crm_opportunities WHERE id=$1", [created.body.id])).rows[0];
  assert.deepEqual(after, before, "a refused currency clear leaves the row untouched");
});

test("S1-182: decimals follow the currency's minor units", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const jpy = await create(token, { value: 1.5, currency: "JPY" });
  assert.equal(jpy.status, 400, JSON.stringify(jpy.body));
  assert.equal(jpy.body.error, "INVALID_OPPORTUNITY");
  const eur = await create(token, { value: 1.234, currency: "EUR" });
  assert.equal(eur.status, 400, JSON.stringify(eur.body));
  assert.equal(eur.body.error, "INVALID_OPPORTUNITY");

  const kwd = await create(token, { value: 1.234, currency: "KWD" });
  assert.equal(kwd.status, 201, JSON.stringify(kwd.body));
  assert.equal(Number(kwd.body.value), 1.234);
  assert.equal(kwd.body.currency, "KWD");
  const row = (await pool.query("SELECT value FROM crm_opportunities WHERE id=$1", [kwd.body.id])).rows[0];
  assert.equal(Number(row.value), 1.234, "numeric(15,3) round-trips three decimals");
});

test("S1-182: a value/currency change is audited with before and after, and null clears it", { skip }, async () => {
  const token = await login("crm-admin-a@test.local");
  const created = await create(token, { value: 1000, currency: "EUR" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  const mark = await auditMark();
  const patched = await call("PATCH", `/api/crm/opportunities/${id}`, { value: 1750.25, currency: "USD" }, token);
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.value, 1750.25);
  assert.equal(patched.body.currency, "USD");
  const audits = await auditsSince(mark);
  assert.equal(audits.length, 1, JSON.stringify(audits.map((a: any) => a.action)));
  assert.equal(audits[0].before.value, 1000);
  assert.equal(audits[0].before.currency, "EUR");
  assert.equal(audits[0].after.value, 1750.25);
  assert.equal(audits[0].after.currency, "USD");

  const cleared = await call("PATCH", `/api/crm/opportunities/${id}`, { value: null }, token);
  assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
  assert.equal(cleared.body.value, null);
  const row = (await pool.query("SELECT value FROM crm_opportunities WHERE id=$1", [id])).rows[0];
  assert.equal(row.value, null, "a null value clears the amount");
});

async function auditMark() {
  return Number((await pool.query("SELECT coalesce(max(id),0) AS m FROM audit_logs")).rows[0].m);
}
async function auditsSince(mark: number) {
  return (await pool.query(
    "SELECT action, entity_type, entity_id, before, after FROM audit_logs WHERE id > $1 ORDER BY id", [mark])).rows;
}
