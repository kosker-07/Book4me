// COV-FLT2 — the rest of S1-153 (menu/action gate, write scope, role gate) plus gap pins for the
// flight slices that have no implementation yet: S1-157 (flight-time change -> transfer time + notification),
// S1-158 (occupancy / sales-speed report), S1-159 (F6 competitor screen closed by its own key).
// The S1-157/158/159 cases are GAP PINS: they assert the capability is absent today. When the slice lands
// each pin goes red on purpose and must be replaced by a behaviour test.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import { MODULES, TOGGLE_GATED, canAccess, effectiveModules } from "../../server/permissions";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "flight-scope-secret-at-least-32-chars";

let db: Pool, server: any, base: string;
let agencyA: string, agencyB: string, subAgency: string, packageId: string, dmcA: string, dmcB: string, subA: string;

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed };
};

const contractBody = (over: Record<string, unknown> = {}) => ({
  code: "FL-2026",
  name: "Charter 2026",
  currency: "EUR",
  cancellationType: "no_show",
  validFrom: "2026-01-01",
  validTo: "2026-12-31",
  fares: [
    {
      kind: "charter", flightNo: "FL100", airlineName: "Test Air", originIata: "IST", destinationIata: "AYT",
      aircraftType: "A320", capacity: 180, baggageKg: 20, cabinClass: "Ekonomi", netFareMinor: 12000, releaseDays: 30
    }
  ],
  ...over
});

const createContract = async (token: string, over: Record<string, unknown> = {}) => {
  const r = await req("/api/admin/flights/contracts", token, "POST", contractBody(over));
  assert.equal(r.status, 201, "precondition: a valid flight contract is created");
  return r.body;
};

const openFlight = async (agencyId: string) => {
  await db.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [agencyId, ["flight"]]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (package_id,module) DO UPDATE SET enabled = true", [packageId]);
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (agency_id,module) DO UPDATE SET enabled = true", [agencyId]);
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
  await db.query("TRUNCATE agencies, users, packages CASCADE");
  packageId = randomUUID();
  agencyA = randomUUID();
  agencyB = randomUUID();
  const subUser = randomUUID();
  subAgency = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Flight Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,'DMC A','master',$2)", [agencyA, packageId]);
  await db.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,'DMC B','master',$2)", [agencyB, packageId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyA, agencyA + "@test.local", agencyA]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyB, agencyB + "@test.local", agencyB]);
  await db.query("INSERT INTO agencies(id,name,type,package_id,parent_agency_id) VALUES($1,'Sub A','sub',$2,$3)", [subAgency, packageId, agencyA]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','sub_agency',$3)", [subUser, subUser + "@test.local", subAgency]);
  const secret = process.env.SESSION_SECRET!;
  dmcA = issueSession({ sub: agencyA, role: "master_agency", agencyId: agencyA, ver: 0 }, secret);
  dmcB = issueSession({ sub: agencyB, role: "master_agency", agencyId: agencyB, ver: 0 }, secret);
  subA = issueSession({ sub: subUser, role: "sub_agency", agencyId: subAgency, ver: 0 }, secret);
  await openFlight(agencyA);
  await openFlight(agencyB);
});

// ---------------------------------------------------------------- S1-153 menu / action / API gate

test("S1-153e a closed DMC gets 403 FLIGHT_SCOPE_MISSING on the detail route before the id is even parsed, and its data survives reopening", { skip }, async () => {
  const created = await createContract(dmcA);
  await db.query("UPDATE agency_module_toggles SET enabled = false WHERE agency_id = $1 AND module = 'flight'", [agencyA]);

  const own = await req("/api/admin/flights/contracts/" + created.id, dmcA);
  assert.equal(own.status, 403, "the detail read is gated as well as the list and the write");
  assert.equal(own.body.error, "FLIGHT_SCOPE_MISSING");

  const garbage = await req("/api/admin/flights/contracts/not-a-uuid", dmcA);
  assert.equal(garbage.status, 403, "the module gate answers before the id check, so a closed DMC learns nothing");
  assert.equal(garbage.body.error, "FLIGHT_SCOPE_MISSING");

  await openFlight(agencyA);
  const reopened = await req("/api/admin/flights/contracts/" + created.id, dmcA);
  assert.equal(reopened.status, 200, "closing Flight never deletes or hides the DMC's own data over time");
  assert.equal(reopened.body.fares.length, 1);
});

test("S1-153f a DMC write ignores ownerAgencyId: the contract lands in the caller's own book", { skip }, async () => {
  const r = await req("/api/admin/flights/contracts", dmcA, "POST", contractBody({ ownerAgencyId: agencyB }));
  assert.equal(r.status, 201);

  const stored = (await db.query("SELECT owner_agency_id, loaded_by_agency_id FROM flight_contracts WHERE id = $1", [r.body.id])).rows[0];
  assert.equal(stored.owner_agency_id, agencyA, "the body cannot choose another DMC as the owner");
  assert.equal(stored.loaded_by_agency_id, agencyA);

  const listB = await req("/api/admin/flights/contracts", dmcB);
  assert.deepEqual(listB.body, [], "DMC B's book is untouched");
  const foreign = await req("/api/admin/flights/contracts/" + r.body.id, dmcB);
  assert.equal(foreign.status, 404, "and B still sees it as absent");
});

