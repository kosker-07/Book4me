import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
// S1-002 / S1-003 — SEC-SWEEP part C: contract, contract-import, distribution-rule and currency routes.
// Foreign and missing ids must answer identically (404); platform/operator-only routes are role gates (403).
const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "tenant-404-contracts-secret-at-least-32";
const terms = {
  cancellationPolicy: { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "nights", noShowPenaltyValue: 1 },
  paymentTerms: { dueDaysBeforeCheckIn: 7 }
};
let pool: any, server: Server, base: string, tA: string, tB: string;
let hotelB: string, roomB: string, planB: string, contractB: string, ruleB: string, importB: string;
async function call(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: unknown;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}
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
  const { hashPassword, issueSession } = await import("../../server/security");
  await pool.query("TRUNCATE agencies, users CASCADE");
  const a = randomUUID(), b = randomUUID(), ua = randomUUID(), ub = randomUUID();
  for (const [id, name] of [[a, "Contract A"], [b, "Contract B"]])
    await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')", [id, name]);
  for (const [id, agency, email] of [[ua, a, "contract-a@local.test"], [ub, b, "contract-b@local.test"]])
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
      [id, email, hashPassword("test-password-123"), agency]);
  tA = issueSession({ sub: ua, role: "master_agency", agencyId: a, ver: 0 }, process.env.SESSION_SECRET!);
  tB = issueSession({ sub: ub, role: "master_agency", agencyId: b, ver: 0 }, process.env.SESSION_SECRET!);

  const hotel = await call("POST", "/api/admin/hotels", tB, { name: "Contract B Hotel", location: "Antalya" });
  assert.equal(hotel.status, 201, JSON.stringify(hotel));
  hotelB = (hotel.body as any).id;
  const room = await call("POST", "/api/admin/hotels/" + hotelB + "/rooms", tB, { name: "Standard", maxAdults: 2, maxChildren: 0 });
  assert.equal(room.status, 201, JSON.stringify(room));
  roomB = (room.body as any).id;
  const plan = await call("POST", "/api/admin/rooms/" + roomB + "/rate-plans", tB, { boardName: "RO", currency: "EUR", ...terms });
  assert.equal(plan.status, 201, JSON.stringify(plan));
  planB = (plan.body as any).id;
  const contract = await call("POST", "/api/admin/hotels/" + hotelB + "/contracts", tB, {
    code: "C_" + randomUUID().slice(0, 8).toUpperCase(), name: "Contract B", currency: "EUR",
    validFrom: "2026-01-01", validTo: "2027-12-31", sellerLegalName: "Contract B Seller Ltd", status: "draft"
  });
  assert.equal(contract.status, 201, JSON.stringify(contract));
  contractB = (contract.body as any).id;
  const rule = await call("POST", "/api/admin/contracts/" + contractB + "/nationality-rules", tB, { ruleType: "include", countryCode: "DE" });
  assert.equal(rule.status, 201, JSON.stringify(rule));
  ruleB = (rule.body as any).id;
  const imported = await pool.query(
    "INSERT INTO contract_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview) VALUES($1,$2,$3,$4,$5) RETURNING id",
    [b, ub, "sweep-c.xlsx", "b".repeat(64), JSON.stringify({ plans: [], skipped: [], readerWarnings: [] })]);
  importB = imported.rows[0].id;
});

// Every non-role-gate case: S1-002 contracts: <METHOD> <route>.
const cases = [
  { method: "POST", route: "/api/admin/hotels/:id/contracts", id: () => hotelB, error: "NOT_FOUND",
    body: { code: "OWN_C_" + randomUUID().slice(0, 8).toUpperCase(), name: "Owner Contract", currency: "EUR", sellerLegalName: "Owner Seller Ltd" }, ownerStatus: 201 },
  { method: "GET", route: "/api/admin/hotels/:id/contracts", id: () => hotelB, error: "NOT_FOUND", ownerStatus: 200 },
  { method: "GET", route: "/api/admin/contracts/:id", id: () => contractB, error: "NOT_FOUND", ownerStatus: 200 },
  { method: "PATCH", route: "/api/admin/contracts/:id", id: () => contractB, error: "NOT_FOUND", body: { name: "Updated Contract" }, ownerStatus: 200 },
  { method: "POST", route: "/api/admin/contracts/:id/rate-plans", id: () => contractB, error: "NOT_FOUND", body: () => ({ ratePlanId: planB }), ownerStatus: 200 },
  { method: "POST", route: "/api/admin/contracts/:id/nationality-rules", id: () => contractB, error: "NOT_FOUND",
    body: { ruleType: "include", countryCode: "FR" }, ownerStatus: 201 },
  { method: "DELETE", route: "/api/admin/nationality-rules/:id", id: () => ruleB, error: "NOT_FOUND", ownerStatus: 200 },
  { method: "GET", route: "/api/admin/contracts/:id/eligibility?nationalities=DE", id: () => contractB, error: "NOT_FOUND", ownerStatus: 200 },
  { method: "POST", route: "/api/contracts/import/:id/confirm", id: () => importB, error: "IMPORT_NOT_FOUND", body: { ...terms }, ownerStatus: 200 }
];
for (const item of cases) {
  test("S1-002 contracts: " + item.method + " " + item.route.split("?")[0], { skip }, async () => {
    const id = item.id();
    assert.ok(id, "fixture missing for " + item.route);
    const body = typeof item.body === "function" ? (item.body as () => unknown)() : item.body;
    const foreign = await call(item.method, item.route.replace(":id", id), tA, body);
    const absent = await call(item.method, item.route.replace(":id", randomUUID()), tA, body);
    assert.equal(foreign.status, 404, JSON.stringify({ route: item.route, foreign }));
    assert.deepEqual(foreign, absent, "foreign/missing leak on " + item.route);
    assert.deepEqual(foreign.body, { error: item.error });
    const owner = await call(item.method, item.route.replace(":id", id), tB, body);
    assert.equal(owner.status, item.ownerStatus, "owner positive control " + item.route + " " + JSON.stringify(owner));
  });
}

// Platform-only route: a DMC gets 403 before any lookup (role gate, not a tenant 404 case).
test("S1-002 contracts: PATCH /api/admin/currencies/:code", { skip }, async () => {
  const res = await call("PATCH", "/api/admin/currencies/USD", tA, { active: false });
  assert.equal(res.status, 403, JSON.stringify(res));
});
