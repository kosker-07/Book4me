// FL1a — S1-150 flight contract form (400 on a missing field, nothing written; charter vs scheduled
// `kind` stored) and the API half of S1-153 (Flight off => 403; another DMC's flight => 404 as if absent;
// list/get scoped to the owner). Routes: POST/GET /api/admin/flights/contracts, GET /:id.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "flight-contract-secret-at-least-32-chars";

let db: Pool, server: any, base: string;
let dmcA: string, dmcB: string, agencyA: string, agencyB: string, packageId: string, operator: string;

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
    },
    {
      kind: "scheduled", flightNo: "FL200", airlineName: "Test Air", originIata: "IST", destinationIata: "AYT",
      aircraftType: "B737", capacity: 160, baggageKg: 15, cabinClass: "Ekonomi", netFareMinor: 15000
    }
  ],
  ...over
});

const countContracts = async () => (await db.query("SELECT count(*)::int AS n FROM flight_contracts")).rows[0].n;
const countFares = async () => (await db.query("SELECT count(*)::int AS n FROM flight_fares")).rows[0].n;

/** Opens Flight for one agency: contract service + package module + operator per-agency toggle. */
const openFlight = async (agencyId: string) => {
  await db.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [agencyId, ["flight"]]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (package_id,module) DO UPDATE SET enabled = true", [packageId]);
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (agency_id,module) DO UPDATE SET enabled = true", [agencyId]);
};

const closeFlight = async (agencyId: string) => {
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'flight',false) ON CONFLICT (agency_id,module) DO UPDATE SET enabled = false", [agencyId]);
};

const createContract = async (token: string, over: Record<string, unknown> = {}) => {
  const r = await req("/api/admin/flights/contracts", token, "POST", contractBody(over));
  assert.equal(r.status, 201, "precondition: a valid flight contract is created");
  return r.body;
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
  const opId = randomUUID();
  packageId = randomUUID();
  agencyA = randomUUID();
  agencyB = randomUUID();
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Flight Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,'DMC A','master',$2)", [agencyA, packageId]);
  await db.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,'DMC B','master',$2)", [agencyB, packageId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [opId, opId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyA, agencyA + "@test.local", agencyA]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyB, agencyB + "@test.local", agencyB]);
  const secret = process.env.SESSION_SECRET!;
  operator = issueSession({ sub: opId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  dmcA = issueSession({ sub: agencyA, role: "master_agency", agencyId: agencyA, ver: 0 }, secret);
  dmcB = issueSession({ sub: agencyB, role: "master_agency", agencyId: agencyB, ver: 0 }, secret);
  await openFlight(agencyA);
  await openFlight(agencyB);
});

// ---------------------------------------------------------------- S1-150 form input

test("S1-150a a valid flight contract stores one draft contract, both fare kinds and one audit row with the fare count", { skip }, async () => {
  const created = await createContract(dmcA);

  const contract = (await db.query("SELECT * FROM flight_contracts WHERE owner_agency_id=$1 AND code=$2", [agencyA, "FL-2026"])).rows[0];
  assert.ok(contract, "the contract row exists");
  assert.equal(contract.status, "draft");
  assert.equal(contract.currency.trim(), "EUR");

  const fares = (await db.query("SELECT kind, flight_no, net_fare_minor FROM flight_fares WHERE flight_contract_id=$1 ORDER BY kind", [contract.id])).rows;
  assert.equal(fares.length, 2);
  assert.deepEqual(fares.map(f => f.kind), ["charter", "scheduled"], "charter and scheduled stay separate rows");

  const audit = (await db.query("SELECT action, entity_type, entity_id, after FROM audit_logs WHERE entity_id=$1", [contract.id])).rows;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, "flight_contract.created");
  assert.equal(Number(audit[0].after.fareCount ?? audit[0].after.fare_count), 2, "the audit entry records the fare count");
});

test("S1-150b a missing required field answers 400 with the field name and writes nothing", { skip }, async () => {
  const beforeC = await countContracts();
  const beforeF = await countFares();
  const body: any = contractBody();
  delete body.currency;

  const r = await req("/api/admin/flights/contracts", dmcA, "POST", body);
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "INVALID_FLIGHT_CONTRACT");
  assert.equal(r.body.fields?.currency, true, "the answer names the missing field");
  assert.equal(await countContracts(), beforeC, "no contract row");
  assert.equal(await countFares(), beforeF, "no fare row");
});

