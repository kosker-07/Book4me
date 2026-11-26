// TRF-OPS-3 (S1-263, S1-264): one job read, fleet edit/deactivate and the greeter clash.
// HTTP + database. Proves the single-job read stays tenant-scoped, a retired vehicle leaves the
// picker while assigned jobs keep it, crew edits are audited and a greeter overlap is flagged.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "trf-ops-3-secret-at-least-32-bytes";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, p: string, token: string, body?: object) {
  const r = await fetch(base + p, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : await r.text(), headers: r.headers };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

interface World { dmcA: string; dmcB: string; t: Record<"masterA" | "masterB", string> }
let w: World;

const seedAgency = (id: string, name: string, services: string[], packageId: string) =>
  pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,contract_services,package_id) VALUES ($1,$2,'master',null,$3,$4)",
    [id, name, services, packageId]);

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE transfer_job_status_history, transfer_ops_jobs, transfer_pickup_times,
    transfer_crew, transfer_vehicles, transfer_bookings, bookings, transfer_products, transfer_contracts,
    packages, package_modules, agency_module_toggles, agencies, users, audit_logs CASCADE`);
  const dmcA = randomUUID(), dmcB = randomUUID(), pkg = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES ($1,'TRF-OPS-3 transfer on')", [pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES ($1,'transfer',true)", [pkg]);
  await seedAgency(dmcA, "Ops Three Alpha", ["hotel", "transfer"], pkg);
  await seedAgency(dmcB, "Ops Three Bravo", ["hotel", "transfer"], pkg);
  const t = {} as World["t"];
  for (const [key, agency] of [["masterA", dmcA], ["masterB", dmcB]] as const) {
    const uid = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'master_agency',$4)",
      [uid, `trf-ops-3-${key}@test.local`, hashPassword("integration-password-1"), agency]);
    t[key] = issueSession({ sub: uid, role: "master_agency", agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
  }
  w = { dmcA, dmcB, t };
});

const manualJob = (over: Record<string, unknown> = {}) => ({
  direction: "departure", airport: "AYT", region: "BELEK", hotelName: "Belek Resort",
  flightNumber: "TK2408", flightAt: "2026-12-01T08:00:00Z", serviceDate: "2026-12-01",
  fromPoint: "Belek Resort", toPoint: "AYT", pax: { adults: 2, children: 0, infants: 0 },
  luggage: 2, serviceClass: "private", guestName: "Ayse Yilmaz", guestPhone: "+90 555 000 00 00",
  note: "Lobby 2", ...over
});

const createJob = async (over: Record<string, unknown> = {}) => {
  const r = await call("POST", "/api/transfer-ops/jobs", w.t.masterA, manualJob(over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

const createVehicle = async (over: Record<string, unknown> = {}) => {
  const r = await call("POST", "/api/transfer-ops/vehicles", w.t.masterA,
    { plate: "07 TRF 3", vehicleType: "VIP Van", capacity: 8, ...over });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

const createCrew = async (role: string, name: string, phone = "555") => {
  const r = await call("POST", "/api/transfer-ops/crew", w.t.masterA, { role, name, phone });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};

// S1-263 (G5): one job can be read back by id, inside the caller's operation only.
test("S1-263-read-a a job read by id returns the caller's own job", { skip }, async () => {
  const job = await createJob();
  const read = await call("GET", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  assert.equal(read.body.id, job.id);
  assert.equal(read.body.guestName, "Ayse Yilmaz");
  assert.equal(read.body.vehicleId, null);
});

test("S1-263-read-b another operation's job answers 404 and a bad id is not a 500", { skip }, async () => {
  const job = await createJob();
  const foreign = await call("GET", `/api/transfer-ops/jobs/${job.id}`, w.t.masterB);
  assert.equal(foreign.status, 404, JSON.stringify(foreign.body));
  assert.equal((await call("GET", "/api/transfer-ops/jobs/not-a-uuid", w.t.masterA)).status, 404);
});

// S1-264 (G6): a retired vehicle leaves the picker; a job that already has it keeps it.
test("S1-264-veh-a deactivating a vehicle removes it from the picker but not from assigned jobs", { skip }, async () => {
  const vehicle = await createVehicle();
  const job = await createJob();
  const assigned = await call("POST", `/api/transfer-ops/jobs/${job.id}/assign`, w.t.masterA, { vehicleId: vehicle.id });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.body));

  const patched = await call("PATCH", `/api/transfer-ops/vehicles/${vehicle.id}`, w.t.masterA, { active: false, capacity: 10 });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.active, false);
  assert.equal(patched.body.capacity, 10);

  const picker = await call("GET", "/api/transfer-ops/vehicles", w.t.masterA);
  assert.equal(picker.status, 200, JSON.stringify(picker.body));
  assert.deepEqual(picker.body.items, [], "a retired vehicle is not offered");
  const all = await call("GET", "/api/transfer-ops/vehicles?includeInactive=1", w.t.masterA);
  assert.deepEqual(all.body.items.map((v: any) => v.id), [vehicle.id]);

  const kept = await call("GET", `/api/transfer-ops/jobs/${job.id}`, w.t.masterA);
  assert.equal(kept.body.vehicleId, vehicle.id, "the assigned job keeps the retired vehicle");
  const board = await call("GET", "/api/transfer-ops/board?date=2026-12-01", w.t.masterA);
  assert.equal(board.body.departures[0].items[0].plate, "07 TRF 3");

  assert.equal((await call("PATCH", `/api/transfer-ops/vehicles/${vehicle.id}`, w.t.masterB, { active: false })).status, 404);
  const audits = await pool.query("SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at, action", [vehicle.id]);
  assert.deepEqual(audits.rows.map((r: any) => r.action),
    ["transfer_ops.vehicle.created", "transfer_ops.vehicle.updated"]);
});

// S1-264 (G6): crew edits are real writes with an audit trail.
test("S1-264-veh-b a crew phone update is stored and audited", { skip }, async () => {
  const driver = await createCrew("driver", "Mehmet", "555");
  const patched = await call("PATCH", `/api/transfer-ops/crew/${driver.id}`, w.t.masterA, { phone: "+90 555 111 22 33" });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.phone, "+90 555 111 22 33");
  const list = await call("GET", "/api/transfer-ops/crew?role=driver", w.t.masterA);
  assert.equal(list.body.items[0].phone, "+90 555 111 22 33");

  const audits = await pool.query("SELECT action, after FROM audit_logs WHERE entity_id = $1 ORDER BY created_at", [driver.id]);
  assert.deepEqual(audits.rows.map((r: any) => r.action), ["transfer_ops.crew.created", "transfer_ops.crew.updated"]);
  assert.equal(audits.rows[1].after.phone, "+90 555 111 22 33");
  assert.equal((await call("PATCH", `/api/transfer-ops/crew/${driver.id}`, w.t.masterB, { phone: "x" })).status, 404);
});

// S1-264 (G9): a greeter booked in the same +-2 h window is flagged, outside it is not.
test("S1-264-veh-c a double-booked greeter raises a warning inside the two-hour window", { skip }, async () => {
  const greeter = await createCrew("greeter", "Zeynep");
  const first = await createJob();
  const ok = await call("POST", `/api/transfer-ops/jobs/${first.id}/assign`, w.t.masterA, { greeterId: greeter.id });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.warnings, []);

  const second = await createJob({ guestName: "Second Guest", flightAt: "2026-12-01T09:00:00Z" });
  const clash = await call("POST", `/api/transfer-ops/jobs/${second.id}/assign`, w.t.masterA, { greeterId: greeter.id });
  assert.equal(clash.status, 200, JSON.stringify(clash.body));
  assert.deepEqual(clash.body.warnings, ["GREETER_OVERLAP"]);

  const later = await createJob({ guestName: "Later Guest", flightAt: "2026-12-01T11:30:00Z" });
  const outside = await call("POST", `/api/transfer-ops/jobs/${later.id}/assign`, w.t.masterA, { greeterId: greeter.id });
  assert.equal(outside.status, 200, JSON.stringify(outside.body));
  assert.deepEqual(outside.body.warnings, []);
});
