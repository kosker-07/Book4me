// LOG1b (S4.6, S4-018) red specs. Contract this file pins down:
//   GET /api/dmc/query-analytics/demand|/lost-demand|/look-to-book?from&to
//     -> 403 ADDON_REQUIRED when the DMC add-on flag is off, own-agency rows only when it is on.
//   GET /api/admin/query-analytics/... -> operator sees every agency and the operator rows.
//   agencies.query_analytics_addon boolean (migration 097) carries the per-DMC flag.
//   server/query-analytics.ts exports runQueryAnalyticsMaintenance({ now, retentionDays }) which
//   builds permanent daily summaries and purges raw query_log rows older than 90 days.
// Fixed fixture: demand per hotel x date, lost demand per region x date, look-to-book per agency.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "query-analytics-tests-secret-at-least-32";

let pool: any, server: Server, base: string;
let dmcA: string, dmcB: string, tokenA: string, tokenB: string, tokenOperator: string;
let hotelA: string, hotelB: string, hotelOperator: string;
const DAY = "2026-10-01";
const OLD_DAY = "2026-07-01";           // > 90 days before the maintenance clock
const NOW = new Date("2026-11-21T00:05:00Z");

async function request(method: string, path: string, token: string) {
  const res = await fetch(base + path, { method, headers: { authorization: "Bearer " + token } });
  const text = await res.text();
  return { status: res.status, body: (text.startsWith("{") ? JSON.parse(text) : text) as any };
}

const tableExists = async (name: string) =>
  Boolean((await pool.query("SELECT to_regclass($1) AS t", ["public." + name])).rows[0]?.t);

/** The add-on flag is the only schema knowledge these specs need; say so when 097 is missing. */
async function setAddon(agencyId: string, on: boolean) {
  const column = await pool.query(
    "SELECT 1 FROM information_schema.columns WHERE table_name='agencies' AND column_name='query_analytics_addon'");
  if (!column.rowCount) throw new Error("migration 097 not applied: agencies.query_analytics_addon is missing");
  await pool.query("UPDATE agencies SET query_analytics_addon=$2 WHERE id=$1", [agencyId, on]);
}

