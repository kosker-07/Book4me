// FL1b + FL1g — S1-152: charter block (allotment) and scheduled net fare stay separate, and a
// booking beyond the block answers 409 BLOCK_OVERRUN without writing anything.
// Model: flight_departures (FL1b) — charter => allotment required and <= capacity; scheduled => no
// allotment. Booking: POST /api/flights/bookings (FL1g) decrements the block atomically.
// RED SPEC: nothing below exists at base or on PR #551; see docs/analysis/FL1_151_152_spec.md.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "flight-block-secret-at-least-32-chars";

let db: Pool, server: any, base: string;
let dmcA: string, agencyA: string, packageId: string, token: string;

const req = async (path: string, method = "GET", body?: unknown) => {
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

const contractBody = () => ({
  code: "FL-BLOCK",
  name: "Charter block 2026",
  currency: "EUR",
  cancellationType: "no_show",
  validFrom: "2026-01-01",
  validTo: "2026-12-31",
  fares: [
    { kind: "charter", flightNo: "FL100", airlineName: "Test Air", originIata: "IST", destinationIata: "AYT", aircraftType: "A320", capacity: 180, baggageKg: 20, cabinClass: "Ekonomi", netFareMinor: 12000, releaseDays: 30 },
    { kind: "scheduled", flightNo: "FL200", airlineName: "Test Air", originIata: "IST", destinationIata: "AYT", aircraftType: "B737", capacity: 160, baggageKg: 15, cabinClass: "Ekonomi", netFareMinor: 15000 }
  ]
});

const openFlight = async () => {
  await db.query("UPDATE agencies SET contract_services = $2 WHERE id = $1", [agencyA, ["flight"]]);
  await db.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (package_id,module) DO UPDATE SET enabled = true", [packageId]);
  await db.query("INSERT INTO agency_module_toggles(agency_id,module,enabled) VALUES($1,'flight',true) ON CONFLICT (agency_id,module) DO UPDATE SET enabled = true", [agencyA]);
};

let fareId: string;
const makeContract = async () => {
  const r = await req("/api/admin/flights/contracts", "POST", contractBody());
  assert.equal(r.status, 201, "precondition: a valid flight contract is created");
  const row = (await db.query("SELECT id FROM flight_fares WHERE flight_contract_id=(SELECT id FROM flight_contracts WHERE owner_agency_id=$1) AND kind='charter'", [agencyA])).rows[0];
  assert.ok(row, "precondition: the charter fare exists");
  fareId = row.id;
  return r.body;
};

/** Inserts a departure directly; returns the raised error message or null when the row is accepted. */
const insertDeparture = async (fields: Record<string, unknown>) => {
  const cols = ["flight_fare_id", "flight_no", "departs_at", ...Object.keys(fields)];
  const vals = [fareId, "FL100", "2026-06-01T08:00:00Z", ...Object.values(fields)];
  const placeholders = vals.map((_, i) => "$" + (i + 1)).join(",");
  try {
    await db.query(`INSERT INTO flight_departures(${cols.join(",")}) VALUES(${placeholders})`, vals);
    return null;
  } catch (e: any) {
    return String(e.message ?? e);
  }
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
  await db.query("INSERT INTO packages(id,name) VALUES($1,'Flight Standard')", [packageId]);
  await db.query("INSERT INTO agencies(id,name,type,package_id) VALUES($1,'DMC A','master',$2)", [agencyA, packageId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [opId, opId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyA, agencyA + "@test.local", agencyA]);
  token = issueSession({ sub: agencyA, role: "master_agency", agencyId: agencyA, ver: 0 }, process.env.SESSION_SECRET!);
  await openFlight();
  await makeContract();
});

// -------------------------------------------------- S1-152 model: charter block vs scheduled net fare

test("S1-152a a charter departure without an allotment is refused", { skip }, async () => {
  const err = await insertDeparture({ kind: "charter", capacity: 180, allotment: null });
  assert.ok(err, "the database refuses a charter block with no allotment");
  assert.match(err, /allotment/i, "the error names the allotment");
});

test("S1-152b a charter departure keeps its block and stays a separate charter row", { skip }, async () => {
  assert.equal(await insertDeparture({ kind: "charter", capacity: 180, allotment: 40 }), null);
  const d = (await db.query("SELECT kind, capacity, allotment FROM flight_departures WHERE flight_fare_id=$1", [fareId])).rows[0];
  assert.equal(d.kind, "charter");
  assert.equal(d.allotment, 40);
});

test("S1-152c a charter allotment larger than the aircraft capacity is refused", { skip }, async () => {
  const err = await insertDeparture({ kind: "charter", capacity: 180, allotment: 200 });
  assert.ok(err, "allotment <= capacity is enforced");
  assert.match(err, /allotment|capacity/i);
});

test("S1-152d a scheduled departure carrying an allotment is refused", { skip }, async () => {
  const err = await insertDeparture({ kind: "scheduled", capacity: 160, allotment: 10 });
  assert.ok(err, "scheduled flights have no block");
  assert.match(err, /scheduled|allotment/i);
});

test("S1-152e a scheduled departure stores the net fare and no allotment", { skip }, async () => {
  assert.equal(await insertDeparture({ kind: "scheduled", capacity: 160, allotment: null }), null);
  const d = (await db.query("SELECT kind, allotment FROM flight_departures WHERE flight_fare_id=$1", [fareId])).rows[0];
  assert.equal(d.kind, "scheduled");
  assert.equal(d.allotment, null);
});

// -------------------------------------------------- S1-152 booking: block overrun rejected

const bookDeparture = async (seats: number) => {
  const d = (await db.query("SELECT id FROM flight_departures WHERE flight_fare_id=$1", [fareId])).rows[0];
  return req("/api/flights/bookings", "POST", { departureId: d.id, seats });
};

test("S1-152f a booking beyond the remaining block answers 409 BLOCK_OVERRUN and writes nothing", { skip }, async () => {
  await insertDeparture({ kind: "charter", capacity: 180, allotment: 2 });
  const r = await bookDeparture(3);
  assert.equal(r.status, 409);
  assert.equal(r.body?.error, "BLOCK_OVERRUN");
  const n = (await db.query("SELECT count(*)::int AS n FROM flight_bookings")).rows[0].n;
  assert.equal(n, 0, "no booking row is written");
  const left = (await db.query("SELECT allotment FROM flight_departures WHERE flight_fare_id=$1", [fareId])).rows[0].allotment;
  assert.equal(left, 2, "the block is untouched");
});

test("S1-152g a booking inside the block decrements the block by the seats sold", { skip }, async () => {
  await insertDeparture({ kind: "charter", capacity: 180, allotment: 5 });
  const r = await bookDeparture(2);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const left = (await db.query("SELECT allotment FROM flight_departures WHERE flight_fare_id=$1", [fareId])).rows[0].allotment;
  assert.equal(left, 3);
});
