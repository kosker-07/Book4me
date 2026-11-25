// DASH-1 (S1.11, S1-111, S1-114): GET /api/dashboard/summary — role-scoped dashboard blocks.
// Contract pinned here before the route exists (red first):
//  * every number comes from rows that already exist; a block the role may not see is ABSENT, not zero.
//  * scope is the sales report scope: platform sees all, a DMC sees its own hotels (seller) and its own
//    sub-agencies (buyer), a sub-agency sees its own bookings only. Foreign tenants are never counted.
//  * money is reported per currency and never summed across currencies.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "dashboard-summary-secret-at-least-32-chars";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;
async function request(method: string, p: string, token?: string) {
  const r = await fetch(base + p, { method, headers: { authorization: "Bearer " + token, "content-type": "application/json" } });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : await r.text() as any };
}
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, hotel_contracts, booking_price_snapshots,
    bookings, booking_status_history, supplier_bookings, approval_queue, query_log, ledger_entries, ledger_lines,
    audit_logs, idempotency_keys, fx_rates, fx_rate_history, login_attempts, vouchers, market_groups, proforma_counters CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const TODAY = day(0);

/**
 * One seller DMC with one hotel and two own bookings (one from its sub-agency), a second DMC whose
 * sub-agency holds an awaiting-credit booking, one pending credit approval per DMC plus one owner-only
 * approval, a supplier-unknown flag, two lost searches and one AI cost line for today.
 * Credit limits: sub A 300, DMC A 1000, DMC B 250 (its 300 exposure is over the limit).
 */
