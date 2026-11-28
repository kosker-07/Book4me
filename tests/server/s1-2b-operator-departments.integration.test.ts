// S1.2b (test IDs S1-014, S1-016, S1-017, S1-018): operator department membership, department
// permission templates and per-user overrides. Effective permission is
//   (department template ∪ per-user grants) − per-user revocations
// and a revocation always wins. Owner / system_admin keeps full access. Every change is audited.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-2b-operator-departments-secret-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.CRM_REMINDER_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.MAIL_WORKER = "off";

let pool: any, server: Server, base = "";
const PW = "operator-department-password-1";
const ids = { finance: randomUUID(), reservations: randomUUID(), owner: randomUUID(), admin: randomUUID() };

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

const member = (userId: string, department: string) =>
  pool.query("INSERT INTO operator_department_members(user_id, department) VALUES($1,$2)", [userId, department]);
const override = (userId: string, department: string, module: string, action: string, allowed: boolean) =>
  pool.query("INSERT INTO operator_permission_overrides(user_id, department, module, action, allowed) VALUES($1,$2,$3,$4,$5)",
    [userId, department, module, action, allowed]);

const MISSING = randomUUID();

const USERS = {
  "product-contracts": { id: randomUUID(), email: "gate-product@test.local" },
  commercial: { id: randomUUID(), email: "gate-commercial@test.local" },
  management: { id: randomUUID(), email: "gate-management@test.local" },
  "distribution-pricing": { id: randomUUID(), email: "gate-distribution@test.local" },
  reservations: { id: randomUUID(), email: "gate-reservations@test.local" },
  reports: { id: randomUUID(), email: "gate-reports@test.local" },
  operations: { id: randomUUID(), email: "gate-operations@test.local" },
  flight: { id: randomUUID(), email: "gate-flight@test.local" },
  finance: { id: randomUUID(), email: "gate-finance@test.local" },
  integrations: { id: randomUUID(), email: "gate-integrations@test.local" },
  hr: { id: randomUUID(), email: "gate-hr@test.local" },
  none: { id: randomUUID(), email: "gate-none@test.local" },
  admin: { id: randomUUID(), email: "gate-admin@test.local" }
} as const;
type Department = keyof typeof USERS;
type GatedDepartment = Exclude<Department, "operations" | "flight" | "finance" | "hr" | "none" | "admin">;

type Route = [method: string, path: string, body?: unknown];

// One representative route per gated file and per action, keyed by the department that owns it.
const ROUTES: Record<GatedDepartment, Route[]> = {
  "product-contracts": [
    ["GET", "/api/admin/hotels"],
    ["GET", "/api/admin/hotels/" + MISSING],
    ["POST", "/api/admin/hotels", {}],
    ["GET", "/api/admin/hotels/" + MISSING + "/special-offers"],
    ["PATCH", "/api/admin/special-offers/" + MISSING, {}],
    ["GET", "/api/admin/market-groups"],
    ["GET", "/api/contracts/imports"]
  ],
  commercial: [
    ["GET", "/api/admin/agencies"],
    ["GET", "/api/admin/agencies/" + MISSING],
    ["PATCH", "/api/admin/agencies/" + MISSING, {}],
    ["POST", "/api/admin/agencies/" + MISSING + "/suspend", {}],
    ["GET", "/api/crm/reminder-rules"]
  ],
  management: [
    ["GET", "/api/admin/users"],
    ["GET", "/api/admin/users/" + MISSING],
    ["GET", "/api/admin/platform-settings"],
    ["GET", "/api/admin/audit"]
  ],
  "distribution-pricing": [
    ["GET", "/api/admin/distribution-rules"],
    ["POST", "/api/admin/distribution-rules", {}],
    ["GET", "/api/admin/publication-agencies"],
    ["POST", "/api/admin/publications", {}],
    ["PATCH", "/api/admin/publications/" + MISSING, {}],
    ["DELETE", "/api/admin/publications/" + MISSING]
  ],
  reservations: [
    ["GET", "/api/backoffice/bookings"],
    ["GET", "/api/backoffice/bookings/" + MISSING + "/proformas"],
    ["GET", "/api/backoffice/bookings/" + MISSING + "/voucher"],
    ["GET", "/api/backoffice/hotels"],
    ["GET", "/api/backoffice/hotels/" + MISSING + "/rooms"]
  ],
  integrations: [
    ["GET", "/api/mail/counters"],
    ["GET", "/api/mail/inbox"],
    ["GET", "/api/mail/outbox"],
    ["GET", "/api/mail/inbox/" + MISSING]
  ],
  reports: [
    ["GET", "/api/reports/sales"],
    ["GET", "/api/reports/sales.csv"]
  ]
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
  await pool.query(`TRUNCATE operator_department_members, operator_permission_overrides, audit_logs,
    idempotency_keys, login_attempts, users CASCADE`);
  await pool.query("UPDATE operator_departments SET allowed = true");
  const hash = hashPassword(PW);
  await pool.query(
    `INSERT INTO users(id,email,password_hash,role,agency_id) VALUES
       ($1,'dept-finance@test.local',$4,'back_office',NULL),
       ($2,'dept-reservations@test.local',$4,'back_office',NULL),
       ($3,'dept-owner@test.local',$4,'system_admin',NULL),
       ($5,'dept-admin@test.local',$4,'system_admin',NULL)`,
    [ids.finance, ids.reservations, ids.owner, hash, ids.admin]);
  for (const user of Object.values(USERS).filter((u) => u.email !== USERS.admin.email))
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'back_office',NULL)",
      [user.id, user.email, hash]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'system_admin',NULL)",
    [USERS.admin.id, USERS.admin.email, hash]);
});

