import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

// S1.20 / S1-177 — development request box (talep kutusu).
// An assistant that meets a missing capability opens a request (what, who, why, module). It never
// writes code, never performs the action, never tasks the developer agent. Only the operator
// decides; an approval records "docs PR required" (R1), a rejection needs a reason and reaches the
// requester. The operator can report by module, frequency and requester; a DMC sees only its own.

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai6-dev-request-box-secret-32-characters";
let db: Pool, server: any, base: string;
let admin: string, bo: string, dmcA: string, dmcB: string, subA: string;
let agencyA: string, agencyB: string;

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-requested-with": "bed4book",
      authorization: "Bearer " + token,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
};

const create = (token: string, body: any = {}) =>
  req("/api/ai/dev-requests", token, "POST", {
    what: "Otel fiyat geçmişi grafiği",
    why: "Müşteriye indirim gerekçesi göstermek için",
    module: "hotels",
    ...body,
  });

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (skip) return;
  await new Promise<void>(r => server.close(() => r()));
  await db.end();
});
beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE ai_dev_requests, ai_dev_request_events, ai_runs, ai_audit, approval_queue, agencies, users CASCADE");
  agencyA = randomUUID();
  agencyB = randomUUID();
  const subAgency = randomUUID();
  const adminId = randomUUID(), boId = randomUUID(), dmcAId = randomUUID(), dmcBId = randomUUID(), subAId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'DMC A','master'),($2,'DMC B','master'),($3,'A sub','sub')", [agencyA, agencyB, subAgency]);
  await db.query("UPDATE agencies SET parent_agency_id=$1 WHERE id=$2", [agencyA, subAgency]);
  for (const [id, role, agency] of [
    [adminId, "system_admin", null],
    [boId, "back_office", null],
    [dmcAId, "master_agency", agencyA],
    [dmcBId, "master_agency", agencyB],
    [subAId, "sub_agency", subAgency],
  ] as [string, string, string | null][]) {
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, id + "@test.local", role, agency]);
  }
  const token = (id: string, role: any, agencyId: string | null) =>
    issueSession({ sub: id, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  admin = token(adminId, "system_admin", null);
  bo = token(boId, "back_office", null);
  dmcA = token(dmcAId, "master_agency", agencyA);
  dmcB = token(dmcBId, "master_agency", agencyB);
  subA = token(subAId, "sub_agency", subAgency);
});

test("S1-177a: assistant opens a development request and performs no action", { skip }, async () => {
  const created = await create(dmcA);
  assert.equal(created.status, 201);
  assert.equal(created.body.state, "pending");
  assert.ok(created.body.id);

  // The missing capability is recorded, not executed: no approval queued, no agent run, no write.
  const runs = (await db.query("SELECT count(*)::int AS n FROM ai_runs")).rows[0].n;
  const approvals = (await db.query("SELECT count(*)::int AS n FROM approval_queue")).rows[0].n;
  assert.equal(runs, 0);
  assert.equal(approvals, 0);

  const row = (await db.query("SELECT what, why, module, requested_by, tenant_id, state FROM ai_dev_requests WHERE id=$1", [created.body.id])).rows[0];
  assert.equal(row.module, "hotels");
  assert.equal(row.state, "pending");
  assert.equal(row.tenant_id, agencyA);
  assert.ok(row.requested_by);

  // The requester sees the request and the decision placeholder.
  const mine = await req("/api/ai/dev-requests", dmcA);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.items.length, 1);
  assert.equal(mine.body.items[0].id, created.body.id);
});

test("S1-177b: a request is tenant-isolated; another DMC sees nothing (404)", { skip }, async () => {
  const created = await create(dmcA);
  assert.equal(created.status, 201);
  assert.equal((await req("/api/ai/dev-requests", dmcB)).body.items.length, 0);
  assert.equal((await req("/api/ai/dev-requests/" + created.body.id, dmcB)).status, 404);
  // Sub-agency belongs to the same DMC: it sees the parent tenant's requests.
  const subResp = await req("/api/ai/dev-requests/" + created.body.id, subA);
  assert.equal(subResp.status, 200, JSON.stringify(subResp.body));
});

