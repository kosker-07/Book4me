// S1-091 (tour and guide vouchers) and S1-092 (supplier e-mails) scope pins.
// Tours, guides and service suppliers are in the spec text but not built in the product: no tables,
// no routes, no supplier mail. These tests hold that line, so a later change that adds such a
// surface has to come with its own task and tests instead of silently growing an untested area.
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

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

test("S1-091-1 tour and guide APIs are not built: the paths do not exist", { skip }, async () => {
  assert.equal(await mounted("/api/agency/bookings/" + randomUUID() + "/voucher"), true, "control: hotel voucher route is mounted");
  for (const p of ["/api/agency/tours", "/api/agency/tours/" + randomUUID(), "/api/agency/guides", "/api/agency/tour-bookings", "/api/operator/tours", "/api/admin/tours"]) {
    assert.equal(await mounted(p), false, p + " must not exist without a task");
    assert.equal(await call("POST", p), 404, "POST " + p + " must not exist");
  }
});

test("S1-091-2 only hotel bookings have a voucher; tour and guide vouchers are not built", { skip }, async () => {
  assert.equal(await mounted("/api/agency/bookings/" + randomUUID() + "/voucher"), true);
  assert.equal(await mounted("/api/backoffice/bookings/" + randomUUID() + "/voucher"), true);
  for (const p of ["/api/agency/bookings/" + randomUUID() + "/tour-voucher", "/api/agency/bookings/" + randomUUID() + "/guide-voucher", "/api/backoffice/bookings/" + randomUUID() + "/tour-voucher"]) {
    assert.equal(await mounted(p), false, p + " must not exist without a task");
  }
});

test("S1-091-3 schema holds no tour or guide table, so no tour data can be stored", { skip }, async () => {
  const r = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND (table_name ~* 'tour' OR table_name ~* 'guide' OR table_name ~* 'excursion')");
  assert.deepEqual(r.rows.map((x: any) => x.table_name), []);
});

test("S1-091-4 the sales report has no guide dimension", { skip }, async () => {
  assert.equal(await mounted("/api/reports/sales"), true);
  assert.equal(await mounted("/api/reports/sales.csv"), true);
  for (const p of ["/api/reports/guides", "/api/reports/guide-sales", "/api/reports/tours"]) {
    assert.equal(await mounted(p), false, p + " must not exist without a task");
  }
});

test("S1-092-1 supplier API modules never send e-mail or write the outbox", { skip }, async () => {
  const files = filesUnder("server/suppliers").filter(f => f.endsWith(".ts"));
  assert.ok(files.length > 5, "supplier modules are present");
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), "utf8");
    assert.ok(!src.includes("enqueueMail"), f + " must not send mail");
    assert.ok(!src.includes("email_outbox"), f + " must not write the outbox");
  }
});

test("S1-092-2 no service-supplier entity exists to receive an automatic supplier e-mail", { skip }, async () => {
  const r = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND (table_name ~* 'service_supplier' OR table_name ~* 'supplier_contact' OR table_name ~* 'tour_supplier')");
  assert.deepEqual(r.rows.map((x: any) => x.table_name), []);
});

test("S1-092-3 no supplier mail kind is produced anywhere in the server", { skip }, async () => {
  const files = filesUnder("server").filter(f => f.endsWith(".ts"));
  assert.ok(files.length > 50, "server sources are present");
  const offenders = files.filter(f => /kind:\s*["'`](supplier|service_supplier|tour_supplier|guide)_/.test(readFileSync(join(ROOT, f), "utf8")));
  assert.deepEqual(offenders, []);
});