/** One raw search row; created_at follows the stay so date filters are predictable. */
async function seedSearch(entry: {
  actorKind: "api_customer" | "sub_agency" | "dmc" | "operator"; agencyId: string | null; hotelId: string;
  regionId: string; checkIn: string; resultCount: number; rooms?: number; booked?: boolean;
}) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO query_log(id, created_at, actor_kind, agency_id, region_id, hotel_id, check_in, check_out, rooms,
                           adults, children, result_count, zero_result, booked_booking_id)
     VALUES($1,$2::date + INTERVAL '12 hours',$3,$4,$5,$6,$2::date,$2::date + INTERVAL '2 days',$7,2,0,$8,$9,$10)`,
    [id, entry.checkIn, entry.actorKind, entry.agencyId, entry.regionId, entry.hotelId,
     entry.rooms ?? 1, entry.resultCount, entry.resultCount === 0, entry.booked ? randomUUID() : null]);
  return id;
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
  const tables = ["query_log", "agencies", "users"];
  if (await tableExists("query_daily_summary")) tables.push("query_daily_summary");
  if (await tableExists("query_summary_days")) tables.push("query_summary_days");
  await pool.query("TRUNCATE " + tables.join(", ") + " CASCADE");

  dmcA = randomUUID(); dmcB = randomUUID();
  for (const [id, name] of [[dmcA, "DMC A"], [dmcB, "DMC B"]])
    await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,$2,'master')", [id, name]);

  const userA = randomUUID(), userB = randomUUID(), userOperator = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [userA, "analytics-a@tests.local", hashPassword("password-123"), dmcA]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [userB, "analytics-b@tests.local", hashPassword("password-123"), dmcB]);
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'system_admin',NULL)",
    [userOperator, "analytics-op@tests.local", hashPassword("password-123")]);
  tokenA = issueSession({ sub: userA, role: "master_agency", agencyId: dmcA, ver: 0 }, process.env.SESSION_SECRET!);
  tokenB = issueSession({ sub: userB, role: "master_agency", agencyId: dmcB, ver: 0 }, process.env.SESSION_SECRET!);
  tokenOperator = issueSession({ sub: userOperator, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);

  hotelA = randomUUID(); hotelB = randomUUID(); hotelOperator = randomUUID();
  // A: one normal and one zero-result search on the same hotel and region; one of them booked.
  await seedSearch({ actorKind: "dmc", agencyId: dmcA, hotelId: hotelA, regionId: "R1", checkIn: DAY, resultCount: 3, booked: true });
  await seedSearch({ actorKind: "dmc", agencyId: dmcA, hotelId: hotelA, regionId: "R1", checkIn: DAY, resultCount: 0 });
  // B: one zero-result search in another region, never booked.
  await seedSearch({ actorKind: "sub_agency", agencyId: dmcB, hotelId: hotelB, regionId: "R2", checkIn: DAY, resultCount: 0 });
  // Operator demand on R1 and one booking.
  await seedSearch({ actorKind: "operator", agencyId: null, hotelId: hotelOperator, regionId: "R1", checkIn: DAY, resultCount: 5, booked: true });
});

test("S4-018-1 add-on off: the DMC analytics endpoints answer 403 ADDON_REQUIRED", { skip }, async () => {
  for (const path of ["demand", "lost-demand", "look-to-book"]) {
    const res = await request("GET", `/api/dmc/query-analytics/${path}?from=${DAY}&to=${DAY}`, tokenA);
    assert.equal(res.status, 403, path);
    assert.deepEqual(res.body, { error: "ADDON_REQUIRED" }, path);
  }
});

test("S4-018-2 add-on on: a DMC sees only its own rows, never another DMC's or the operator's", { skip }, async () => {
  await setAddon(dmcA, true);
  const demand = await request("GET", `/api/dmc/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(demand.status, 200);
  assert.deepEqual(demand.body.items.map((row: any) => row.hotelId), [hotelA]);
  assert.equal(demand.body.items[0].searches, 2);
  assert.equal(demand.body.items[0].rooms, 2);

  const lost = await request("GET", `/api/dmc/query-analytics/lost-demand?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(lost.status, 200);
  assert.deepEqual(lost.body.items.map((row: any) => row.regionId), ["R1"]);
  assert.equal(lost.body.items[0].zeroResultSearches, 1);
  // B and the operator rows never leak, by id or by count.
  for (const res of [demand, lost]) {
    const text = JSON.stringify(res.body);
    assert.ok(!text.includes(dmcB) && !text.includes(hotelB) && !text.includes(hotelOperator) && !text.includes("R2"));
  }

  // B has the add-on off, so the same DMC-A token opened for B still gets 403.
  const other = await request("GET", `/api/dmc/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenB);
  assert.equal(other.status, 403);
  assert.deepEqual(other.body, { error: "ADDON_REQUIRED" });
  // The admin endpoints stay operator-only.
  const admin = await request("GET", `/api/admin/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(admin.status, 403);

  // Defect 1: a search made by DMC A's own sub-agency belongs to A's channel and is never hidden.
  const subA = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,$2,'sub',$3)", [subA, "Sub A", dmcA]);
  await seedSearch({ actorKind: "sub_agency", agencyId: subA, hotelId: hotelA, regionId: "R1", checkIn: DAY, resultCount: 2 });
  const demandSub = await request("GET", `/api/dmc/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(demandSub.status, 200);
  assert.equal(demandSub.body.items.find((row: any) => row.hotelId === hotelA).searches, 3);
  const lostSub = await request("GET", `/api/dmc/query-analytics/lost-demand?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(lostSub.status, 200);
  assert.equal(lostSub.body.items.find((row: any) => row.regionId === "R1").searches, 3);

  // A hotel owned by DMC A is also A's product, even when another DMC searched it.
  const owned = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location) VALUES($1,$2,'Owned hotel','Test')", [owned, dmcA]);
  const dmcC = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'DMC C','master')", [dmcC]);
  await seedSearch({ actorKind: "dmc", agencyId: dmcC, hotelId: owned, regionId: "R3", checkIn: DAY, resultCount: 2 });
  // An operator search of the same hotel is not part of A's channel: demand for A's product never shows it.
  await seedSearch({ actorKind: "operator", agencyId: null, hotelId: owned, regionId: "R3", checkIn: DAY, resultCount: 4 });
  const demandOwned = await request("GET", `/api/dmc/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(demandOwned.status, 200);
  assert.equal(demandOwned.body.items.find((row: any) => row.hotelId === owned)?.searches, 1);

  // Look-to-book is channel-only: C's search of A's hotel must not expose C's agency id or ratio.
  const ltbOwned = await request("GET", `/api/dmc/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(ltbOwned.status, 200);
  const ltbAgencies = ltbOwned.body.items.map((row: any) => row.agencyId);
  assert.ok(!ltbAgencies.includes(dmcC) && !ltbAgencies.includes(dmcB));
  assert.equal(ltbOwned.body.items.find((row: any) => row.agencyId === dmcA).searches, 2);
  assert.equal(ltbOwned.body.items.find((row: any) => row.agencyId === subA).searches, 1);

  // B, with its add-on on, still sees only B's channel: none of A's, its sub-agency's or C's rows.
  await setAddon(dmcB, true);
  const bAfter = await request("GET", `/api/dmc/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenB);
  assert.equal(bAfter.status, 200);
  assert.deepEqual(bAfter.body.items.map((row: any) => row.hotelId), [hotelB]);
  assert.ok(!JSON.stringify(bAfter.body).includes(subA));
  assert.ok(!JSON.stringify(bAfter.body).includes(owned));
});

