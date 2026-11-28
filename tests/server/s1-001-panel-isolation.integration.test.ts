import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// S1-001: the operator, DMC and sub-agency panels have separate permission matrices. A role may
// read only its own panel's list routes; every other role gets 403 with no data in the body.
// A gate role that has no tenant scope is refused with 404 and no data, and is listed in `unscoped`.
// Allowed roles below are transcribed from each route's own gate, with the source location, so a
// gate change must update this table rather than silently pass. A gate that admits a role from
// another panel is recorded in `crossPanel` and reported on #753; this test does not change it.
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1-001-panel-isolation-secret-at-least-32";

type Panel = "operator" | "dmc" | "agency";
type Role = "system_admin" | "back_office" | "master_agency" | "sub_agency";

const ALL_ROLES: Role[] = ["system_admin", "back_office", "master_agency", "sub_agency"];
const PANEL_ROLES: Record<Panel, Role[]> = {
  operator: ["system_admin", "back_office"],
  dmc: ["master_agency"],
  agency: ["sub_agency"]
};

interface Row {
  panel: Panel;
  route: string;
  /** Roles the route's own gate allows. */
  allowed: Role[];
  /** Where that gate lives, for review. */
  gate: string;
  /** Roles outside the panel that the gate still admits, with the reason. */
  crossPanel?: Role[];
  crossPanelNote?: string;
  /** Gate roles that reach the handler but are refused for missing tenant scope: 404, no rows. */
  unscoped?: Role[];
  unscopedNote?: string;
}

const ROWS: Row[] = [
  // Operator panel (S1.2). Back office is platform-wide but not the package-catalogue authority.
  { panel: "operator", route: "/api/admin/platform-settings", allowed: ["system_admin", "back_office"],
    gate: "server/admin-routes.ts:27" },
  { panel: "operator", route: "/api/admin/packages", allowed: ["system_admin"],
    gate: "server/admin-routes.ts:664" },
  { panel: "operator", route: "/api/admin/query-log", allowed: ["system_admin"],
    gate: "server/query-log.ts:78" },
  { panel: "operator", route: "/api/admin/fx-rates", allowed: ["system_admin", "back_office", "master_agency"],
    gate: "server/contract-routes.ts:234 (managers, server/admin-routes.ts:21)",
    crossPanel: ["master_agency"],
    crossPanelNote: "Accepted by tech lead, #753 21:00 UTC: the gate admits master_agency to the operator FX read. The read sits in contract-routes.ts for DMC contract loading in non-EUR currencies, reference data with no tenant rows, so the route is not changed here." },
  { panel: "operator", route: "/api/admin/audit", allowed: ["system_admin", "back_office"],
    gate: "server/audit-read-routes.ts:31" },

  // DMC panel (S1.3).
  { panel: "dmc", route: "/api/dmc/users", allowed: ["master_agency"],
    gate: "server/password-reset-routes.ts:27" },
  { panel: "dmc", route: "/api/dmc/subagencies", allowed: ["master_agency"],
    gate: "server/dmc-routes.ts:14 (access, :10)" },
  { panel: "dmc", route: "/api/dmc/permissions", allowed: ["master_agency"],
    gate: "server/dmc-routes.ts:132" },
  { panel: "dmc", route: "/api/dmc/credit-approvals", allowed: ["system_admin", "back_office", "master_agency"],
    gate: "server/app.ts:1013 (creditApprovers), server/app.ts:1008 (creditScope)",
    unscoped: ["system_admin", "back_office"],
    unscopedNote: "#676/S1-257: the operator handles credit for the sub-agencies it opened, so the role gate admits system_admin and back_office. Neither has an agency tenant, creditScope finds no buyer scope, and the read answers 404 NOT_FOUND with no rows.",
    crossPanel: ["system_admin", "back_office"],
    crossPanelNote: "Reported on #753 for tech-lead review. The grant is the S1-257 operator credit scope, and the read stays empty (404) until a tenant scope exists." },
  { panel: "dmc", route: "/api/dmc/audit", allowed: ["master_agency"],
    gate: "server/audit-read-routes.ts:32" },

  // Sub-agency panel (S1.3).
  { panel: "agency", route: "/api/agency/hotels", allowed: ["sub_agency"],
    gate: "server/app.ts:223" },
  { panel: "agency", route: "/api/agency/bookings", allowed: ["sub_agency"],
    gate: "server/app.ts:992" },
  { panel: "agency", route: "/api/agency/audit", allowed: ["sub_agency"],
    gate: "server/audit-read-routes.ts:33" }
];

let pool: any, server: Server, base: string;
const tokens: Record<Role, string> = {} as Record<Role, string>;

async function call(path: string, token: string) {
  const res = await fetch(base + path, { headers: { authorization: "Bearer " + token } });
  const raw = await res.text();
  let body: unknown;
  try { body = JSON.parse(raw); } catch { body = raw; }
  return { status: res.status, body };
}

const hasDataRows = (body: unknown) => {
  if (!body || typeof body !== "object") return false;
  for (const value of Object.values(body as Record<string, unknown>)) {
    if (Array.isArray(value) && value.length) return true;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = Object.values(value as Record<string, unknown>);
      if (nested.some(v => Array.isArray(v) && v.length)) return true;
    }
  }
  return false;
};

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => {
  if (skip) return;
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  const { hashPassword, issueSession } = await import("../../server/security");
  await pool.query("TRUNCATE agencies, users CASCADE");
  const dmcId = randomUUID(), subId = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'S1-001 DMC','master')", [dmcId]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'S1-001 Sub','sub',$2)", [subId, dmcId]);
  const passwordHash = hashPassword("test-password-123");
  const places: Array<[Role, string | null]> = [
    ["system_admin", null], ["back_office", null], ["master_agency", dmcId], ["sub_agency", subId]
  ];
  for (const [role, agencyId] of places) {
    const userId = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [userId, role + "@s1-001.local", passwordHash, role, agencyId]);
    tokens[role] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
});

for (const row of ROWS) {
  for (const role of ALL_ROLES) {
    test("S1-001 panel: " + role + " → " + row.route, { skip }, async () => {
      const res = await call(row.route, tokens[role]);
      if (row.allowed.includes(role) && row.unscoped?.includes(role)) {
        assert.equal(res.status, 404, JSON.stringify({ role, route: row.route, res }));
        assert.deepEqual(res.body, { error: "NOT_FOUND" }, "unscoped read must not carry data");
        assert.equal(hasDataRows(res.body), false, "unscoped read must not carry data rows");
      } else if (row.allowed.includes(role)) {
        assert.equal(res.status, 200, JSON.stringify({ role, route: row.route, res }));
        assert.ok(res.body && typeof res.body === "object", "allowed read must return an object");
      } else {
        assert.equal(res.status, 403, JSON.stringify({ role, route: row.route, res }));
        assert.deepEqual(res.body, { error: "FORBIDDEN" }, "cross-panel denial must not carry data");
        assert.equal(hasDataRows(res.body), false, "cross-panel denial must not carry data rows");
      }
    });
  }
}

// Guards the table itself: a role may not reach another panel's routes unless the row records the
// cross-panel grant above. A new grant therefore fails here until it is reviewed.
test("S1-001 panel: no role reaches another panel's routes", { skip }, () => {
  for (const row of ROWS) {
    const foreign = row.allowed.filter(role => !PANEL_ROLES[row.panel].includes(role));
    assert.deepEqual(foreign, row.crossPanel ?? [], "unrecorded cross-panel grant on " + row.route);
  }
});