test("S1-177c: only the operator decides; DMC and the requester cannot", { skip }, async () => {
  const created = await create(dmcA);
  const id = created.body.id;
  assert.equal((await req(`/api/ai/dev-requests/${id}/decision`, dmcA, "POST", { decision: "approve" })).status, 404);
  assert.equal((await req(`/api/ai/dev-requests/${id}/decision`, subA, "POST", { decision: "approve" })).status, 404);

  const approved = await req(`/api/ai/dev-requests/${id}/decision`, admin, "POST", { decision: "approve" });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.state, "approved");
  assert.equal(approved.body.docs_pr_required, true);

  const row = (await db.query("SELECT state, docs_pr_required, decided_by FROM ai_dev_requests WHERE id=$1", [id])).rows[0];
  assert.equal(row.state, "approved");
  assert.equal(row.docs_pr_required, true);
  assert.ok(row.decided_by);

  // Approval enters the spec by a docs PR (R1); it does not task the developer agent.
  const tasks = (await db.query("SELECT count(*)::int AS n FROM ai_runs WHERE agent_id LIKE 'dev%'")).rows[0].n;
  assert.equal(tasks, 0);

  // A decided request is closed to a second decision.
  assert.equal((await req(`/api/ai/dev-requests/${id}/decision`, bo, "POST", { decision: "reject", reason: "x" })).status, 409);
});

test("S1-177d: reject needs a reason and the requester is notified", { skip }, async () => {
  const created = await create(dmcA);
  const id = created.body.id;
  assert.equal((await req(`/api/ai/dev-requests/${id}/decision`, admin, "POST", { decision: "reject" })).status, 400);
  assert.equal((await req(`/api/ai/dev-requests/${id}/decision`, admin, "POST", { decision: "reject", reason: "  " })).status, 400);
  assert.equal((await db.query("SELECT state FROM ai_dev_requests WHERE id=$1", [id])).rows[0].state, "pending");

  const rejected = await req(`/api/ai/dev-requests/${id}/decision`, admin, "POST", { decision: "reject", reason: "Şartnamede yer almıyor" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.state, "rejected");

  const mine = await req("/api/ai/dev-requests", dmcA);
  const item = mine.body.items.find((r: any) => r.id === id);
  assert.equal(item.state, "rejected");
  assert.equal(item.decision_reason, "Şartnamede yer almıyor");
  const events = (await db.query("SELECT count(*)::int AS n FROM ai_dev_request_events WHERE request_id=$1 AND kind='decision'", [id])).rows[0].n;
  assert.equal(events, 1);
});

test("S1-177e: the operator reports by module, frequency and requester; DMC sees 404", { skip }, async () => {
  for (let i = 0; i < 3; i++) assert.equal((await create(dmcA)).status, 201);
  assert.equal((await create(dmcA, { module: "flights" })).status, 201);
  assert.equal((await create(dmcB, { module: "hotels" })).status, 201);

  const report = await req("/api/ai/dev-requests/report", admin);
  assert.equal(report.status, 200);
  const hotels = report.body.by_module.find((r: any) => r.module === "hotels");
  assert.equal(hotels.count, 4);
  assert.equal(report.body.by_module.find((r: any) => r.module === "flights").count, 1);
  assert.equal(report.body.by_requester.length, 2);
  assert.equal(report.body.total, 5);

  assert.equal((await req("/api/ai/dev-requests/report", dmcA)).status, 404);
  assert.equal((await req("/api/ai/dev-requests/report", subA)).status, 404);
});

test("S1-177f: a request needs what, why and a module", { skip }, async () => {
  assert.equal((await create(dmcA, { what: "" })).status, 400);
  assert.equal((await create(dmcA, { why: "" })).status, 400);
  assert.equal((await create(dmcA, { module: "" })).status, 400);
  assert.equal((await create(dmcA, { extra: 1 })).status, 400);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_dev_requests")).rows[0].n, 0);
});