async function seed() {
  const db = await pool.connect();
  try {
  await db.query("BEGIN");
  const id = () => randomUUID();
  const dmcA = id(), dmcB = id(), subA = id(), subB = id(), hotelA = id(), hotelB = id();
  const contractA = id(), contractB = id(), planA = id(), planB = id(), roomA = id(), roomB = id();
  for (const [agencyId, name, type, parent, limit] of [
    [dmcA, "Alpha DMC", "master", null, 1000], [dmcB, "Bravo DMC", "master", null, 250],
    [subA, "Alpha Sub", "sub", dmcA, 300], [subB, "Bravo Sub", "sub", dmcB, 200],
  ] as const)
    await db.query("INSERT INTO agencies(id,name,type,parent_agency_id,credit_limit_eur) VALUES ($1,$2,$3,$4,$5)", [agencyId, name, type, parent, limit]);

  const tokens: Record<string, string> = {};
  for (const [key, role, agencyId] of [
    ["admin", "system_admin", null], ["office", "back_office", null], ["dmcA", "master_agency", dmcA],
    ["dmcB", "master_agency", dmcB], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB],
  ] as const) {
    const uid = id();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [uid, `dash-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    tokens[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }

  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Alpha Hotel','Antalya','active'),($3,$4,'Bravo Hotel','Bodrum','active')", [hotelA, dmcA, hotelB, dmcB]);
  await db.query("INSERT INTO hotel_contracts(id,hotel_id,code,name,currency) VALUES ($1,$2,'ALPHA','Alpha contract','EUR'),($3,$4,'BRAVO','Bravo contract','EUR')", [contractA, hotelA, contractB, hotelB]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double'),($3,$4,'Double')", [roomA, hotelA, roomB, hotelB]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,payment_terms) VALUES
    ($1,$2,'BB','EUR','{"dueDaysBeforeCheckIn":0}'::jsonb),($3,$4,'BB','EUR','{"dueDaysBeforeCheckIn":0}'::jsonb)`, [planA, roomA, planB, roomB]);

  const book = async (o: { no: string; agency: string; hotel: string; plan: string; checkIn: string; checkOut: string; total: number; currency: string; status: string; first: string; last: string }) =>
    (await db.query(`INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
                       VALUES ($1,$2,$3,$4,$5,$6,1,$7,$8,$9,$10,$11) RETURNING id`,
      [o.no, o.agency, o.hotel, o.plan, o.checkIn, o.checkOut, o.total, o.currency, o.status, o.first, o.last])).rows[0].id as string;
  const snapshot = async (bookingId: string, contractId: string, planId: string, total: number, currency: string, perUnit: number) =>
    db.query(`INSERT INTO booking_price_snapshots(booking_id,contract_id,contract_code,contract_name,seller_legal_name,rate_plan_id,
                  nationalities,eligibility,contract_currency,contract_minor_units,total,eur_per_unit,fx_source,
                  payment_currency,payment_minor_units,payment_eur_per_unit,payment_amount)
                VALUES ($1,$2,'CODE','Contract','Seller',$3,ARRAY['TR']::char(2)[],'{}'::jsonb,$4,2,$5,$6,'ecb',$4,2,$6,$5)`,
      [bookingId, contractId, planId, currency, total, perUnit]);

  const bA1 = await book({ no: "DASH-A1", agency: subA, hotel: hotelA, plan: planA, checkIn: day(1), checkOut: day(3), total: 100, currency: "EUR", status: "approved", first: "Test", last: "Guest" });
  const bA2 = await book({ no: "DASH-A2", agency: subA, hotel: hotelA, plan: planA, checkIn: TODAY, checkOut: day(2), total: 200, currency: "USD", status: "pending", first: "", last: "" });
  const bA3 = await book({ no: "DASH-A3", agency: dmcA, hotel: hotelA, plan: planA, checkIn: day(5), checkOut: day(6), total: 50, currency: "EUR", status: "approved", first: "Own", last: "Buyer" });
  const bB1 = await book({ no: "DASH-B1", agency: subB, hotel: hotelB, plan: planB, checkIn: day(3), checkOut: day(4), total: 300, currency: "EUR", status: "awaiting_credit_approval", first: "Other", last: "Tenant" });
  await snapshot(bA1, contractA, planA, 100, "EUR", 1);
  await snapshot(bA2, contractA, planA, 200, "USD", 0.5);
  await snapshot(bA3, contractA, planA, 50, "EUR", 1);
  await snapshot(bB1, contractB, planB, 300, "EUR", 1);

  await db.query("INSERT INTO supplier_bookings(booking_id,supplier_code,client_reference,state) VALUES ($1,'mock','B4B-DASH-1','SUPPLIER_UNKNOWN')", [bA1]);
  for (const [tenant, ownerOnly] of [[dmcA, false], [dmcB, false], [dmcA, true]] as const)
    await db.query(`INSERT INTO approval_queue(agent_id,tenant_id,action,payload,summary,risk,owner_only)
                      VALUES ('4desk',$1,'refund','{}'::jsonb,'Refund request','medium',$2)`, [tenant, ownerOnly]);
  for (let i = 0; i < 2; i++)
    await db.query("INSERT INTO query_log(id,actor_kind,result_count,zero_result) VALUES ($1,'sub_agency',0,true)", [id()]);
  const entryId = id();
  await db.query("INSERT INTO ledger_entries(id,kind,currency,description) VALUES ($1,'ai_cost','EUR','AI cost today')", [entryId]);
  await db.query("INSERT INTO ledger_lines(entry_id,party_kind,debit,credit) VALUES ($1,'expense',1.23,0),($1,'ai_provider_payable',0,1.23)", [entryId]);
  await db.query("COMMIT");
  return { tokens, dmcA, dmcB, subA };
  } catch (err) { await db.query("ROLLBACK"); throw err; } finally { db.release(); }
}

const summary = (token: string, from = TODAY, to = day(7)) => request("GET", `/api/dashboard/summary?from=${from}&to=${to}`, token);
const codes = (block: any) => block.items.map((x: any) => x.code).sort();
const count = (block: any, code: string) => block.items.find((x: any) => x.code === code)?.count;