test("S1-014: a Finance-only operator gets Finance, is refused Reservations/Commercial, and /api/me lists one department", { skip }, async () => {
  await member(ids.finance, "finance");
  const token = await login("dept-finance@test.local");

  const me = await call("GET", "/api/me", undefined, token);
  assert.equal(me.status, 200, JSON.stringify(me.body));
  assert.deepEqual(me.body.departments, ["finance"], "only the assigned department is exposed to the UI");
  assert.deepEqual(me.body.modules, ["finance"]);

  assert.equal((await call("GET", "/api/finance/balances", undefined, token)).status, 200, "Finance API is open");
  const reservations = await call("GET", "/api/backoffice/bookings", undefined, token);
  assert.equal(reservations.status, 403, JSON.stringify(reservations.body));
  assert.equal(reservations.body.error, "DEPARTMENT_FORBIDDEN");
  const commercial = await call("GET", "/api/admin/agencies", undefined, token);
  assert.equal(commercial.status, 403, JSON.stringify(commercial.body));
  assert.equal(commercial.body.error, "DEPARTMENT_FORBIDDEN");

  const owner = await login("dept-owner@test.local");
  const ownerMe = await call("GET", "/api/me", undefined, owner);
  assert.ok(ownerMe.body.departments.includes("finance") && ownerMe.body.departments.includes("commercial"),
    "owner sees every department");
  assert.equal((await call("GET", "/api/backoffice/bookings", undefined, owner)).status, 200, "owner keeps full access");
  assert.equal((await call("GET", "/api/admin/agencies", undefined, owner)).status, 200, "owner keeps full access");
});

test("S1-016: template + per-user override resolve together and a revocation always wins", { skip }, async () => {
  const { loadOperatorAccess, canOperator } = await import("../../server/operator-departments");
  await member(ids.finance, "finance");
  await override(ids.finance, "finance", "finance", "view", false);
  const access = await loadOperatorAccess(ids.finance);
  assert.equal(canOperator(access, "finance", "finance", "view"), false, "a revocation wins over the template");
  assert.equal(canOperator(access, "finance", "finance", "export"), true, "other actions in the template stay");

  await pool.query("DELETE FROM operator_permission_overrides WHERE user_id=$1", [ids.finance]);
  await override(ids.finance, "finance", "finance", "export", true);
  const extended = await loadOperatorAccess(ids.finance);
  assert.equal(canOperator(extended, "finance", "finance", "export"), true, "an explicit grant extends the template");
  assert.equal(canOperator(extended, "reservations", "reservations", "view"), false, "a grant cannot leave the assigned department");

  const token = await login("dept-finance@test.local");
  await override(ids.finance, "finance", "finance", "view", false);
  const denied = await call("GET", "/api/finance/balances", undefined, token);
  assert.equal(denied.status, 403, JSON.stringify(denied.body));
  assert.equal(denied.body.error, "DEPARTMENT_FORBIDDEN", "the API reads the override on every request");
});