test("S1-153g a sub_agency user is refused by the action gate even when Flight is open for its agency", { skip }, async () => {
  const created = await createContract(dmcA);

  const write = await req("/api/admin/flights/contracts", subA, "POST", contractBody({ code: "FL-SUB" }));
  assert.equal(write.status, 403, "flight contract management stays with the agency manager");
  assert.equal(write.body.error, "FORBIDDEN");

  assert.equal((await req("/api/admin/flights/contracts", subA)).status, 403);
  assert.equal((await req("/api/admin/flights/contracts/" + created.id, subA)).status, 403);

  const rows = await db.query("SELECT count(*)::int AS n FROM flight_contracts WHERE owner_agency_id = $1", [agencyA]);
  assert.equal(rows.rows[0].n, 1, "the refused write left no row behind");
});

test("S1-153h the menu gate hides Flight as soon as any single permission input is off", { skip: false }, () => {
  const allOn = {
    contractServices: ["flight"], packageModuleEnabled: true, roleTemplate: ["flight"], agencyToggleEnabled: true
  };
  assert.equal(canAccess("flight", allOn), true, "precondition: all gates on shows the menu entry");

  assert.equal(canAccess("flight", { ...allOn, contractServices: [] }), false, "no signed contract scope");
  assert.equal(canAccess("flight", { ...allOn, packageModuleEnabled: false }), false, "package matrix closed");
  assert.equal(canAccess("flight", { ...allOn, roleTemplate: [] }), false, "role template has no flight");
  assert.equal(canAccess("flight", { ...allOn, agencyToggleEnabled: false }), false, "operator toggle closed");
  assert.equal(canAccess("flight", { ...allOn, userPermission: false }), false, "a per-user denial always wins");
});

// ---------------------------------------------------------------- S1-157 / S1-158 / S1-159 gap pins

const columns = async (table: string) =>
  (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1", [table]))
    .rows.map((r: any) => String(r.column_name));

test("S1-157a gap pin: a flight write cannot touch a transfer time and sends no notification, because no flight time or transfer link exists", { skip }, async () => {
  const fareColumns = await columns("flight_fares");
  assert.equal(fareColumns.some((c: string) => /depart|arriv|schedule|flight_time/i.test(c)), false,
    "flight_fares stores no departure/arrival time, so there is nothing a time change could propagate from");

  const bookingColumns = await columns("bookings");
  assert.equal(bookingColumns.some((c: string) => /flight|transfer/i.test(c)), false,
    "bookings carry no flight or transfer link, so a time change cannot reach a transfer");

  const transferTables = (await db.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE '%transfer%'"))
    .rows.map((r: any) => String(r.table_name));
  assert.deepEqual(transferTables, [], "no transfer store exists yet");

  const notified = async () => (await db.query("SELECT count(*)::int AS n FROM owner_notifications")).rows[0].n;
  const before = await notified();
  const created = await createContract(dmcA);
  assert.equal(await notified(), before, "a flight contract write sends no notification");

  const audits = await db.query("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1", [created.id]);
  assert.equal(audits.rows[0].n, 1, "the write records exactly its own audit row and fires no extra side effect");
});

test("S1-158a gap pin: no flight occupancy or sales-speed report can be computed, because sales never reference a flight fare", { skip }, async () => {
  const fareColumns = await columns("flight_fares");
  assert.ok(fareColumns.includes("capacity"), "capacity is stored on the fare");

  const bookingColumns = await columns("bookings");
  assert.equal(bookingColumns.some((c: string) => /fare|flight/i.test(c)), false,
    "no booking points at a flight fare, so sold seats cannot be counted");

  const views = (await db.query("SELECT table_name FROM information_schema.views WHERE table_schema='public' AND table_name ~ 'flight|occupanc|sales_speed'"))
    .rows.map((r: any) => String(r.table_name));
  assert.deepEqual(views, [], "no occupancy or sales-speed view exists");

  const token = dmcA;
  const report = await req("/api/reports/sales", token);
  const status = report.status;
  assert.ok([200, 403, 404].includes(status), "the sales report route answers, it just has no flight dimension");
  if (status === 200) {
    const row = report.body?.[0] ?? report.body?.rows?.[0];
    if (row) assert.equal(Object.keys(row).some((k: string) => /flight|occupanc|seat/i.test(k)), false,
      "the sales report exposes no flight occupancy or sales-speed column");
  }
});

test("S1-159a gap pin: F6 has no key in the client module list, so no DMC screen can be switched on for it", { skip: false }, () => {
  assert.equal(TOGGLE_GATED.includes("benchmark"), true, "the operator toggle list already reserves the F6 slot");
  assert.equal((MODULES as readonly string[]).includes("benchmark"), false,
    "but F6 is not a client module: no matrix or menu entry can open a competitor screen");

  const allOn = {
    contractServices: [...MODULES, "benchmark"], packageModuleEnabled: true,
    roleTemplate: [...MODULES, "benchmark"], agencyToggleEnabled: true
  };
  assert.equal(effectiveModules(allOn).includes("benchmark" as any), false,
    "the effective module list never yields a benchmark entry even when every other gate is open");
  assert.equal(canAccess("benchmark", { ...allOn, agencyToggleEnabled: false }), false,
    "and with the F6-style toggle off it is closed, fail-closed like every other toggle-gated module");
});