test("DASH1 operator: every block, numbers equal the seeded data, owner-only block present", { skip }, async () => {
  const w = await seed();
  const r = await summary(w.tokens.admin!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.role, "system_admin");
  assert.deepEqual(codes(r.body.work), ["credit_approval", "missing_guest", "payment_due_soon", "pending_approval", "supplier_unknown"]);
  assert.equal(count(r.body.work, "pending_approval"), 1);
  assert.equal(count(r.body.work, "payment_due_soon"), 2);
  assert.equal(count(r.body.work, "missing_guest"), 1);
  assert.equal(count(r.body.work, "supplier_unknown"), 1);
  assert.equal(count(r.body.work, "credit_approval"), 1);
  assert.ok(r.body.work.items.every((x: any) => typeof x.filter === "string" && x.filter.startsWith("/api/")), "every count drills down to a list filter");
  assert.deepEqual(r.body.arrivals, { today: 1, tomorrow: 1, next7Days: 2 });
  assert.equal(r.body.sales.current.bookings, 4);
  assert.deepEqual(r.body.sales.current.currencies.map((c: any) => c.currency).sort(), ["EUR", "USD"]);
  assert.equal(r.body.sales.previous.bookings, 0);
  assert.deepEqual(r.body.sales.topHotels.map((h: any) => h.name), ["Alpha Hotel", "Bravo Hotel"]);
  assert.deepEqual(r.body.sales.topChildAgencies.map((a: any) => a.name).sort(), ["Alpha Sub", "Bravo Sub"]);
  assert.equal(r.body.credit.agencies.length, 2, "operator sees DMCs, not sub-agencies");
  assert.equal(r.body.credit.agencies.find((a: any) => a.name === "Bravo DMC").overLimit, true);
  assert.equal(r.body.credit.agencies.find((a: any) => a.name === "Alpha DMC").overLimit, false);
  assert.equal(count(r.body.approvals, "assistant_proposals"), 3);
  assert.deepEqual(r.body.operator, { aiCostTodayEur: "1.23", lostDemandCount: 2 });
});

test("DASH2 DMC: own hotels plus own sub-agencies only, no other tenant, no operator block", { skip }, async () => {
  const w = await seed();
  const r = await summary(w.tokens.dmcA!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.operator, undefined, "AI cost and lost demand never reach a DMC");
  assert.equal(r.body.sales.current.bookings, 3);
  assert.equal(r.body.sales.current.currencies.find((c: any) => c.currency === "EUR").total, "150.00");
  assert.deepEqual(r.body.sales.topHotels.map((h: any) => h.name), ["Alpha Hotel"]);
  assert.deepEqual(r.body.sales.topChildAgencies.map((a: any) => a.name), ["Alpha Sub"]);
  assert.equal(count(r.body.work, "pending_approval"), 1);
  assert.equal(count(r.body.work, "credit_approval"), 0, "the other DMC's approval is out of scope");
  assert.equal(r.body.credit.limitEur, "1000.00");
  assert.equal(r.body.credit.usedEur, "50.00");
  assert.equal(r.body.credit.availableEur, "950.00");
  assert.equal(r.body.credit.overLimit, false);
  assert.equal(count(r.body.approvals, "assistant_proposals"), 1, "owner_only approvals are skipped");

  const other = await summary(w.tokens.dmcB!);
  assert.equal(other.body.sales.current.bookings, 1, "Bravo DMC sees only its sub's purchase");
  assert.equal(other.body.sales.current.items, undefined);
  assert.ok(!JSON.stringify(other.body).includes("Alpha Sub"), "no trace of the other DMC's sub-agency");
});

test("DASH3 sub-agency: own bookings, own credit, no top child agencies, no operator block", { skip }, async () => {
  const w = await seed();
  const r = await summary(w.tokens.subA!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.role, "sub_agency");
  assert.equal(r.body.operator, undefined);
  assert.equal(r.body.sales.current.bookings, 2);
  assert.equal(r.body.sales.topChildAgencies, undefined);
  assert.deepEqual(r.body.sales.topHotels.map((h: any) => h.name), ["Alpha Hotel"]);
  assert.equal(count(r.body.work, "pending_approval"), 1);
  assert.equal(count(r.body.work, "payment_due_soon"), 2);
  assert.equal(count(r.body.work, "missing_guest"), 1);
  assert.equal(count(r.body.work, "supplier_unknown"), 1);
  assert.deepEqual(r.body.arrivals, { today: 1, tomorrow: 1, next7Days: 0 });
  assert.equal(r.body.credit.limitEur, "300.00");
  assert.equal(r.body.credit.usedEur, "200.00");
  assert.equal(r.body.credit.availableEur, "100.00");
  assert.ok(!JSON.stringify(r.body).includes("Bravo"), "another tenant never appears");
});

test("DASH4 currencies are never summed across currencies; the comparison uses the equal-length window", { skip }, async () => {
  const w = await seed();
  const r = await summary(w.tokens.admin!);
  const currencies = r.body.sales.current.currencies;
  assert.deepEqual(currencies.map((c: any) => [c.currency, c.bookings, c.total]).sort(),
    [["EUR", 3, "450.00"], ["USD", 1, "200.00"]]);
  assert.equal(r.body.sales.current.totalEur, "550.00", "EUR-normalised total comes from the frozen snapshot rate");
  assert.deepEqual(r.body.period, { from: TODAY, to: day(7), previousFrom: day(-8), previousTo: day(-1) });
  assert.equal(r.body.sales.delta.bookings, 4);
});

