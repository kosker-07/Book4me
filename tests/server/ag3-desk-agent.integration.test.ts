// AG3 4DESK daily list (#533). Step 1 is tests first: the read-only attention list and the
// 09:00 TRT schedule already exist; this spec covers the missing daily sweep that writes one
// panel alert per scope per day, keeps tenant isolation and never changes a booking.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;

let pool: any;
const tag = randomUUID().slice(0, 8);
let dmcA: string, dmcB: string;
let pkgA: string, hotelA: string, hotelB: string, roomA: string, roomB: string, rateA: string, rateB: string;
let deskPrev: { enabled: boolean; model: string; daily_token_budget: number } | null = null;

const DAY = "2026-11-23";
const NOW = new Date("2026-11-23T06:30:00Z"); // 09:30 TRT
const platformKey = `desk:platform:${DAY}`;
const dmcAKey = () => `desk:${dmcA}:${DAY}`;
const dmcBKey = () => `desk:${dmcB}:${DAY}`;

const bookings = {
  staleA: randomUUID(),
  supplierA: randomUUID(),
  missingA: randomUUID(),
  staleB: randomUUID(),
};

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const inDays = (d: number) => dateOnly(new Date(Date.now() + d * 86_400_000));

const clearAlerts = () => pool.query(
  "DELETE FROM owner_notifications WHERE event_key = ANY($1)",
  [[platformKey, dmcAKey(), dmcBKey()]]);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  dmcA = randomUUID();
  dmcB = randomUUID();
  pkgA = randomUUID();
  hotelA = randomUUID();
  hotelB = randomUUID();
  roomA = randomUUID();
  roomB = randomUUID();
  rateA = randomUUID();
  rateB = randomUUID();

  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [pkgA, `AG3 package ${tag}`]);
  await pool.query(
    `INSERT INTO agencies(id,name,type,parent_agency_id,package_id) VALUES
       ($1,$3,'master',NULL,$4),($2,$5,'master',NULL,NULL)`,
    [dmcA, dmcB, `AG3 DMC A ${tag}`, pkgA, `AG3 DMC B ${tag}`]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkgA]);
  await pool.query(
    "INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$3,$4,'Test','active'),($2,$5,$6,'Test','active')",
    [hotelA, hotelB, dmcA, `AG3 Hotel A ${tag}`, dmcB, `AG3 Hotel B ${tag}`]);
  await pool.query(
    "INSERT INTO rooms(id,hotel_id,name) VALUES($1,$3,$5),($2,$4,$6)",
    [roomA, roomB, hotelA, hotelB, `AG3 Room A ${tag}`, `AG3 Room B ${tag}`]);
  await pool.query(
    `INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$3,'RO','EUR'),($2,$4,'RO','EUR')`,
    [rateA, rateB, roomA, roomB]);

  deskPrev = (await pool.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id='4desk'")).rows[0] ?? null;
  await pool.query(
    `INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
     VALUES('4desk','4DESK','desk','test-model',true,200000)
     ON CONFLICT (id) DO UPDATE SET enabled=true`);

  const add = (o: {
    id: string; agency: string; hotel: string; rate: string; status: string; createdAt: Date;
    firstName?: string; lastName?: string; checkInDays?: number;
  }) => pool.query(
    `INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,
       room_count,total,currency,status,guest_first_name,guest_last_name,created_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,1,100,'EUR',$8,$9,$10,$11)`,
    [o.id, `AG3-${tag}-${o.id.slice(0, 4)}`, o.agency, o.hotel, o.rate,
      inDays(o.checkInDays ?? 21), inDays((o.checkInDays ?? 21) + 2),
      o.status, o.firstName ?? "Ada", o.lastName ?? "Lovelace", o.createdAt]);

  await add({ id: bookings.staleA, agency: dmcA, hotel: hotelA, rate: rateA, status: "pending", createdAt: hoursAgo(30) });
  await add({ id: bookings.supplierA, agency: dmcA, hotel: hotelA, rate: rateA, status: "approved", createdAt: hoursAgo(2) });
  await add({ id: bookings.missingA, agency: dmcA, hotel: hotelA, rate: rateA, status: "approved", createdAt: hoursAgo(1),
    firstName: "", lastName: "", checkInDays: 5 });
  await add({ id: bookings.staleB, agency: dmcB, hotel: hotelB, rate: rateB, status: "pending", createdAt: hoursAgo(30) });

  await pool.query(
    "INSERT INTO ai_booking_flags(booking_id,agent_id,reason) VALUES($1,'4desk','SUPPLIER_UNKNOWN: hotelbeds did not confirm')",
    [bookings.supplierA]);

  await clearAlerts();
});

