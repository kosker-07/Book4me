import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { issueSession, type SessionClaims } from "../../server/security";
import { SUPPORT_PERMISSION } from "../../server/permissions";
import { grantAllDepartments } from "./fixtures/operator-departments";

const skip = process.env.DATABASE_URL ? false : "DATABASE_URL required";
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
const secret = process.env.SESSION_SECRET ||= "f7-test-secret-at-least-32-characters";
const operator = randomUUID(), denied = randomUUID(), dmcUser = randomUUID();
const tenantA = randomUUID(), tenantB = randomUUID(), subA = randomUUID(), subB = randomUUID();
const path = "/api/operator/support-sessions";
let pool: Pool, server: Server, base: string;

function session(sub: string, role: SessionClaims["role"], agencyId: string | null = null) {
  return issueSession({ sub, role, agencyId, ver: 0 }, secret);
}
const operatorToken = session(operator, "back_office");
const dmcToken = session(dmcUser, "master_agency", tenantA);

async function call(method: string, url: string, token: string, body?: object) {
  const response = await fetch(base + url, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body && JSON.stringify(body)
  });
  const text = await response.text();
  return { status: response.status, text, json: text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null };
}

async function start() {
  const result = await call("POST", path, operatorToken, { tenantId: tenantA });
  assert.equal(result.status, 201, result.text);
  assert.deepEqual(Object.keys(result.json).sort(), ["expiresAt", "token"]);
  return result.json.token as string;
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  await pool.query("INSERT INTO agencies (id, name, type) VALUES ($1, 'F7 DMC A', 'master'), ($2, 'F7 DMC B', 'master')", [tenantA, tenantB]);
  await pool.query(
    "INSERT INTO agencies (id, name, type, parent_agency_id) VALUES ($1, 'F7 Sub A', 'sub', $2), ($3, 'F7 Sub B', 'sub', $4)",
    [subA, tenantA, subB, tenantB]
  );
  await pool.query(
    `INSERT INTO users (id,email,password_hash,role,agency_id)
     VALUES ($1::uuid,$1::uuid::text || '@f7.local','unused','back_office',NULL),
            ($2::uuid,$2::uuid::text || '@f7.local','unused','system_admin',NULL),
            ($3::uuid,$3::uuid::text || '@f7.local','unused','master_agency',$4)`,
    [operator, denied, dmcUser, tenantA]
  );
  await pool.query("INSERT INTO user_permissions (user_id,module,allowed) VALUES ($1,$4,true), ($2,$4,false), ($3,$4,true)",
    [operator, denied, dmcUser, SUPPORT_PERMISSION]);
  await grantAllDepartments(pool);
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => {
  server?.close();
  await pool?.end();
});

test("S1-063-1 only a granted operator can start support for an active DMC", { skip }, async () => {
  assert.equal((await call("POST", path, session(denied, "system_admin"), { tenantId: tenantA })).status, 403);
  assert.equal((await call("POST", path, dmcToken, { tenantId: tenantA })).status, 403);
  assert.equal((await call("POST", path, operatorToken, { tenantId: subA })).status, 404);
  assert.equal((await call("POST", path, operatorToken, { tenantId: randomUUID() })).status, 404);
  await start();
});

test("S1-063-2 every authenticated support request is written to operator audit", { skip }, async () => {
  const token = await start();
  const list = "/api/dmc/subagencies";
  const missing = list + "/" + randomUUID();
  assert.equal((await call("GET", list, token)).status, 200);
  assert.equal((await call("GET", missing, token)).status, 404);
  const audit = await call("GET", "/api/admin/audit?entity=support_session&actor=" + operator, operatorToken);
  assert.equal(audit.status, 200, audit.text);
  const lastStart = audit.json.items.find((row: any) => row.action === "support.started");
  assert.ok(lastStart);
  const requests = audit.json.items.filter((row: any) => row.entity_id === lastStart.entity_id && row.action === "support.request");
  assert.deepEqual(requests.map((row: any) => row.after), [{ method: "GET", path: missing }, { method: "GET", path: list }]);
  assert.ok(requests.every((row: any) => row.actor_id === operator && row.target_agency_id === tenantA && row.agency_id === null));
});