test("DASH5 back office is platform-wide but never sees the owner-only operator block", { skip }, async () => {
  const w = await seed();
  const r = await summary(w.tokens.office!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.operator, undefined);
  assert.equal(r.body.sales.current.bookings, 4);
  assert.equal(r.body.credit.agencies.length, 2);
});

/** The Alpha Hotel rate plan of the seed, for bookings inserted by a test. */
async function alphaPlan() {
  return (await pool.query(`SELECT rp.id FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id
                              JOIN hotels h ON h.id = r.hotel_id WHERE h.name = 'Alpha Hotel' LIMIT 1`)).rows[0].id as string;
}
const extraBooking = (o: { no: string; agency: string; plan: string; total: string; currency: string; status: string }) =>
  pool.query(`INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
               VALUES ($1,$2,(SELECT id FROM hotels WHERE name = 'Alpha Hotel'),$3,$4,$5,1,$6,$7,$8,'','')`,
    [o.no, o.agency, o.plan, TODAY, day(2), o.total, o.currency, o.status]);

test("DASH7 cancelled and rejected bookings never count, and every drill-down link reproduces its count", { skip }, async () => {
  const w = await seed();
  const plan = await alphaPlan();
  for (const [no, status, total, currency] of [["DASH-X1", "cancelled", "999.00", "EUR"], ["DASH-X2", "rejected", "777.00", "USD"]] as const)
    await extraBooking({ no, agency: w.subA, plan, total, currency, status });

  const r = await summary(w.tokens.admin!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.sales.current.bookings, 4, "a cancelled or rejected booking is not a sale");
  assert.deepEqual(r.body.sales.current.currencies.map((c: any) => [c.currency, c.bookings, c.total]),
    [["EUR", 3, "450.00"], ["USD", 1, "200.00"]]);
  assert.deepEqual(r.body.sales.topHotels.map((h: any) => [h.name, h.bookings]), [["Alpha Hotel", 3], ["Bravo Hotel", 1]]);
  assert.deepEqual(r.body.sales.topChildAgencies.map((a: any) => [a.name, a.bookings]).sort(), [["Alpha Sub", 2], ["Bravo Sub", 1]]);

  for (const item of r.body.work.items) {
    assert.equal(typeof item.filter, "string", item.code);
    const rep = await request("GET", item.filter, w.tokens.admin!);
    assert.equal(rep.status, 200, `${item.code}: ${JSON.stringify(rep.body)}`);
    assert.equal(rep.body.totals.countedBookings, item.count, `${item.code} drill-down opens the counted list`);
  }
  const item = (code: string) => r.body.work.items.find((x: any) => x.code === code);
  assert.ok(!item("pending_approval").filter.includes("from="), "the pending count has no date bound");
  assert.ok(!item("credit_approval").filter.includes("from="), "the credit count has no date bound");
  assert.ok(item("payment_due_soon").filter.includes("status=pending,approved,awaiting_credit_approval"),
    "payment due soon uses the statuses its count uses");

  const sub = await summary(w.tokens.subA!);
  assert.ok(sub.body.work.items.every((x: any) => x.filter === null), "a sub-agency cannot open the sales report, so no dead link");
  assert.equal(sub.body.sales.current.bookings, 2, "the sub-agency's own cancelled booking is not a sale");
});

