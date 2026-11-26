// S1.2b / S1-018 (S1-016 for revocation): the department gate is enforced server-side on every
// operator route, not only on the department screens. Each department case asserts three things:
// a member of the department passes the gate, a back_office operator from another department gets
// 403 DEPARTMENT_FORBIDDEN, and a revocation of the exact (department, module, action) key wins.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-2b-department-gates-secret-32";
process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");
process.env.CRM_REMINDER_WORKER = "off";
process.env.REMINDER_WORKER = "off";
process.env.MAIL_WORKER = "off";

let pool: any, server: Server, base = "";
const PW = "department-gate-password-1";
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
  await pool.query("DELETE FROM operator_permission_overrides");
  const hash = hashPassword(PW);
  const rows = Object.values(USERS).filter((u) => u.email !== USERS.admin.email);
  for (const user of rows)
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'back_office',NULL)",
      [user.id, user.email, hash]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'system_admin',NULL)",
    [USERS.admin.id, USERS.admin.email, hash]);
});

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