test("S1-017: membership, template and override changes are audited with before/after", { skip }, async () => {
  const token = await login("dept-admin@test.local");

  const setMembers = await call("PUT", `/api/admin/operator/users/${ids.finance}/departments`,
    { departments: ["finance", "reservations"] }, token);
  assert.equal(setMembers.status, 200, JSON.stringify(setMembers.body));
  assert.deepEqual(setMembers.body.departments, ["finance", "reservations"]);

  const readBack = await call("GET", `/api/admin/operator/users/${ids.finance}`, undefined, token);
  assert.equal(readBack.status, 200, JSON.stringify(readBack.body));
  assert.deepEqual(readBack.body.departments, ["finance", "reservations"]);
  assert.deepEqual(readBack.body.items, []);

  const setOverride = await call("PUT", `/api/admin/operator/users/${ids.finance}/overrides`,
    { overrides: [{ department: "finance", module: "finance", action: "export", allowed: false }] }, token);
  assert.equal(setOverride.status, 200, JSON.stringify(setOverride.body));

  const setTemplate = await call("PUT", "/api/admin/operator/departments/finance",
    { permissions: [{ module: "finance", action: "export", allowed: false }] }, token);
  assert.equal(setTemplate.status, 200, JSON.stringify(setTemplate.body));

  const rows = (await pool.query(
    "SELECT action, before, after FROM audit_logs WHERE entity_type='operator_permission' ORDER BY created_at, id")).rows;
  const actions = rows.map((r: any) => r.action);
  for (const expected of ["operator.departments_updated", "operator.overrides_updated", "operator.template_updated"])
    assert.ok(actions.includes(expected), `missing audit action ${expected}: ${actions.join(",")}`);
  for (const row of rows) {
    assert.ok(row.before !== null || row.after !== null, "each change carries the before/after payload");
  }
});

test("S1-018: an unauthorised department is refused and an authorised one keeps the S1.1 404 equivalence", { skip }, async () => {
  await member(ids.finance, "finance");
  await member(ids.reservations, "reservations");
  const finance = await login("dept-finance@test.local");
  const reservations = await login("dept-reservations@test.local");

  const foreign = await call("GET", `/api/backoffice/bookings/${randomUUID()}`, undefined, reservations);
  assert.equal(foreign.status, 404, "a foreign/missing record answers like a missing one");

  const unauthorised = await call("GET", "/api/finance/ledger", undefined, reservations);
  assert.equal(unauthorised.status, 403, JSON.stringify(unauthorised.body));
  assert.equal(unauthorised.body.error, "DEPARTMENT_FORBIDDEN");

  const notAdmin = await call("GET", "/api/admin/operator/departments", undefined, finance);
  assert.equal(notAdmin.status, 403, "only a system_admin may read the templates");
});