test("S4-018-3 operator sees every agency's demand, lost demand and look-to-book", { skip }, async () => {
  const demand = await request("GET", `/api/admin/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenOperator);
  assert.equal(demand.status, 200);
  const byHotel = new Map(demand.body.items.map((row: any) => [row.hotelId, row]));
  assert.equal(byHotel.size, 3);
  assert.equal((byHotel.get(hotelA) as any).searches, 2);
  assert.equal((byHotel.get(hotelB) as any).searches, 1);
  assert.equal((byHotel.get(hotelOperator) as any).searches, 1);
  assert.equal((demand.body.items.find((row: any) => row.hotelId === hotelA)).date, DAY);

  const lost = await request("GET", `/api/admin/query-analytics/lost-demand?from=${DAY}&to=${DAY}`, tokenOperator);
  assert.equal(lost.status, 200);
  const byRegion = new Map(lost.body.items.map((row: any) => [row.regionId, row]));
  assert.equal((byRegion.get("R1") as any).searches, 3);
  assert.equal((byRegion.get("R1") as any).zeroResultSearches, 1);
  assert.equal((byRegion.get("R2") as any).searches, 1);
  assert.equal((byRegion.get("R2") as any).zeroResultSearches, 1);
});

test("S4-018-4 look-to-book is searches divided by bookings, per agency and for the operator", { skip }, async () => {
  const admin = await request("GET", `/api/admin/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenOperator);
  assert.equal(admin.status, 200);
  const byAgency = new Map(admin.body.items.map((row: any) => [row.agencyId ?? "operator", row]));
  const a = byAgency.get(dmcA) as any;
  assert.equal(a.actorKind, "dmc");
  assert.equal(a.searches, 2);
  assert.equal(a.bookings, 1);
  assert.equal(a.lookToBook, 2);
  const b = byAgency.get(dmcB) as any;
  assert.equal(b.searches, 1);
  assert.equal(b.bookings, 0);
  assert.equal(b.lookToBook, null);        // no booking yet: no ratio, never a division by zero
  const op = byAgency.get("operator") as any;
  assert.equal(op.actorKind, "operator");
  assert.equal(op.lookToBook, 1);

  // A gated DMC sees its own line only.
  await setAddon(dmcA, true);
  const own = await request("GET", `/api/dmc/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(own.status, 200);
  assert.deepEqual(own.body.items.map((row: any) => row.agencyId), [dmcA]);
  assert.equal(own.body.items[0].lookToBook, 2);
});

test("S4-018-5 date filters and bad input are rejected the same way as the query log", { skip }, async () => {
  await setAddon(dmcA, true);
  const outside = await request("GET", "/api/dmc/query-analytics/demand?from=2026-10-05&to=2026-10-06", tokenA);
  assert.equal(outside.status, 200);
  assert.deepEqual(outside.body.items, []);
  const reversed = await request("GET", `/api/dmc/query-analytics/demand?from=${DAY}&to=2026-09-01`, tokenA);
  assert.equal(reversed.status, 400);
  assert.deepEqual(reversed.body, { error: "INVALID_DATE_RANGE" });

  // Impossible calendar dates are rejected before they reach a SQL cast.
  for (const q of ["from=2026-02-30&to=2026-03-01", "from=2026-02-01&to=2026-02-30"]) {
    const impossible = await request("GET", `/api/dmc/query-analytics/demand?${q}`, tokenA);
    assert.equal(impossible.status, 400, q);
    assert.deepEqual(impossible.body, { error: "INVALID_DATE_RANGE" }, q);
  }
});

test("S4-018-6 daily maintenance keeps permanent summaries and purges raw rows older than 90 days", { skip }, async () => {
  const old = await seedSearch({ actorKind: "dmc", agencyId: dmcA, hotelId: hotelA, regionId: "R1", checkIn: OLD_DAY, resultCount: 4 });
  const recent = await seedSearch({ actorKind: "dmc", agencyId: dmcA, hotelId: hotelA, regionId: "R1", checkIn: "2026-11-19", resultCount: 2 });
  const { runQueryAnalyticsMaintenance } = await import("../../server/query-analytics");

  const run = await runQueryAnalyticsMaintenance({ now: NOW, retentionDays: 90 });
  assert.ok(run.purged >= 1);

  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_log WHERE id=$1", [old])).rows[0].n, 0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_log WHERE id=$1", [recent])).rows[0].n, 1);

  assert.ok(await tableExists("query_daily_summary"));
  // The summary of the purged day survives and still reports its searches.
  const summary = await pool.query(
    `SELECT coalesce(sum(searches), 0)::int AS searches FROM query_daily_summary
      WHERE day = $1::date AND agency_id = $2 AND hotel_id = $3`, [OLD_DAY, dmcA, hotelA]);
  assert.equal(summary.rows[0].searches, 1);

  // Running it twice is idempotent: no duplicate summary rows, nothing left to purge for that day.
  const again = await runQueryAnalyticsMaintenance({ now: NOW, retentionDays: 90 });
  assert.equal(again.purged, 0);
  assert.equal((await pool.query(
    "SELECT count(*)::int AS n FROM query_daily_summary WHERE day=$1::date AND agency_id=$2 AND hotel_id=$3",
    [OLD_DAY, dmcA, hotelA])).rows[0].n, 1);

  // Defect 3: after the raw rows are purged the reports still read the permanent summary.
  const demandOld = await request("GET", `/api/admin/query-analytics/demand?from=${OLD_DAY}&to=${OLD_DAY}`, tokenOperator);
  assert.equal(demandOld.status, 200);
  assert.deepEqual(demandOld.body.items, [{ date: OLD_DAY, hotelId: hotelA, searches: 1, rooms: 1 }]);
  const lostOld = await request("GET", `/api/admin/query-analytics/lost-demand?from=${OLD_DAY}&to=${OLD_DAY}`, tokenOperator);
  assert.equal(lostOld.status, 200);
  assert.deepEqual(lostOld.body.items, [{ date: OLD_DAY, regionId: "R1", searches: 1, zeroResultSearches: 0 }]);
  const ltbOld = await request("GET", `/api/admin/query-analytics/look-to-book?from=${OLD_DAY}&to=${OLD_DAY}`, tokenOperator);
  assert.equal(ltbOld.status, 200);
  assert.deepEqual(ltbOld.body.items,
    [{ agencyId: dmcA, actorKind: "dmc", searches: 1, bookings: 0, lookToBook: null }]);
});

test("S4-018-7 a search is summarized before its raw row is purged, even when the stay is still in the future", { skip }, async () => {
  // Defect 2: the raw row is 100 days old but its stay is 30 days ahead. Purging by stay date would
  // delete it before any summary held it, and the future stay would vanish from the reports.
  const createdDay = "2026-08-13";
  const futureStay = "2026-12-21";
  const id = randomUUID();
  await pool.query(
    `INSERT INTO query_log(id, created_at, actor_kind, agency_id, region_id, hotel_id, check_in, check_out, rooms,
                           adults, children, result_count, zero_result, booked_booking_id)
     VALUES($1,$2::date + INTERVAL '12 hours','dmc',$3,'R1',$4,$5::date,$5::date + INTERVAL '2 days',1,2,0,3,false,NULL)`,
    [id, createdDay, dmcA, hotelA, futureStay]);
  const { runQueryAnalyticsMaintenance } = await import("../../server/query-analytics");

  const run = await runQueryAnalyticsMaintenance({ now: NOW, retentionDays: 90 });
  assert.ok(run.purged >= 1);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_log WHERE id=$1", [id])).rows[0].n, 0,
    "the old raw row is purged");

  // The future stay was folded into the summary of the search day, not lost.
  const summary = await pool.query(
    `SELECT coalesce(sum(searches), 0)::int AS searches, min(check_in::text) AS check_in
       FROM query_daily_summary WHERE day=$1::date AND agency_id=$2 AND hotel_id=$3`,
    [createdDay, dmcA, hotelA]);
  assert.equal(summary.rows[0].searches, 1);
  assert.equal(summary.rows[0].check_in, futureStay);

  // And the demand report reads it back for the future stay date.
  const demand = await request("GET", `/api/admin/query-analytics/demand?from=${futureStay}&to=${futureStay}`, tokenOperator);
  assert.equal(demand.status, 200);
  assert.deepEqual(demand.body.items.map((row: any) => ({ hotelId: row.hotelId, searches: row.searches })),
    [{ hotelId: hotelA, searches: 1 }]);
});

test("S4-018-8 a booking linked after a maintenance run still counts in look-to-book", { skip }, async () => {
  // The raw row is 11 days old, so it is inside the 90-day window and must not be summarized yet.
  // Summarizing it early would freeze bookings at zero and hide every booking linked later.
  const searchDay = "2026-11-10";
  const id = randomUUID();
  await pool.query(
    `INSERT INTO query_log(id, created_at, actor_kind, agency_id, region_id, hotel_id, check_in, check_out, rooms,
                           adults, children, result_count, zero_result, booked_booking_id)
     VALUES($1,$2::date + INTERVAL '9 hours','dmc',$3,'R1',$4,$5::date,$5::date + INTERVAL '2 days',1,2,0,3,false,NULL)`,
    [id, searchDay, dmcA, hotelA, DAY]);
  const { runQueryAnalyticsMaintenance } = await import("../../server/query-analytics");

  const first = await runQueryAnalyticsMaintenance({ now: NOW, retentionDays: 90 });
  assert.equal(first.purged, 0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_summary_days WHERE day=$1::date", [searchDay])).rows[0].n, 0,
    "a day inside the retention window is not summarized");

  // The booking is linked to the still-raw search after that run.
  await pool.query("UPDATE query_log SET booked_booking_id=$2 WHERE id=$1", [id, randomUUID()]);

  const admin = await request("GET", `/api/admin/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenOperator);
  assert.equal(admin.status, 200);
  // dmcA: the two seeded searches plus this one, two of them booked.
  const row = admin.body.items.find((item: any) => item.agencyId === dmcA);
  assert.equal(row.searches, 3);
  assert.equal(row.bookings, 2);
  assert.equal(row.lookToBook, 1.5);

  // At purge time the day is summarized with the booking, so the report keeps it permanently.
  const laterNow = new Date(Date.parse(NOW) + 100 * 86_400_000);
  assert.ok((await runQueryAnalyticsMaintenance({ now: laterNow, retentionDays: 90 })).purged >= 1);
  const kept = await request("GET", `/api/admin/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenOperator);
  assert.equal(kept.status, 200);
  assert.deepEqual(kept.body.items.find((item: any) => item.agencyId === dmcA),
    { agencyId: dmcA, actorKind: "dmc", searches: 3, bookings: 2, lookToBook: 1.5 });
});

test("S4-018-9 DMC look-to-book stays in its channel even when other agencies search its hotels", { skip }, async () => {
  await setAddon(dmcA, true);
  await pool.query("INSERT INTO hotels(id, owner_agency_id, name, location) VALUES($1,$2,'Owned hotel','Antalya')",
    [hotelA, dmcA]);
  // Another DMC searches the hotel dmcA owns. Its demand belongs to dmcA's product view, but its
  // look-to-book row (agency id, searches, bookings) must never reach dmcA.
  await seedSearch({ actorKind: "dmc", agencyId: dmcB, hotelId: hotelA, regionId: "R1", checkIn: DAY, resultCount: 2, booked: true });

  const demand = await request("GET", `/api/dmc/query-analytics/demand?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(demand.status, 200);
  assert.deepEqual(demand.body.items.map((row: any) => ({ hotelId: row.hotelId, searches: row.searches })),
    [{ hotelId: hotelA, searches: 3 }]);

  const ltb = await request("GET", `/api/dmc/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenA);
  assert.equal(ltb.status, 200);
  assert.deepEqual(ltb.body.items, [{ agencyId: dmcA, actorKind: "dmc", searches: 2, bookings: 1, lookToBook: 2 }]);
});

test("S4-018-10 only a fully expired UTC day is summarized, so late bookings on a retained day survive", { skip }, async () => {
  // Graphify P2 on PR #346: the day scan selected every day holding at least one row past the
  // cutoff, then folded the WHOLE day into the summary. Rows of that same day which were still
  // inside the retention window stayed raw but became invisible to the reports (FACTS skips a
  // summarized day), so a booking linked to one of them later never reached look-to-book.
  // The cutoff is NOW - 90 days = 2026-08-23T00:05Z, which splits this day: 00:00 has expired,
  // 23:00 is still inside the retention window.
  const splitDay = "2026-08-23";
  const seedAt = async (createdAt: string) => {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO query_log(id, created_at, actor_kind, agency_id, region_id, hotel_id, check_in, check_out, rooms,
                             adults, children, result_count, zero_result, booked_booking_id)
       VALUES($1,$2::timestamptz,'dmc',$3,'R1',$4,$5::date,$5::date + INTERVAL '2 days',1,2,0,3,false,NULL)`,
      [id, createdAt, dmcA, hotelA, DAY]);
    return id;
  };
  const expired = await seedAt(`${splitDay}T00:00:00Z`);
  const retained = await seedAt(`${splitDay}T23:00:00Z`);
  const { runQueryAnalyticsMaintenance } = await import("../../server/query-analytics");

  await runQueryAnalyticsMaintenance({ now: NOW, retentionDays: 90 });
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_summary_days WHERE day=$1::date", [splitDay])).rows[0].n, 0,
    "a day that still holds retained rows must not be marked summarized");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_log WHERE id=$1", [retained])).rows[0].n, 1,
    "the retained row of that day keeps its raw rows");

  // A booking is linked to the retained row while it is still raw.
  await pool.query("UPDATE query_log SET booked_booking_id=$2 WHERE id=$1", [retained, randomUUID()]);

  const before = await request("GET", `/api/admin/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenOperator);
  assert.equal(before.status, 200);
  const live = before.body.items.find((item: any) => item.agencyId === dmcA);
  assert.deepEqual({ searches: live.searches, bookings: live.bookings }, { searches: 4, bookings: 2 });

  // Once the whole day has expired the summary must carry the expired row and the booked row.
  const laterNow = new Date(Date.parse(NOW) + 100 * 86_400_000);
  const run = await runQueryAnalyticsMaintenance({ now: laterNow, retentionDays: 90 });
  assert.ok(run.purged >= 1);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_log WHERE id=$1", [expired])).rows[0].n, 0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM query_log WHERE id=$1", [retained])).rows[0].n, 0);

  const after = await request("GET", `/api/admin/query-analytics/look-to-book?from=${DAY}&to=${DAY}`, tokenOperator);
  assert.equal(after.status, 200);
  const kept = after.body.items.find((item: any) => item.agencyId === dmcA);
  assert.deepEqual({ searches: kept.searches, bookings: kept.bookings }, { searches: 4, bookings: 2 },
    "the summary keeps both searches and the booking linked after the first run");
});