test("DASH8 per-currency totals use the currency's own minor units (JPY 0, KWD 3)", { skip }, async () => {
  const w = await seed();
  const plan = await alphaPlan();
  await extraBooking({ no: "DASH-J1", agency: w.subA, plan, total: "1000", currency: "JPY", status: "approved" });
  await extraBooking({ no: "DASH-J2", agency: w.subA, plan, total: "1", currency: "JPY", status: "approved" });
  await extraBooking({ no: "DASH-K1", agency: w.subA, plan, total: "0.500", currency: "KWD", status: "approved" });
  await extraBooking({ no: "DASH-K2", agency: w.subA, plan, total: "1.250", currency: "KWD", status: "approved" });

  const r = await summary(w.tokens.admin!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const by = (code: string) => r.body.sales.current.currencies.find((c: any) => c.currency === code);
  assert.deepEqual(by("JPY"), { currency: "JPY", bookings: 2, total: "1001" });
  assert.deepEqual(by("KWD"), { currency: "KWD", bookings: 2, total: "1.750" });
});

test("DASH9 credit exposure uses the frozen payment amount and rate, like the booking flow", { skip }, async () => {
  const w = await seed();
  const plan = await alphaPlan();
  // Contract: 100 USD at 0.9 EUR/unit = 90 EUR. Payment: 70 EUR at 1.0 EUR/unit = 70 EUR.
  // The booking flow charges the payment view, so credit must use 70, not the contract's 90.
  const bid = (await pool.query(`INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
               VALUES ('DASH-P1',$1,(SELECT id FROM hotels WHERE name = 'Alpha Hotel'),$2,$3,$4,1,100,'USD','approved','','') RETURNING id`,
    [w.subA, plan, TODAY, day(2)])).rows[0].id as string;
  await pool.query(`INSERT INTO booking_price_snapshots(booking_id,contract_id,contract_code,contract_name,seller_legal_name,rate_plan_id,
              nationalities,eligibility,contract_currency,contract_minor_units,total,eur_per_unit,fx_source,
              payment_currency,payment_minor_units,payment_eur_per_unit,payment_amount)
            VALUES ($1,(SELECT id FROM hotel_contracts WHERE code = 'ALPHA'),'CODE','Contract','Seller',$2,
              ARRAY['TR']::char(2)[],'{}'::jsonb,'USD',2,100,0.9,'ecb','EUR',2,1,70)`, [bid, plan]);

  const r = await summary(w.tokens.subA!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // Seed exposure = DASH-A1 100 EUR + DASH-A2 200 USD * 0.5 = 200 EUR; this booking adds 70 EUR.
  assert.equal(r.body.credit.usedEur, "270.00", "credit uses the payment amount and payment EUR rate");
  assert.equal(r.body.credit.availableEur, "30.00");
});

test("DASH10 the missing-guest and supplier drill-downs hide cancelled and rejected rows", { skip }, async () => {
  const w = await seed();
  const plan = await alphaPlan();
  // extraBooking leaves both guest names empty, so these two would show up in the missing-guest list.
  await extraBooking({ no: "DASH-CXL", agency: w.subA, plan, total: "999.00", currency: "EUR", status: "cancelled" });
  await extraBooking({ no: "DASH-REJ", agency: w.subA, plan, total: "888.00", currency: "EUR", status: "rejected" });

  const r = await summary(w.tokens.admin!);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const item = (code: string) => r.body.work.items.find((x: any) => x.code === code);
  const counted = "status=draft,pending,approved,awaiting_credit_approval";
  assert.ok(item("missing_guest").filter.includes(counted), "missing guest link carries the statuses its count uses");
  assert.ok(item("supplier_unknown").filter.includes(counted), "supplier unknown link carries the statuses its count uses");

  for (const code of ["missing_guest", "supplier_unknown"]) {
    const list = await request("GET", item(code).filter, w.tokens.admin!);
    assert.equal(list.status, 200, `${code}: ${JSON.stringify(list.body)}`);
    assert.equal(list.body.items.length, item(code).count, `${code} link shows exactly the counted rows`);
    const nos = list.body.items.map((x: any) => x.booking_no);
    assert.ok(!nos.includes("DASH-CXL") && !nos.includes("DASH-REJ"), `${code} list hides cancelled and rejected`);
  }
});

test("DASH6 period guards: bad or missing dates are 400, no session is 401", { skip }, async () => {
  const w = await seed();
  for (const q of ["", `?from=${TODAY}`, `?to=${day(7)}`, `?from=2027-02-30&to=${day(7)}`, `?from=${day(7)}&to=${TODAY}`]) {
    const r = await request("GET", `/api/dashboard/summary${q}`, w.tokens.admin!);
    assert.equal(r.status, 400, q);
    assert.equal(r.body.error, "INVALID_PERIOD", q);
  }
  assert.equal((await request("GET", `/api/dashboard/summary?from=${TODAY}&to=${day(7)}`)).status, 401);
  assert.equal((await request("GET", `/api/dashboard/summary?from=${TODAY}&to=${day(7)}`, "not-a-session")).status, 401);
});
