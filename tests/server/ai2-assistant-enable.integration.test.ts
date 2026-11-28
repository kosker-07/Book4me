// AI2 S1-172a/b, S1-173a/b: who may enable the assistant, and the operator-set limits that a DMC
// admin cannot exceed. The contract under test:
//   operator  GET/PUT /api/ai/assistant/users[/:id]        (system_admin only)
//   operator  GET/PUT /api/ai/agencies/:id/assistant        (system_admin only)
//   DMC admin GET     /api/dmc/ai/assistant/users
//   DMC admin PUT     /api/dmc/ai/assistant/users/:id
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required for AI2 tests");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai2-assistant-enable-secret-32-characters-long";

let db: Pool, server: any, base: string;
let operator: string, backoffice: string, dmcAdmin: string, subUser: string, otherAdmin: string;
let operator2Id: string, dmcAgency: string, dmcUserId: string, subAgencyId: string, subUserId: string;
let otherAgency: string, otherUserId: string;

const api = async (method: string, path: string, token: string, body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  return { status: r.status, raw, body: raw ? JSON.parse(raw) : null };
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (skip) return;
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE agencies, users CASCADE");
  operator2Id = randomUUID(); dmcAgency = randomUUID(); dmcUserId = randomUUID();
  subAgencyId = randomUUID(); subUserId = randomUUID();
  otherAgency = randomUUID(); otherUserId = randomUUID();
  const operatorId = randomUUID(), backofficeId = randomUUID(), dmcAdminId = randomUUID(), otherAdminId = randomUUID();

  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'AI2 DMC','master')", [dmcAgency]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'AI2 Sub','sub',$2)", [subAgencyId, dmcAgency]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Other DMC','master')", [otherAgency]);
  const users: Array<[string, string, string | null]> = [
    [operatorId, "system_admin", null], [operator2Id, "system_admin", null], [backofficeId, "back_office", null],
    [dmcAdminId, "master_agency", dmcAgency], [dmcUserId, "master_agency", dmcAgency],
    [subUserId, "sub_agency", subAgencyId], [otherAdminId, "master_agency", otherAgency],
    [otherUserId, "master_agency", otherAgency],
  ];
  for (const [id, role, agencyId] of users)
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)",
      [id, id + "@ai2.test.local", role, agencyId]);

  const token = (id: string) => issueSession({ sub: id, role: users.find(u => u[0] === id)![1] as any, agencyId: users.find(u => u[0] === id)![2], ver: 0 }, process.env.SESSION_SECRET!);
  operator = token(operatorId); backoffice = token(backofficeId); dmcAdmin = token(dmcAdminId);
  subUser = token(subUserId); otherAdmin = token(otherAdminId);
});

const enableDmc = (body: Record<string, unknown> = {}) =>
  api("PUT", `/api/ai/agencies/${dmcAgency}/assistant`, operator, {
    assistant_enabled: true, allowed_scope: "read_draft", seat_quota: 2, ...body,
  });

test("S1-172a: only the operator admin enables the assistant for operator users", { skip }, async () => {
  const enabled = await api("PUT", `/api/ai/assistant/users/${operator2Id}`, operator, { enabled: true, scope: "read_action" });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.body.id, operator2Id);
  assert.equal(enabled.body.enabled, true);
  assert.equal(enabled.body.scope, "read_action");

  const list = await api("GET", "/api/ai/assistant/users", operator);
  assert.equal(list.status, 200);
  const row = list.body.items.find((u: any) => u.id === operator2Id);
  assert.equal(row.enabled, true);

  assert.equal((await api("PUT", `/api/ai/assistant/users/${operator2Id}`, backoffice, { enabled: false })).status, 403);
  assert.equal((await api("PUT", `/api/ai/assistant/users/${operator2Id}`, dmcAdmin, { enabled: false })).status, 404);
  assert.equal((await api("PUT", `/api/ai/assistant/users/${operator2Id}`, operator, { enabled: true, scope: "write_everything" })).status, 400);

  const disabled = await api("PUT", `/api/ai/assistant/users/${operator2Id}`, operator, { enabled: false });
  assert.equal(disabled.status, 200);
  assert.equal(disabled.body.enabled, false);
});