test("S1-150c an unknown cancellation type answers 400 and writes nothing", { skip }, async () => {
  const beforeC = await countContracts();
  const r = await req("/api/admin/flights/contracts", dmcA, "POST", contractBody({ cancellationType: "flexible" }));
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "INVALID_FLIGHT_CONTRACT");
  assert.equal(await countContracts(), beforeC);
});

test("S1-150d a fare with the same origin and destination answers 400 and stores neither the contract nor the other fare", { skip }, async () => {
  const beforeC = await countContracts();
  const beforeF = await countFares();
  const body = contractBody();
  body.fares[0].destinationIata = body.fares[0].originIata;

  const r = await req("/api/admin/flights/contracts", dmcA, "POST", body);
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "INVALID_FLIGHT_CONTRACT");
  assert.equal(await countContracts(), beforeC, "the contract is not written when a fare is invalid");
  assert.equal(await countFares(), beforeF, "no partial fare set");
});

test("S1-150e a duplicate code for the same owner answers 409 and leaves no fare rows", { skip }, async () => {
  await createContract(dmcA);
  const contracts = await countContracts();
  const fares = await countFares();

  const r = await req("/api/admin/flights/contracts", dmcA, "POST", contractBody());
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "FLIGHT_CONTRACT_DUPLICATE");
  assert.equal(await countContracts(), contracts, "no second contract row");
  assert.equal(await countFares(), fares, "no fare rows from the refused request");
});

test("S1-150f validTo before validFrom answers 400 and writes nothing", { skip }, async () => {
  const beforeC = await countContracts();
  const r = await req("/api/admin/flights/contracts", dmcA, "POST", contractBody({ validFrom: "2027-05-01", validTo: "2027-04-01" }));
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "INVALID_FLIGHT_CONTRACT");
  assert.equal(await countContracts(), beforeC);
});

// ---------------------------------------------------------------- S1-153 API half

test("S1-153a a DMC without the effective Flight permission gets 403 on every flight route and writes nothing", { skip }, async () => {
  await closeFlight(agencyA);
  const r = await req("/api/admin/flights/contracts", dmcA, "POST", contractBody());
  assert.equal(r.status, 403);
  assert.equal(r.body.error, "FLIGHT_SCOPE_MISSING");
  assert.equal(await countContracts(), 0, "no row is written for a closed DMC");

  const list = await req("/api/admin/flights/contracts", dmcA);
  assert.equal(list.status, 403);
  assert.equal(list.body.error, "FLIGHT_SCOPE_MISSING");
});

test("S1-153b the package matrix alone can close Flight even when the agency toggle is on", { skip }, async () => {
  await db.query("UPDATE package_modules SET enabled = false WHERE package_id=$1 AND module='flight'", [packageId]);
  const r = await req("/api/admin/flights/contracts", dmcA, "POST", contractBody());
  assert.equal(r.status, 403, "effective permission = contract ∩ matrix ∩ toggle ∩ role");
  assert.equal(r.body.error, "FLIGHT_SCOPE_MISSING");
  assert.equal(await countContracts(), 0);
});

test("S1-153c another DMC's contract answers 404 with the same body as a non-existent id", { skip }, async () => {
  const ownedByB = await createContract(dmcB);
  const foreign = await req("/api/admin/flights/contracts/" + ownedByB.id, dmcA);
  const missing = await req("/api/admin/flights/contracts/" + randomUUID(), dmcA);
  assert.equal(foreign.status, 404);
  assert.equal(missing.status, 404);
  assert.deepEqual(foreign.body, missing.body, "a foreign contract is indistinguishable from an absent one");
});

test("S1-153d list and get are scoped to the owner; the platform operator sees both agencies", { skip }, async () => {
  const a = await createContract(dmcA);
  const b = await createContract(dmcB);

  const listA = await req("/api/admin/flights/contracts", dmcA);
  assert.equal(listA.status, 200);
  assert.deepEqual(listA.body.map((x: any) => x.id), [a.id], "A sees only its own contract");

  const listB = await req("/api/admin/flights/contracts", dmcB);
  assert.deepEqual(listB.body.map((x: any) => x.id), [b.id], "B sees only its own contract");

  const own = await req("/api/admin/flights/contracts/" + a.id, dmcA);
  assert.equal(own.status, 200);
  assert.equal(own.body.id, a.id);

  const all = await req("/api/admin/flights/contracts", operator);
  assert.equal(all.status, 200);
  assert.deepEqual([...all.body.map((x: any) => x.id)].sort(), [a.id, b.id].sort(), "the operator is platform-wide");
});