test("S1-018: no membership row means no department, and the write routes are gated too", { skip }, async () => {
  const orphan = await login("dept-owner@test.local"); // system_admin keeps full access
  assert.equal((await call("GET", "/api/backoffice/bookings", undefined, orphan)).status, 200);

  await pool.query("UPDATE users SET role = 'back_office' WHERE id = $1", [ids.owner]);
  const unassigned = await login("dept-owner@test.local");
  const me = await call("GET", "/api/me", undefined, unassigned);
  assert.equal(me.status, 200, JSON.stringify(me.body));
  assert.deepEqual(me.body.departments, [], "no membership row is no department, not all departments");
  assert.deepEqual(me.body.modules, []);
  assert.equal((await call("GET", "/api/backoffice/bookings", undefined, unassigned)).status, 403);
  assert.equal((await call("GET", "/api/finance/balances", undefined, unassigned)).status, 403);
  assert.equal((await call("GET", "/api/admin/agencies", undefined, unassigned)).status, 403);

  await member(ids.finance, "finance");
  const finance = await login("dept-finance@test.local");
  const suspended = await call("POST", `/api/admin/agencies/${randomUUID()}/suspend`, { reason: "x" }, finance);
  assert.equal(suspended.status, 403, JSON.stringify(suspended.body));
  assert.equal(suspended.body.error, "DEPARTMENT_FORBIDDEN", "approving a suspension is Commercial, not Finance");
  for (const [method, path, body] of [
    ["PATCH", `/api/backoffice/bookings/${randomUUID()}/status`, { status: "approved" }],
    ["PATCH", `/api/backoffice/bookings/${randomUUID()}/note`, { note: "x" }],
    ["POST", `/api/backoffice/bookings/${randomUUID()}/interventions`, { action: "takeover" }],
    ["POST", `/api/backoffice/bookings/${randomUUID()}/proforma/reissue`, { reason: "x" }]
  ] as const)
    assert.equal((await call(method, path, body, finance)).status, 403, `${method} ${path} is Reservations`);
});

test("S1-018: a new operator user needs at least one department and starts with no other", { skip }, async () => {
  const token = await login("dept-admin@test.local");
  const email = `dept-new-${randomUUID()}@test.local`;
  const missing = await call("POST", "/api/admin/users", { email, password: PW, role: "back_office" }, token);
  assert.equal(missing.status, 400, JSON.stringify(missing.body));
  assert.equal(missing.body.error, "DEPARTMENTS_REQUIRED");
  const unknown = await call("POST", "/api/admin/users", { email, password: PW, role: "back_office", departments: ["nope"] }, token);
  assert.equal(unknown.status, 400);
  const created = await call("POST", "/api/admin/users", { email, password: PW, role: "back_office", departments: ["finance", "finance"] }, token);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(created.body.departments, ["finance"], "duplicates collapse");

  const newToken = await login(email);
  const me = await call("GET", "/api/me", undefined, newToken);
  assert.deepEqual(me.body.departments, ["finance"]);
  assert.deepEqual(me.body.modules, ["finance"]);
  assert.equal((await call("GET", "/api/finance/ledger", undefined, newToken)).status, 200);
  assert.equal((await call("GET", "/api/backoffice/bookings", undefined, newToken)).status, 403);
});

// S1.2b / S1-018 (S1-016 for revocation): the department gate is enforced server-side on every
// operator route, not only on the department screens.
const forbidden = (r: { status: number; body: any }, department: string) => {
  assert.equal(r.status, 403, JSON.stringify(r.body));
  assert.equal(r.body?.error, "DEPARTMENT_FORBIDDEN");
  assert.equal(r.body?.department, department);
};


for (const [department, routes] of Object.entries(ROUTES) as [Department, Route[]][]) {
  test(`S1-018: an operator reaches only the ${department} routes it is a member of`, { skip }, async () => {
    await member(USERS[department].id, department);
    await member(USERS.hr.id, "hr");
    const token = await login(USERS[department].email);
    const other = await login(USERS.hr.email);
    const outsider = await login(USERS.none.email);
    const admin = await login(USERS.admin.email);

    for (const [method, path, body] of routes) {
      const own = await call(method, path, body, token);
      assert.notEqual(own.body?.error, "DEPARTMENT_FORBIDDEN", `${method} ${path} refused its own department`);
      // CRM is platform-disabled for back_office, so a member stops at the module gate, not the department gate.
      if (own.status === 403) assert.equal(own.body?.error, "CRM_NOT_ENABLED", `${method} ${path}: ${JSON.stringify(own.body)}`);

      forbidden(await call(method, path, body, other), department);
      forbidden(await call(method, path, body, outsider), department);

      const sys = await call(method, path, body, admin);
      assert.notEqual(sys.body?.error, "DEPARTMENT_FORBIDDEN", `system_admin ${method} ${path}`);
    }
  });
}