test("S1-172b: the operator sets DMC package, quota, scope and price; a DMC cannot change them", { skip }, async () => {
  const set = await enableDmc({
    package_name: "AI Team", package_fee_eur: 149.5, monthly_token_quota: 100000,
    max_model_tier: 2, assistant_enabled: true, allowed_scope: "read_draft", seat_quota: 2,
  });
  assert.equal(set.status, 200);
  assert.equal(set.body.assistant_enabled, true);
  assert.equal(set.body.allowed_scope, "read_draft");
  assert.equal(set.body.seat_quota, 2);
  assert.equal(set.body.package_fee_eur, 149.5);

  const stored = (await db.query("SELECT assistant_enabled, allowed_scope, seat_quota, package_fee_eur::text AS fee FROM dmc_ai_settings WHERE agency_id=$1", [dmcAgency])).rows[0];
  assert.equal(stored.assistant_enabled, true);
  assert.equal(stored.allowed_scope, "read_draft");
  assert.equal(stored.seat_quota, 2);

  assert.equal((await api("PUT", `/api/ai/agencies/${dmcAgency}/assistant`, dmcAdmin, { seat_quota: 50 })).status, 404);
  assert.equal((await api("PUT", `/api/ai/agencies/${dmcAgency}/assistant`, backoffice, { seat_quota: 50 })).status, 403);
  assert.equal((await api("PUT", `/api/ai/agencies/${randomUUID()}/assistant`, operator, { seat_quota: 1 })).status, 404);
  assert.equal((await enableDmc({ package_fee_eur: -1 })).status, 400);
});

test("S1-173a: a DMC admin enables only its own users, only inside the operator-set scope", { skip }, async () => {
  assert.equal((await enableDmc()).status, 200);

  const own = await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, dmcAdmin, { enabled: true, scope: "read_draft" });
  assert.equal(own.status, 200);
  assert.equal(own.body.enabled, true);
  const child = await api("PUT", `/api/dmc/ai/assistant/users/${subUserId}`, dmcAdmin, { enabled: true, scope: "read" });
  assert.equal(child.status, 200);

  const list = await api("GET", "/api/dmc/ai/assistant/users", dmcAdmin);
  assert.equal(list.status, 200);
  assert.equal(list.body.items.find((u: any) => u.id === dmcUserId).enabled, true);
  assert.equal(list.body.items.find((u: any) => u.id === subUserId).enabled, true);

  const tooWide = await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, dmcAdmin, { enabled: true, scope: "read_action" });
  assert.equal(tooWide.status, 409);
  assert.equal(tooWide.body.error, "SCOPE_EXCEEDED");
  const kept = (await db.query("SELECT scope FROM ai_assistant_users WHERE user_id=$1", [dmcUserId])).rows[0];
  assert.equal(kept.scope, "read_draft");

  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${otherUserId}`, dmcAdmin, { enabled: true })).status, 404);
  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${operator2Id}`, dmcAdmin, { enabled: true })).status, 404);
  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, subUser, { enabled: false })).status, 403);
  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, otherAdmin, { enabled: true })).status, 404);
});

test("S1-173b: a seat-quota overrun is rejected and nothing is enabled; operator off disables the DMC", { skip }, async () => {
  const beforeEnable = await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, dmcAdmin, { enabled: true });
  assert.equal(beforeEnable.status, 409);
  assert.equal(beforeEnable.body.error, "AI_NOT_ENABLED");

  assert.equal((await enableDmc({ seat_quota: 1 })).status, 200);
  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, dmcAdmin, { enabled: true })).status, 200);

  const over = await api("PUT", `/api/dmc/ai/assistant/users/${subUserId}`, dmcAdmin, { enabled: true });
  assert.equal(over.status, 409);
  assert.equal(over.body.error, "SEAT_QUOTA_EXCEEDED");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_assistant_users WHERE enabled")).rows[0].n, 1);

  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, dmcAdmin, { enabled: false })).status, 200);
  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${subUserId}`, dmcAdmin, { enabled: true })).status, 200);

  const off = await api("PUT", `/api/ai/agencies/${dmcAgency}/assistant`, operator, { assistant_enabled: false });
  assert.equal(off.status, 200);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM ai_assistant_users WHERE enabled")).rows[0].n, 0);
  assert.equal((await api("PUT", `/api/dmc/ai/assistant/users/${dmcUserId}`, dmcAdmin, { enabled: true })).status, 409);
});