after(async () => {
  if (skip) return;
  await clearAlerts();
  if (deskPrev) {
    await pool.query("UPDATE ai_agents SET enabled=$1, model=$2, daily_token_budget=$3 WHERE id='4desk'",
      [deskPrev.enabled, deskPrev.model, deskPrev.daily_token_budget]);
  } else {
    await pool.query("DELETE FROM ai_agents WHERE id='4desk'");
  }
  await pool.query("DELETE FROM ai_booking_flags WHERE booking_id = ANY($1)", [Object.values(bookings)]);
  await pool.query("DELETE FROM bookings WHERE booking_no LIKE $1", [`AG3-${tag}-%`]);
  await pool.query("DELETE FROM rate_plans WHERE id = ANY($1)", [[rateA, rateB]]);
  await pool.query("DELETE FROM rooms WHERE name LIKE $1", [`AG3 Room % ${tag}`]);
  await pool.query("DELETE FROM hotels WHERE name LIKE $1", [`AG3 Hotel % ${tag}`]);
  await pool.query("DELETE FROM agencies WHERE id = ANY($1)", [[dmcA, dmcB]]);
  await pool.query("DELETE FROM package_modules WHERE package_id=$1", [pkgA]);
  await pool.query("DELETE FROM packages WHERE id=$1", [pkgA]);
  await pool.end();
});

async function runSweep(options: { tenantId?: string | null } = {}) {
  const mod = await import("../../server/ai/agents/4desk");
  assert.equal(typeof (mod as any).runDeskDailyList, "function", "runDeskDailyList must be exported");
  return (mod as any).runDeskDailyList(pool, { now: NOW, ...options });
}

test("AG3-1: the daily sweep writes one platform panel alert with the problem classes", { skip }, async () => {
  const first = await runSweep();
  assert.equal(first.day, DAY, "the day is the Europe/Istanbul date");
  assert.equal(first.scope, "platform");
  assert.equal(first.eventKey, platformKey);
  assert.equal(first.created, true, "the first run of the day creates the alert");
  assert.ok(first.total >= 3, "the operator list sees every DMC's problem bookings");
  assert.ok((first.byReason.stale_pending ?? 0) >= 1, "stale_pending must be counted");
  assert.ok((first.byReason.supplier_unknown ?? 0) >= 1, "supplier_unknown must be counted");
  assert.ok((first.byReason.missing_guest ?? 0) >= 1, "missing_guest must be counted");
  assert.ok(first.bookingIds.includes(bookings.staleA));
  assert.ok(first.bookingIds.includes(bookings.staleB), "the operator sees every DMC");

  const rows = (await pool.query(
    "SELECT kind, function_name, summary FROM owner_notifications WHERE event_key=$1", [platformKey])).rows;
  assert.equal(rows.length, 1, "exactly one panel alert row per day");
  assert.equal(rows[0].kind, "alert");
  assert.equal(rows[0].function_name, "reservations");
  assert.match(rows[0].summary, /4DESK/, "the panel alert names the agent");

  const second = await runSweep();
  assert.equal(second.created, false, "a second sweep in the same day must not alert twice");
  const count = (await pool.query(
    "SELECT count(*)::int AS n FROM owner_notifications WHERE event_key=$1", [platformKey])).rows[0].n;
  assert.equal(count, 1, "the event key keeps the alert idempotent");
});

test("AG3-2: a tenant-scoped list keeps another DMC's book out", { skip }, async () => {
  const a = await runSweep({ tenantId: dmcA });
  assert.equal(a.scope, dmcA);
  assert.equal(a.eventKey, dmcAKey());
  assert.ok(a.bookingIds.includes(bookings.staleA));
  assert.ok(!a.bookingIds.includes(bookings.staleB), "DMC B's booking must not reach DMC A");

  const b = await runSweep({ tenantId: dmcB });
  assert.equal(b.eventKey, dmcBKey());
  assert.ok(b.bookingIds.includes(bookings.staleB));
  assert.ok(!b.bookingIds.includes(bookings.staleA), "DMC A's booking must not reach DMC B");
  assert.ok((b.byReason.stale_pending ?? 0) >= 1);
});

test("AG3-3: the daily sweep is read-only and queues no proposals", { skip }, async () => {
  const ids = Object.values(bookings);
  const statusBefore = (await pool.query(
    "SELECT id, status FROM bookings WHERE id = ANY($1) ORDER BY id", [ids])).rows;
  const flagsBefore = (await pool.query(
    "SELECT count(*)::int AS n FROM ai_booking_flags WHERE booking_id = ANY($1)", [ids])).rows[0].n;

  await runSweep();
  await runSweep({ tenantId: dmcA });

  const statusAfter = (await pool.query(
    "SELECT id, status FROM bookings WHERE id = ANY($1) ORDER BY id", [ids])).rows;
  assert.deepEqual(statusAfter, statusBefore, "the sweep must never change a booking");

  const flagsAfter = (await pool.query(
    "SELECT count(*)::int AS n FROM ai_booking_flags WHERE booking_id = ANY($1)", [ids])).rows[0].n;
  assert.equal(flagsAfter, flagsBefore, "the sweep must not add booking flags");

  const approvals = (await pool.query(
    "SELECT count(*)::int AS n FROM approval_queue WHERE payload->>'booking_id' = ANY($1)", [ids])).rows[0].n;
  assert.equal(approvals, 0, "the daily list raises nothing through the approval queue");
});
