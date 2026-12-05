// CRM approvals (S1.21 / S1-189): a refund, a compensation or a loss-making resolution is never applied
// without approval — the owner on the operator book, that DMC's admin on the DMC book. Every other
// resolution step runs at once and is audited. A request is tenant-scoped: another DMC answers 404.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "crm-approvals-secret-at-least-32";

let pool: any, server: Server, base = "";
const PW = "crm-approvals-pw-1";
const ids = { dmcA: randomUUID(), dmcB: randomUUID(), subA1: randomUUID(), subB1: randomUUID(),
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
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  const { hashPassword } = await import("../../server/security");
  await pool.query(`TRUNCATE agencies, users, packages, package_modules, agency_module_toggles,
    crm_opportunities, crm_settings, crm_approvals, ledger_entries, audit_logs, idempotency_keys, login_attempts CASCADE`);
  for (const [id, name, type, parent] of [
    [ids.dmcA, "APPROVALS DMC A", "master", null],
    [ids.dmcB, "APPROVALS DMC B", "master", null],
    [ids.subA1, "APPROVALS Sub A1", "sub", ids.dmcA],
    [ids.subB1, "APPROVALS Sub B1", "sub", ids.dmcB]
  ] as const) await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,$3,$4)", [id, name, type, parent]);
  for (const [id, name] of [[ids.pkgA, "APPROVALS package A"], [ids.pkgB, "APPROVALS package B"]] as const)
    await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [id, name]);
  await pool.query("UPDATE agencies SET package_id=$1, contract_services='{hotel,crm}' WHERE id=$2", [ids.pkgA, ids.dmcA]);
  await pool.query("UPDATE agencies SET package_id=$1, contract_services='{hotel,crm}' WHERE id=$2", [ids.pkgB, ids.dmcB]);
  for (const pkg of [ids.pkgA, ids.pkgB])
    await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'crm',true)", [pkg]);
  for (const dmc of [ids.dmcA, ids.dmcB])
    await pool.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'crm',true)", [dmc]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES('master_agency','crm') ON CONFLICT DO NOTHING");
  const hash = hashPassword(PW);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'approvals-admin-a@test.local',$3,'master_agency',$4),
       ($2,'approvals-sub-a@test.local',$3,'sub_agency',$5),
       ($6,'approvals-admin-b@test.local',$3,'master_agency',$7),
       ($8,'approvals-owner@test.local',$3,'system_admin',NULL),
       ($9,'approvals-backoffice@test.local',$3,'back_office',NULL)`,
    [randomUUID(), randomUUID(), hash, ids.dmcA, ids.subA1, randomUUID(), ids.dmcB, randomUUID(), randomUUID()]);
});
const userId = async (email: string) => (await pool.query("SELECT id FROM users WHERE email=$1", [email])).rows[0].id;

const request = async (token: string, over: Record<string, unknown> = {}) =>
  call("POST", "/api/crm/approvals", {
    action: "refund", amount: 480, currency: "EUR", accountAgencyId: ids.subA1,
    note: "Client cancelled after the free window", ...over }, token);

const auditsSince = async (mark: string) => (await pool.query(
  "SELECT action, before, after FROM audit_logs WHERE created_at >= $1 ORDER BY created_at", [mark])).rows;
const auditMark = async () => (await pool.query("SELECT now() AS t")).rows[0].t;

test("S1-189a: a money-out request stays pending and changes nothing", { skip }, async () => {
  const token = await login("approvals-admin-a@test.local");
  const ledger = await pool.query("SELECT count(*)::int AS n FROM ledger_entries");
  const mark = await auditMark();
  const r = await request(token);
  assert.equal(r.status, 202, JSON.stringify(r.body));
  assert.equal(r.body.status, "pending");
  assert.equal(r.body.book, "dmc");
  assert.equal(r.body.bookId, ids.dmcA, "the sub-agency's money resolves on its DMC's book");
  const row = (await pool.query("SELECT status, decided_by, action, amount FROM crm_approvals WHERE id=$1", [r.body.id])).rows[0];
  assert.equal(row.status, "pending");
  assert.equal(row.decided_by, null);
  assert.equal(row.action, "refund");
  assert.equal(Number(row.amount), 480);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM ledger_entries")).rows[0].n, ledger.rows[0].n,
    "a pending request posts no ledger entry");
  const actions = (await auditsSince(mark)).map((a: any) => a.action);
  assert.ok(actions.includes("crm.approval_requested"), `audit row expected, got ${actions.join(",")}`);
});

test("S1-189b: the DMC admin approves on its own book; the operator owner approves the operator book", { skip }, async () => {
  const dmcToken = await login("approvals-admin-a@test.local");
  const pending = await request(dmcToken);
  assert.equal(pending.status, 202);
  const mark = await auditMark();
  const approved = await call("POST", `/api/crm/approvals/${pending.body.id}/approve`, {}, dmcToken);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.status, "approved");
  const row = (await pool.query("SELECT status, decided_by, decided_at FROM crm_approvals WHERE id=$1", [pending.body.id])).rows[0];
  assert.equal(row.status, "approved");
  assert.equal(row.decided_by, await userId("approvals-admin-a@test.local"));
  assert.ok(row.decided_at, "the decision carries a timestamp");
  const audits = (await auditsSince(mark)).filter((a: any) => a.action === "crm.approval_approved");
  assert.equal(audits.length, 1, "the approval is audited");
  assert.ok(JSON.stringify(audits[0].before).includes("pending") && JSON.stringify(audits[0].after).includes("approved"),
    "the audit keeps before and after");

  const ownerToken = await login("approvals-owner@test.local");
  const operatorBook = await request(ownerToken, { accountAgencyId: null, amount: 1200 });
  assert.equal(operatorBook.status, 202, JSON.stringify(operatorBook.body));
  assert.equal(operatorBook.body.book, "operator");
  assert.equal((await call("POST", `/api/crm/approvals/${operatorBook.body.id}/approve`, {}, ownerToken)).status, 200);
  assert.equal((await pool.query("SELECT status FROM crm_approvals WHERE id=$1", [operatorBook.body.id])).rows[0].status, "approved");

  // The operator book is invisible to a DMC (404, no existence leak); a sub-agency user is never an approver (403).
  const operatorPending = await request(ownerToken, { accountAgencyId: null, amount: 1300 });
  assert.equal((await call("POST", `/api/crm/approvals/${operatorPending.body.id}/approve`, {}, dmcToken)).status, 404);
  assert.equal((await pool.query("SELECT status FROM crm_approvals WHERE id=$1", [operatorPending.body.id])).rows[0].status,
    "pending", "a DMC cannot decide an operator-book request");
  const dmcPending = await request(dmcToken, { amount: 1400 });
  const subToken = await login("approvals-sub-a@test.local");
  assert.equal((await call("POST", `/api/crm/approvals/${dmcPending.body.id}/approve`, {}, subToken)).status, 403);
  // The operator owner decides the operator book only; a DMC-book request is not the owner's to approve.
  assert.equal((await call("POST", `/api/crm/approvals/${dmcPending.body.id}/approve`, {}, ownerToken)).status, 403,
    "the owner is not the approver of a DMC book");
  assert.equal((await pool.query("SELECT status FROM crm_approvals WHERE id=$1", [dmcPending.body.id])).rows[0].status,
    "pending", "a wrong-book approver writes nothing");
});

test("S1-189c: another DMC's request is invisible — 404 on approve and absent from the list", { skip }, async () => {
  const tokenA = await login("approvals-admin-a@test.local");
  const tokenB = await login("approvals-admin-b@test.local");
  const mine = await request(tokenA);
  assert.equal(mine.status, 202);
  const listB = await call("GET", "/api/crm/approvals?status=pending", undefined, tokenB);
  assert.equal(listB.status, 200, JSON.stringify(listB.body));
  assert.equal((listB.body.items as any[]).some(i => i.id === mine.body.id), false, "another DMC's request is not listed");
  assert.equal((await call("POST", `/api/crm/approvals/${mine.body.id}/approve`, {}, tokenB)).status, 404);
  assert.equal((await call("POST", `/api/crm/approvals/${mine.body.id}/reject`, { note: "no" }, tokenB)).status, 404);
  assert.equal((await pool.query("SELECT status FROM crm_approvals WHERE id=$1", [mine.body.id])).rows[0].status, "pending",
    "a blocked decision writes nothing");
  const listA = await call("GET", "/api/crm/approvals?status=pending", undefined, tokenA);
  assert.ok((listA.body.items as any[]).some(i => i.id === mine.body.id), "the owning DMC sees its own request");
});

test("S1-189d: a non-money-out resolution runs at once and is audited with before and after", { skip }, async () => {
  const token = await login("approvals-admin-a@test.local");
  const mark = await auditMark();
  const r = await request(token, { action: "stage_change", amount: null, before: { stage: "lead" }, after: { stage: "meeting" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, "applied");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_approvals")).rows[0].n, 0,
    "no approval row is stored for an action that needs no approval");
  const audits = (await auditsSince(mark)).filter((a: any) => a.action === "crm.resolution_applied");
  assert.equal(audits.length, 1, "the automatic resolution is audited");
  assert.ok(JSON.stringify(audits[0].before).includes("lead") && JSON.stringify(audits[0].after).includes("meeting"),
    "the audit keeps the before and after values");
});

test("S1-189e: the CRM module gate still answers 403 CRM_NOT_ENABLED for a closed module", { skip }, async () => {
  const token = await login("approvals-admin-a@test.local");
  await pool.query("DELETE FROM agency_module_toggles WHERE agency_id=$1 AND module='crm'", [ids.dmcA]);
  const r = await request(token);
  assert.equal(r.status, 403, JSON.stringify(r.body));
  assert.equal(r.body.error, "CRM_NOT_ENABLED");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_approvals")).rows[0].n, 0, "nothing is written");
});

test("S1-189f: an empty or boolean amount is refused", { skip }, async () => {
  const token = await login("approvals-admin-a@test.local");
  for (const amount of ["", true, "not-a-number", -5]) {
    const r = await request(token, { amount });
    assert.equal(r.status, 400, `${JSON.stringify(amount)} must be refused`);
    assert.equal(r.body.error, "INVALID_AMOUNT");
  }
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_approvals")).rows[0].n, 0,
    "a refused amount writes nothing");
});

test("S1-189g: a non-UUID account is refused with INVALID_ACCOUNT", { skip }, async () => {
  const token = await login("approvals-admin-a@test.local");
  const r = await request(token, { accountAgencyId: "not-a-uuid" });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.equal(r.body.error, "INVALID_ACCOUNT");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_approvals")).rows[0].n, 0,
    "a refused account writes nothing");
});

test("S1-189h: the approver sees the payload on the request, the list and the decision", { skip }, async () => {
  const token = await login("approvals-admin-a@test.local");
  const payload = { bookingId: "BK-42", reference: "REF-9" };
  const r = await request(token, { payload });
  assert.equal(r.status, 202, JSON.stringify(r.body));
  assert.deepEqual(r.body.payload, payload, "the request response carries the payload");
  const list = await call("GET", "/api/crm/approvals?status=pending", undefined, token);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const item = (list.body.items as any[]).find(i => i.id === r.body.id);
  assert.ok(item, "the pending request is listed for its approver");
  assert.deepEqual(item.payload, payload, "the list carries the payload the approver needs");
  const approved = await call("POST", `/api/crm/approvals/${r.body.id}/approve`, {}, token);
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.deepEqual(approved.body.payload, payload, "the decision response carries the payload");
});

test("S1-189i: a platform-wide caller files on the account's DMC book, so its admin approves", { skip }, async () => {
  const backOfficeToken = await login("approvals-backoffice@test.local");
  const r = await request(backOfficeToken);
  assert.equal(r.status, 202, JSON.stringify(r.body));
  assert.equal(r.body.book, "dmc", "a DMC sub-agency account always resolves on its DMC book");
  assert.equal(r.body.bookId, ids.dmcA);
  const ownerToken = await login("approvals-owner@test.local");
  const ownerApprove = await call("POST", `/api/crm/approvals/${r.body.id}/approve`, {}, ownerToken);
  assert.equal(ownerApprove.status, 403, "the operator owner is not the approver of a DMC book");
  assert.equal(ownerApprove.body.error, "NOT_APPROVER");
  const dmcToken = await login("approvals-admin-a@test.local");
  const dmcApprove = await call("POST", `/api/crm/approvals/${r.body.id}/approve`, {}, dmcToken);
  assert.equal(dmcApprove.status, 200, JSON.stringify(dmcApprove.body));
  assert.equal((await pool.query("SELECT status FROM crm_approvals WHERE id=$1", [r.body.id])).rows[0].status, "approved");
});

test("S1-189j: a currency must be exactly three letters after upper-casing", { skip }, async () => {
  const token = await login("approvals-admin-a@test.local");
  for (const currency of ["EURO", "EU", "E1R", "EU R"]) {
    const r = await request(token, { currency });
    assert.equal(r.status, 400, `${JSON.stringify(currency)} must be refused`);
    assert.equal(r.body.error, "INVALID_CURRENCY");
  }
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_approvals")).rows[0].n, 0,
    "a refused currency writes nothing");
  const lower = await request(token, { currency: "eur" });
  assert.equal(lower.status, 202, JSON.stringify(lower.body));
  assert.equal(lower.body.currency, "EUR", "a lower-case currency is upper-cased");
});

test("S1-189k: an unknown or misspelled action is refused with 400 and writes nothing", async () => {
  const token = await login("approvals-admin-a@test.local");
  for (const action of ["refudn", "compensasyon", "lossmaking", "delete_booking", "foobar"]) {
    const r = await request(token, { action });
    assert.equal(r.status, 400, `${action} must be refused`);
    assert.equal(r.body.error, "INVALID_ACTION", `${action} must be INVALID_ACTION`);
  }
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM crm_approvals")).rows[0].n, 0,
    "a refused action writes nothing");
  const ok = await request(token, { action: "refund" });
  assert.equal(ok.status, 202, JSON.stringify(ok.body), "a known money-out action still reaches pending");
});