for (const department of ["operations", "flight", "finance", "hr"] as Department[]) {
  test(`S1-018: a ${department} member is refused every gated department route`, { skip }, async () => {
    await member(USERS[department].id, department);
    const token = await login(USERS[department].email);
    for (const [owner, routes] of Object.entries(ROUTES) as [string, Route[]][]) {
      const [method, path, body] = routes[0];
      forbidden(await call(method, path, body, token), owner);
    }
  });
}

test("S1-018: /api/admin/users splits by the target user - operator staff are Management, DMC users are Commercial", { skip }, async () => {
  const master = randomUUID(), sub = randomUUID(), dmcUser = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'gate-master@test.local','master') ON CONFLICT (id) DO NOTHING", [master]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'gate-sub@test.local','sub',$2) ON CONFLICT (id) DO NOTHING", [sub, master]);
  await pool.query(
    "INSERT INTO users(id,email,password_hash,role,agency_id) SELECT $1,'gate-dmc@test.local',password_hash,'sub_agency',$2 FROM users WHERE id = $3",
    [dmcUser, sub, USERS.management.id]);

  await member(USERS.management.id, "management");
  await member(USERS.commercial.id, "commercial");
  const management = await login(USERS.management.email);
  const commercial = await login(USERS.commercial.email);

  // Operator staff target: Management.
  const staff = await call("GET", "/api/admin/users/" + USERS.hr.id, undefined, management);
  assert.notEqual(staff.body?.error, "DEPARTMENT_FORBIDDEN", JSON.stringify(staff.body));
  forbidden(await call("GET", "/api/admin/users/" + USERS.hr.id, undefined, commercial), "management");

  // DMC target: Commercial.
  const dmc = await call("GET", "/api/admin/users/" + dmcUser, undefined, commercial);
  assert.notEqual(dmc.body?.error, "DEPARTMENT_FORBIDDEN", JSON.stringify(dmc.body));
  forbidden(await call("GET", "/api/admin/users/" + dmcUser, undefined, management), "commercial");
});

// S1-018n/o/p: the LIST splits the same way the :id route does. The list has no target user, so the
// two view rights are resolved once and become a category predicate on the SQL: an agency-less row
// (operator staff) needs Management, an agency-bound row (DMC / sub-agency) needs Commercial.
test("S1-018n: a Management-only operator's user list holds only users without an agency", { skip }, async () => {
  const master = randomUUID(), sub = randomUUID(), dmcUser = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'gate-master@test.local','master') ON CONFLICT (id) DO NOTHING", [master]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'gate-sub@test.local','sub',$2) ON CONFLICT (id) DO NOTHING", [sub, master]);
  await pool.query(
    "INSERT INTO users(id,email,password_hash,role,agency_id) SELECT $1,'gate-dmc@test.local',password_hash,'sub_agency',$2 FROM users WHERE id = $3",
    [dmcUser, sub, USERS.management.id]);

  await member(USERS.management.id, "management");
  const management = await login(USERS.management.email);
  const list = await call("GET", "/api/admin/users", undefined, management);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const items = (list.body as { items: { id: string }[] }).items;
  assert.ok(items.some((u) => u.id === USERS.hr.id), "agency-less operator staff stays visible to Management");
  assert.ok(!items.some((u) => u.id === dmcUser), "an agency-bound user is Commercial, not Management");
});

test("S1-018o: a Commercial-only operator gets the user list with only agency-bound users", { skip }, async () => {
  const master = randomUUID(), sub = randomUUID(), dmcUser = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'gate-master@test.local','master') ON CONFLICT (id) DO NOTHING", [master]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'gate-sub@test.local','sub',$2) ON CONFLICT (id) DO NOTHING", [sub, master]);
  await pool.query(
    "INSERT INTO users(id,email,password_hash,role,agency_id) SELECT $1,'gate-dmc@test.local',password_hash,'sub_agency',$2 FROM users WHERE id = $3",
    [dmcUser, sub, USERS.management.id]);

  await member(USERS.commercial.id, "commercial");
  const commercial = await login(USERS.commercial.email);
  const list = await call("GET", "/api/admin/users", undefined, commercial);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const items = (list.body as { items: { id: string }[] }).items;
  assert.ok(items.some((u) => u.id === dmcUser), "agency-bound users stay visible to Commercial");
  assert.ok(!items.some((u) => u.id === USERS.hr.id), "operator staff is Management, not Commercial");
});