test("S1-063-3 a support write leaves no trace in tenant audit, exports, mail, notifications or payloads", { skip }, async () => {
  const token = await start();
  const subPath = "/api/dmc/subagencies/" + subA;
  const auditPath = "/api/dmc/audit";
  const csvPath = "/api/reports/sales.csv";
  const mailPath = "/api/mail/outbox";
  const beforeAudit = await call("GET", auditPath, dmcToken);
  const beforeExport = await call("GET", csvPath, dmcToken);
  const beforeMail = await call("GET", mailPath, dmcToken);
  for (const response of [beforeAudit, beforeExport, beforeMail]) assert.equal(response.status, 200, response.text);
  const notifications = () => pool.query(
    "SELECT (SELECT count(*) FROM owner_notifications) AS notifications, (SELECT count(*) FROM owner_notification_deliveries) AS deliveries"
  ).then(result => result.rows);
  const beforeNotifications = await notifications();

  const updated = await call("PATCH", subPath, token, { canLoadProducts: true });
  assert.equal(updated.status, 200, updated.text);
  assert.equal(updated.json.can_load_products, true);
  assert.doesNotMatch(updated.text, new RegExp(operator + "|support", "i"));
  const tenantView = await call("GET", subPath, dmcToken);
  assert.equal(tenantView.status, 200);
  assert.equal(tenantView.json.can_load_products, true);
  assert.doesNotMatch(tenantView.text, new RegExp(operator + "|support", "i"));
  assert.deepEqual(await call("GET", auditPath, dmcToken), beforeAudit);
  assert.deepEqual(await call("GET", auditPath, token), beforeAudit);
  assert.deepEqual(await call("GET", csvPath, token), beforeExport);
  assert.deepEqual(await call("GET", csvPath, dmcToken), beforeExport);
  assert.deepEqual(await call("GET", mailPath, dmcToken), beforeMail);
  assert.deepEqual(await notifications(), beforeNotifications);

  const operatorAudit = await call("GET", "/api/admin/audit?action=agency.updated&actor=" + operator, operatorToken);
  assert.equal(operatorAudit.status, 200);
  assert.ok(operatorAudit.json.items.some((row: any) =>
    row.actor_id === operator && row.agency_id === null && row.target_agency_id === tenantA &&
    row.entity_id === subA && row.after.can_load_products === true));
});

test("S1-063-4 a support token returns the same 404 for foreign and missing resources", { skip }, async () => {
  const token = await start();
  for (const [basePath, foreign] of [["/api/dmc/subagencies/", subB], ["/api/admin/agencies/", tenantB]]) {
    const denied = await call("GET", basePath + foreign, token);
    assert.equal(denied.status, 404);
    assert.deepEqual(denied, await call("GET", basePath + randomUUID(), token));
  }
  assert.equal((await call("GET", "/api/admin/audit", token)).status, 401);
  assert.equal((await call("GET", "/api/me", token)).status, 401);
});

test("S1-063-5 explicit end and expiry invalidate the support bearer", { skip }, async () => {
  const token = await start();
  assert.equal((await call("DELETE", path, token)).status, 204);
  assert.equal((await call("GET", "/api/dmc/subagencies", token)).status, 401);
  assert.equal((await call("DELETE", path, token)).status, 401);

  const expiredToken = await start();
  await pool.query("UPDATE operator_support_sessions SET expires_at=now() - interval '1 second' WHERE operator_id=$1", [operator]);
  assert.equal((await call("GET", "/api/dmc/subagencies", expiredToken)).status, 401);

  const revokedToken = await start();
  await pool.query("UPDATE user_permissions SET allowed=false WHERE user_id=$1 AND module=$2", [operator, SUPPORT_PERMISSION]);
  assert.equal((await call("GET", "/api/dmc/subagencies", revokedToken)).status, 401);
});
