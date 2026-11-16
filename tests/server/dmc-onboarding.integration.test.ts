// S1-040 — operator opens a DMC, and the panel starts CLOSED (S1.5 steps 1 and 5).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "onboarding-integration-secret-32-chars";

let db: Pool, server: any, base: string;
let admin: string, dmc: string, packageId: string;

const req = async (path: string, role: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + role }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => { if (skip) return; await new Promise<void>(r => server.close(() => r())); await db.end(); });

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE dmc_onboarding, agencies, users, packages CASCADE");
  const adminId = randomUUID(), dmcId = randomUUID();
  packageId = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Existing DMC','master')", [dmcId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminId, adminId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [dmcId, dmcId + "@test.local", dmcId]);
  const secret = process.env.SESSION_SECRET!;
  admin = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  dmc = issueSession({ sub: dmcId, role: "master_agency", agencyId: dmcId, ver: 0 }, secret);
});

test("S1-040 DMC is opened by the operator, starts closed, and its admin cannot reach the panel", { skip }, async () => {
  const opened = await req("/api/operator/dmcs", admin, "POST", { name: "Acme Travel GmbH", adminEmail: "admin@acme.example", packageId });
  assert.equal(opened.status, 201);
  assert.equal(opened.body.name, "Acme Travel GmbH");
  assert.equal(opened.body.subdomain, "acme-travel-gmbh");
  assert.equal(opened.body.address, "acme-travel-gmbh.bed4book.com");
  assert.equal(opened.body.panelOpen, false);

  const row = (await db.query("SELECT * FROM dmc_onboarding WHERE agency_id=$1", [opened.body.id])).rows[0];
  assert.equal(row.panel_open, false);
  assert.equal(row.contract_signed_bed4book, false);
  assert.equal(row.contract_signed_dmc, false);
  assert.equal(row.documents_approved, 0);
  assert.equal(row.admin_approved, false);

  const agency = (await db.query("SELECT type,package_id,active FROM agencies WHERE id=$1", [opened.body.id])).rows[0];
  assert.equal(agency.type, "master");
  assert.equal(agency.package_id, packageId);
  assert.equal(agency.active, true);

  // The admin account exists but must not be able to sign in and browse: onboarding grants no access.
  const user = (await db.query("SELECT role,agency_id,force_password_change FROM users WHERE id=$1", [opened.body.adminUserId])).rows[0];
  assert.equal(user.role, "master_agency");
  assert.equal(user.agency_id, opened.body.id);
  assert.equal(user.force_password_change, true);
  const dmcSession = issueSession({ sub: opened.body.adminUserId, role: "master_agency", agencyId: opened.body.id, ver: 0 }, process.env.SESSION_SECRET!);
  const blocked = await req("/api/dmc/subagencies", dmcSession);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error, "PASSWORD_CHANGE_REQUIRED");

  const audit = await db.query("SELECT action FROM audit_logs WHERE entity_id=$1 ORDER BY id", [opened.body.id]);
  assert.deepEqual(audit.rows.map(r => r.action), ["dmc.opened"]);
});

test("S1-040 a DMC whose gates are incomplete is refused with DMC_PANEL_CLOSED, and the database refuses to open it", { skip }, async () => {
  const opened = await req("/api/operator/dmcs", admin, "POST", { name: "Pending DMC", adminEmail: "owner@pending.example", packageId });
  assert.equal(opened.status, 201);

  await db.query("UPDATE users SET force_password_change=false WHERE id=$1", [opened.body.adminUserId]);
  const session = issueSession({ sub: opened.body.adminUserId, role: "master_agency", agencyId: opened.body.id, ver: 0 }, process.env.SESSION_SECRET!);
  assert.equal((await req("/api/dmc/subagencies", session)).body.error, "DMC_PANEL_CLOSED");
  assert.equal((await req("/api/me", session)).status, 403);

  // Signing both sides alone is not enough — the four documents and the admin approval are still missing.
  await db.query("UPDATE dmc_onboarding SET contract_signed_bed4book=true, contract_signed_dmc=true WHERE agency_id=$1", [opened.body.id]);
  assert.equal((await req("/api/dmc/subagencies", session)).body.error, "DMC_PANEL_CLOSED");

  // The invariant is enforced by the database, not only by the route.
  await assert.rejects(
    db.query("UPDATE dmc_onboarding SET panel_open=true WHERE agency_id=$1", [opened.body.id]),
    /dmc_onboarding_panel_open_gate/);

  await db.query("UPDATE dmc_onboarding SET documents_approved=4, admin_approved=true, panel_open=true WHERE agency_id=$1", [opened.body.id]);
  assert.equal((await req("/api/dmc/subagencies", session)).status, 200);
});

test("S1-040 only the operator opens a DMC; the input is validated and duplicates are refused", { skip }, async () => {
  assert.equal((await req("/api/operator/dmcs", dmc, "POST", { name: "Sneaky DMC", adminEmail: "x@y.example", packageId })).status, 403);

  const missing = await req("/api/operator/dmcs", admin, "POST", {});
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error, "INVALID_INPUT");
  assert.deepEqual(Object.keys(missing.body.fields).sort(), ["adminEmail", "name", "packageId"]);

  assert.equal((await req("/api/operator/dmcs", admin, "POST", { name: "Bad Mail", adminEmail: "not-an-email", packageId })).status, 400);
  assert.equal((await req("/api/operator/dmcs", admin, "POST", { name: "Bad Pkg", adminEmail: "a@b.example", packageId: randomUUID() })).body.error, "INVALID_PACKAGE");
  assert.equal((await req("/api/operator/dmcs", admin, "POST", { name: "Reserved", adminEmail: "a@b.example", packageId, subdomain: "admin" })).body.error, "INVALID_INPUT");
  assert.equal((await req("/api/operator/dmcs", admin, "POST", { name: "Bad Slug", adminEmail: "a@b.example", packageId, subdomain: "-nope-" })).body.error, "INVALID_INPUT");

  assert.equal((await req("/api/operator/dmcs", admin, "POST", { name: "First", adminEmail: "same@acme.example", packageId })).status, 201);
  const before = (await db.query("SELECT count(*)::int AS n FROM agencies WHERE name IN ('Second','Third')")).rows[0].n;
  const dupMail = await req("/api/operator/dmcs", admin, "POST", { name: "Second", adminEmail: "same@acme.example", packageId });
  assert.equal(dupMail.status, 409); assert.equal(dupMail.body.error, "EMAIL_ALREADY_EXISTS");
  const dupSlug = await req("/api/operator/dmcs", admin, "POST", { name: "Third", adminEmail: "other@acme.example", packageId, subdomain: "first" });
  assert.equal(dupSlug.status, 409); assert.equal(dupSlug.body.error, "SUBDOMAIN_TAKEN");

  // A refused creation is rolled back whole: no agency, no user, no onboarding row.
  const after = (await db.query("SELECT count(*)::int AS n FROM agencies WHERE name IN ('Second','Third')")).rows[0].n;
  assert.equal(before, 0);
  assert.equal(after, 0, "a refused creation leaves no DMC behind");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM users WHERE lower(email)='other@acme.example'")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM dmc_onboarding")).rows[0].n, 1);
  assert.equal((await req("/api/operator/dmcs/not-a-uuid", admin)).status, 404);
});