test("S1-018p: a user list needs Management or Commercial; both rights see both groups", { skip }, async () => {
  const master = randomUUID(), sub = randomUUID(), dmcUser = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'gate-master@test.local','master') ON CONFLICT (id) DO NOTHING", [master]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'gate-sub@test.local','sub',$2) ON CONFLICT (id) DO NOTHING", [sub, master]);
  await pool.query(
    "INSERT INTO users(id,email,password_hash,role,agency_id) SELECT $1,'gate-dmc@test.local',password_hash,'sub_agency',$2 FROM users WHERE id = $3",
    [dmcUser, sub, USERS.management.id]);

  // Neither right: refused, and the refusal still names Management.
  forbidden(await call("GET", "/api/admin/users", undefined, await login(USERS.none.email)), "management");

  // Both rights: one list holds both groups.
  await member(USERS.hr.id, "management");
  await member(USERS.hr.id, "commercial");
  const both = await login(USERS.hr.email);
  const list = await call("GET", "/api/admin/users", undefined, both);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const items = (list.body as { items: { id: string }[] }).items;
  assert.ok(items.some((u) => u.id === USERS.hr.id) && items.some((u) => u.id === dmcUser),
    "an operator with both rights sees agency-less and agency-bound users");
});

test("S1-016: revoking the exact (department, module, action) key wins over the department template", { skip }, async () => {
  await member(USERS["product-contracts"].id, "product-contracts");
  const token = await login(USERS["product-contracts"].email);

  const before = await call("GET", "/api/admin/hotels", undefined, token);
  assert.equal(before.status, 200, JSON.stringify(before.body));

  await override(USERS["product-contracts"].id, "product-contracts", "hotel", "view", false);

  forbidden(await call("GET", "/api/admin/hotels", undefined, token), "product-contracts");
  forbidden(await call("GET", "/api/admin/hotels/" + MISSING, undefined, token), "product-contracts");
  forbidden(await call("GET", "/api/admin/market-groups", undefined, token), "product-contracts");

  // The revocation is keyed to `view`: another module's action on the same department still passes.
  const write = await call("POST", "/api/admin/hotels", {}, token);
  assert.notEqual(write.body?.error, "DEPARTMENT_FORBIDDEN", "view revocation must not revoke `create`");
});

test("S1-016: a per-user grant restores an action inside a department the user belongs to", { skip }, async () => {
  await member(USERS["product-contracts"].id, "product-contracts");
  const token = await login(USERS["product-contracts"].email);

  // Narrow the department template, so only the per-user grant can allow `create`.
  await pool.query("UPDATE operator_departments SET allowed = false WHERE department = 'product-contracts' AND module = 'hotel' AND action = 'create'");
  forbidden(await call("POST", "/api/admin/hotels", {}, token), "product-contracts");

  await override(USERS["product-contracts"].id, "product-contracts", "hotel", "create", true);
  const granted = await call("POST", "/api/admin/hotels", {}, token);
  assert.notEqual(granted.body?.error, "DEPARTMENT_FORBIDDEN", "the per-user grant must allow `create`");

  // The grant stays inside the department: another department is still refused.
  forbidden(await call("GET", "/api/admin/users", undefined, token), "management");
});

test("S1-018: a department disabled by management refuses even its own members", { skip }, async () => {
  await member(USERS.reports.id, "reports");
  const token = await login(USERS.reports.email);
  await pool.query("UPDATE operator_departments SET allowed = false WHERE department = 'reports'");
  forbidden(await call("GET", "/api/reports/sales", undefined, token), "reports");
});

test("S1-018: the gate is server-side - the audit trail records no route access for a refused operator", { skip }, async () => {
  await member(USERS.hr.id, "hr");
  const token = await login(USERS.hr.email);
  const count = async () =>
    (await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE actor_id = $1", [USERS.hr.id])).rows[0].n as number;
  const before = await count();
  forbidden(await call("GET", "/api/admin/platform-settings", undefined, token), "management");
  assert.equal(await count(), before, "a refused request must not reach the handler that writes an audit row");
});
