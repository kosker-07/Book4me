// S1-091 (tour and guide vouchers) and S1-092 (supplier e-mails) — pins folded in from PR #658.
//
// #658 held these lines while nothing was built: no tour table, no voucher route, no supplier mail.
// #1240 built the surface on the tour-ops layer, so the same seven pins are flipped to hold the new
// contract: the surface exists, it is authenticated, it is gated, and the old guesses stay absent.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "s1091-integration-secret-at-least-32";
process.env.MAIL_WORKER = "off";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
let pool: any, server: Server, base = "";

async function call(method: string, path: string) {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json" } });
  return r.status;
}

/** A route that is mounted answers 401 without a token; an unknown path answers 404. */
const mounted = async (path: string) => (await call("GET", path)) !== 404;

function filesUnder(dir: string): string[] {
  const abs = join(ROOT, dir);
  return readdirSync(abs).flatMap(name => {
    const rel = join(dir, name);
    return statSync(join(ROOT, rel)).isDirectory() ? filesUnder(rel) : [rel];
  });
}

const tables = async (pattern: string) =>
  (await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name ~* $1 ORDER BY table_name",
    [pattern])).rows.map((x: any) => x.table_name as string);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

test("S1-091-1 the tour APIs exist on the tour-ops layer and ask for a token", { skip }, async () => {
  assert.equal(await mounted("/api/tour-ops/board"), true, "the tour board is mounted");
  assert.equal(await mounted("/api/tour-ops/outputs/guide-sheet.csv"), true, "the guide sheet export is mounted");
  assert.equal(await call("GET", "/api/tour-ops/board"), 401, "no token, no tour board");
  assert.equal(await mounted("/api/admin/tours"), true, "the tour product catalogue is mounted");
  for (const p of ["/api/agency/tours", "/api/operator/tours"]) {
    assert.equal(await mounted(p), false, p + " is still not a route: tours live under /api/tour-ops");
  }
});

test("S1-091-2 a tour voucher is sold on a departure, not on a hotel booking", { skip }, async () => {
  const dep = randomUUID();
  assert.equal(await mounted("/api/tour-ops/departures/" + dep + "/vouchers"), true, "voucher list is mounted");
  assert.equal(await call("POST", "/api/tour-ops/departures/" + dep + "/vouchers"), 401, "no token, no sale");
  for (const p of ["/api/agency/bookings/" + randomUUID() + "/tour-voucher", "/api/agency/bookings/" + randomUUID() + "/guide-voucher"]) {
    assert.equal(await mounted(p), false, p + " is still absent");
  }
});

test("S1-091-3 the tour, voucher and guide-cash tables exist", { skip }, async () => {
  const found = await tables("tour|guide");
  for (const name of ["tour_guide_cash", "tour_guide_vouchers", "tour_departures", "tours"]) {
    assert.ok(found.includes(name), name + " is missing: " + JSON.stringify(found));
  }
});

test("S1-091-4 the sales report has no guide dimension yet", { skip }, async () => {
  assert.equal(await mounted("/api/reports/sales"), true);
  assert.equal(await mounted("/api/reports/sales.csv"), true);
  for (const p of ["/api/reports/guides", "/api/reports/guide-sales", "/api/reports/tours"]) {
    assert.equal(await mounted(p), false, p + " is still absent");
  }
});

test("S1-092-1 supplier modules never send e-mail or write the outbox", { skip }, async () => {
  const files = filesUnder("server/suppliers").filter(f => f.endsWith(".ts"));
  assert.ok(files.length > 5, "supplier modules are present");
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), "utf8");
    assert.ok(!src.includes("enqueueMail"), f + " must not send mail");
    assert.ok(!src.includes("email_outbox"), f + " must not write the outbox");
  }
});

test("S1-092-2 a service-supplier entity exists to receive the departure mail", { skip }, async () => {
  const found = await tables("supplier");
  assert.ok(found.includes("tour_supplier_contacts"), "tour_supplier_contacts is missing: " + JSON.stringify(found));
});

test("S1-092-3 the supplier departure mail is produced by the tour-ops layer", { skip }, async () => {
  const files = filesUnder("server").filter(f => f.endsWith(".ts"));
  assert.ok(files.length > 50, "server sources are present");
  const senders = files.filter(f => readFileSync(join(ROOT, f), "utf8").includes('kind: "tour_supplier_departure"'));
  assert.deepEqual(senders, ["server/tour-ops.ts"]);
});
