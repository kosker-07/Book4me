// C1 (S1.10, S1-100, S1-101, S1-101b): per-DMC commercial terms — BED4BOOK service fee and BED4BOOK
// markup are per-DMC values with a 0 % default, changes are operator-only, and one DMC's rate never
// leaks into another DMC's terms, quote or booking price snapshot.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import { grantAllDepartments } from "./fixtures/operator-departments";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "commercial-terms-test-secret-at-least-32";

let pool: any, server: Server, base: string;
let hashPassword: (p: string) => string, issueSession: (p: any, s: string) => string;
const PW = "commercial-terms-password-1";

const request = async (method: string, path: string, token: string, body?: unknown) => {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, body: type.includes("json") ? (await res.json()) as any : null };
};

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers,
    market_groups, fx_rate_history, proforma_counters CASCADE`);
  // S1.26: TRUNCATE removed the BED4BOOK owner record migration 153 seeds; restore it.
  await pool.query(`INSERT INTO agencies(name,type,parent_agency_id,active,is_platform_owner)
    SELECT 'BED4BOOK','master',NULL,true,true
    WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)`);
  await pool.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number)
    VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name,address=EXCLUDED.address,
      tax_office=EXCLUDED.tax_office,tax_number=EXCLUDED.tax_number`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

interface World {
  dmc: { a: string; b: string };
  hotel: { a: string; b: string }; plan: { a: string; b: string }; sub: { a: string; b: string };
  t: { admin: string; office: string; masterA: string; masterB: string };
}

/** Two independent DMCs, each opened through the operator API (S1.5 item 1 path) and each owning one active
 *  hotel whose contract net price is identical (100.00 EUR/night, two nights), each published to its own
 *  sub-agency at 0 % markup. Identical nets are deliberate: any difference in the buyer price can only come
 *  from that DMC's own BED4BOOK layer, never from the product. */
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = {
    dmc: { a: "", b: "" }, hotel: { a: id(), b: id() }, plan: { a: id(), b: id() }, sub: { a: "", b: "" },
    t: {} as World["t"]
  };
  // Platform users first: the operator token opens the DMCs.
  const platform: [keyof World["t"], string][] = [["admin", "system_admin"], ["office", "back_office"]];
  for (const [key, role] of platform) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,NULL)",
      [userId, `terms-${key}@test.local`, hashPassword(PW), role]);
    w.t[key] = issueSession({ sub: userId, role: role as any, agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);
  await grantAllDepartments(pool);
  }
  for (const k of ["a", "b"] as const) {
    const created = await request("POST", "/api/admin/agencies", w.t.admin, { name: `Commercial DMC ${k.toUpperCase()}`, type: "master" });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    w.dmc[k] = created.body.id;
  }
  for (const [key, role, agencyId] of [["masterA", "master_agency", w.dmc.a], ["masterB", "master_agency", w.dmc.b]] as const) {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [userId, `terms-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  for (const k of ["a", "b"] as const) {
    // S1-257: the DMC opens its own buyer; the operator cannot parent a sub-agency under a DMC.
    const sub = await request("POST", "/api/admin/agencies", w.t[k === "a" ? "masterA" : "masterB"], { name: `Commercial Sub ${k.toUpperCase()}`, type: "sub" });
    assert.equal(sub.status, 201, JSON.stringify(sub.body));
    w.sub[k] = sub.body.id;
    const room = id();
    await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,$3,'Antalya','active')",
      [w.hotel[k], w.dmc[k], `Commercial Hotel ${k.toUpperCase()}`]);
    await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [room, w.hotel[k]]);
    await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
      [w.plan[k], room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
    await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)",
      [w.plan[k], checkIn, mid]);
    const published = await request("POST", "/api/admin/publications", w.t.admin,
      { ratePlanId: w.plan[k], agencyId: w.sub[k], markupType: "percent", markupValue: 0 });
    assert.equal(published.status, 201, JSON.stringify(published.body));
  }
  return w;
}

/** Terms come from the agency list, which is the surface that carries both commercial percentages. */
const termsOf = async (token: string, agencyId: string) => {
  const res = await request("GET", "/api/admin/agencies", token);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const row = res.body.items.find((a: any) => a.id === agencyId);
  assert.ok(row, "agency visible to the caller");
  return {
    fee: Number(row.platform_fee_percent ?? row.platformFeePercent),
    markup: Number(row.marketplace_markup_percent ?? row.marketplaceMarkupPercent)
  };
};

const searchAs = async (w: World, side: "a" | "b", subToken: string) => {
  const res = await request("POST", "/api/agency/searches", subToken, {
    checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
    roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const quote = res.body.results.find((r: any) => r.hotel.id === w.hotel[side]);
  assert.ok(quote?.quoteId, "the DMC's own hotel is offered to its own sub-agency");
  return quote;
};

const subTokenOf = async (agencyId: string) => {
  const row = await pool.query("SELECT id FROM agencies WHERE parent_agency_id = $1 LIMIT 1", [agencyId]);
  const userId = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,'sub_agency',$4)",
    [userId, `terms-sub-${userId.slice(0, 8)}@test.local`, hashPassword(PW), row.rows[0].id]);
  return issueSession({ sub: userId, role: "sub_agency", agencyId: row.rows[0].id, ver: 0 }, process.env.SESSION_SECRET!);
};

const bookAs = async (token: string, quoteId: string) => {
  const res = await fetch(base + "/api/agency/bookings", {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: JSON.stringify({
      quoteId,
      guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "guest@test.local", phone: "+905551112233", nationality: "TR" },
      otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Arrival after 18:00"
    })
  });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, body: type.includes("json") ? (await res.json()) as any : null };
};

const auditRows = async (since: number) =>
  (await pool.query("SELECT action, entity_type, entity_id, before, after FROM audit_logs WHERE id > $1 ORDER BY id", [since])).rows;
const auditMark = async () => Number((await pool.query("SELECT coalesce(max(id),0) AS m FROM audit_logs")).rows[0].m);

// S1-100 — a newly opened DMC starts at BED4BOOK fee 0 % and BED4BOOK markup 0 %, so the buyer price carries
// no BED4BOOK layer at all: the sale price equals the contract net price.
test("S1-100 new DMC defaults to fee 0 % and markup 0 %, sell price equals the net price", { skip }, async () => {
  const w = await seed();
  for (const key of ["admin", "office"] as const) {
    assert.deepEqual(await termsOf(w.t[key], w.dmc.a), { fee: 0, markup: 0 }, "DMC A defaults");
    assert.deepEqual(await termsOf(w.t[key], w.dmc.b), { fee: 0, markup: 0 }, "DMC B defaults");
  }
  assert.deepEqual(await termsOf(w.t.masterA, w.dmc.a), { fee: 0, markup: 0 }, "the DMC reads its own zero terms");

  const sub = await subTokenOf(w.dmc.a);
  const quote = await searchAs(w, "a", sub);
  // 100.00 net x 2 nights x 1 room, 0 % publication markup, 0 % platform fee.
  assert.equal(Number(quote.total), 200, "no BED4BOOK layer on a 0 %/0 % DMC");

  const booked = await bookAs(sub, quote.quoteId);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  assert.equal(Number(booked.body.total), 200, "booking total carries no BED4BOOK layer");
  const nights = (await pool.query(
    `SELECT net_price::text AS net, sell_price::text AS sell, marketplace_platform_fee_percent::text AS pct,
            marketplace_platform_fee::text AS fee FROM booking_nights WHERE booking_id=$1 ORDER BY stay_date`,
    [booked.body.id])).rows;
  assert.equal(nights.length, 2);
  for (const n of nights) {
    assert.equal(Number(n.net), 100, "contract net");
    assert.equal(Number(n.sell), 100, "sell price equals the net price");
    assert.equal(Number(n.fee), 0, "zero BED4BOOK fee snapshot");
    assert.equal(Number(n.pct), 0, "zero BED4BOOK fee percent snapshot");
  }

  // The same holds for the second, independent DMC: the zero default is per DMC, not a single global value.
  const subB = await subTokenOf(w.dmc.b);
  assert.equal(Number((await searchAs(w, "b", subB)).total), 200, "DMC B also starts without a BED4BOOK layer");
});

// S1-101 — the operator may change one DMC's rate. The other DMC keeps 0 %, and the changed DMC's next
// booking snapshot carries the new rate together with a complete before/after audit row.
test("S1-101 operator fee on DMC A leaves DMC B at 0 % and snapshots A's new rate with an audit row", { skip }, async () => {
  const w = await seed();
  const mark = await auditMark();
  const changed = await request("PATCH", "/api/admin/agencies/" + w.dmc.a, w.t.admin, { platformFeePercent: "2" });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));

  // Terms: A changed, B untouched.
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.a), { fee: 2, markup: 0 }, "DMC A fee is 2 %");
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.b), { fee: 0, markup: 0 }, "DMC B is unchanged at 0 %");
  assert.deepEqual(await termsOf(w.t.masterB, w.dmc.b), { fee: 0, markup: 0 }, "DMC B sees its own unchanged terms");

  // Audit: exactly one agency.updated row for A, with before and after values.
  const rows = (await auditRows(mark)).filter((r: any) => r.action === "agency.updated" && r.entity_id === w.dmc.a);
  assert.equal(rows.length, 1, "one audited fee change for DMC A");
  assert.ok(rows[0].before, "audit carries the before values");
  assert.ok(rows[0].after, "audit carries the after values");
  assert.equal(Number(rows[0].after.platform_fee_percent), 2, "audit after shows the new fee");
  assert.notEqual(Number(rows[0].before.platform_fee_percent), 2, "audit before shows the old fee");

  // Price: A's own sub-agency now pays net + 2 % nightly fee.
  const sub = await subTokenOf(w.dmc.a);
  const quote = await searchAs(w, "a", sub);
  assert.equal(Number(quote.total), 204, "2 % of 100.00 nightly net over 2 nights");
  const booked = await bookAs(sub, quote.quoteId);
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const nights = (await pool.query(
    `SELECT net_price::text AS net, sell_price::text AS sell, marketplace_platform_fee_percent::text AS pct,
            marketplace_platform_fee::text AS fee FROM booking_nights WHERE booking_id=$1 ORDER BY stay_date`,
    [booked.body.id])).rows;
  for (const n of nights) {
    assert.equal(Number(n.net), 100, "net is never changed by the fee");
    assert.equal(Number(n.pct), 2, "booking snapshot carries A's 2 % fee");
    assert.equal(Number(n.fee), 2, "nightly fee snapshot");
    assert.equal(Number(n.sell), 102, "fee-inclusive nightly sale price");
  }

  // Isolation: DMC B owns an identically priced product. Its quote and its booking snapshot must stay at
  // 0 %, i.e. A's rate is never applied to another DMC.
  const subB = await subTokenOf(w.dmc.b);
  const quoteB = await searchAs(w, "b", subB);
  assert.equal(Number(quoteB.total), 200, "DMC B price carries no part of DMC A's fee");
  const bookedB = await bookAs(subB, quoteB.quoteId);
  assert.equal(bookedB.status, 201, JSON.stringify(bookedB.body));
  assert.equal(Number(bookedB.body.total), 200, "DMC B booking total unchanged");
  const nightsB = (await pool.query(
    `SELECT sell_price::text AS sell, marketplace_platform_fee_percent::text AS pct, marketplace_platform_fee::text AS fee
       FROM booking_nights WHERE booking_id=$1 ORDER BY stay_date`, [bookedB.body.id])).rows;
  assert.equal(nightsB.length, 2);
  for (const n of nightsB) {
    assert.equal(Number(n.pct), 0, "DMC B fee percent snapshot stays 0");
    assert.equal(Number(n.fee), 0, "DMC B fee snapshot stays 0");
    assert.equal(Number(n.sell), 100, "DMC B sell price stays at net");
  }
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.b), { fee: 0, markup: 0 }, "DMC B terms untouched");
});

// S1-101b — an invalid value is refused by the operator route itself: negative, above 100 %, and a
// non-number are all 400, and the read-back shows the old values with no new audit row.
test("S1-101b operator rejects negative, above-100 % and non-numeric fee/markup values with 400 and no change", { skip }, async () => {
  const w = await seed();
  const invalid = ["-1", "101", "abc"];
  for (const field of ["platformFeePercent", "marketplaceMarkupPercent"] as const) {
    for (const value of invalid) {
      const mark = await auditMark();
      const res = await request("PATCH", "/api/admin/agencies/" + w.dmc.a, w.t.admin, { [field]: value });
      assert.equal(res.status, 400, `${field} ${value} must be 400, got ${res.status} ${JSON.stringify(res.body)}`);
      assert.deepEqual(await auditRows(mark), [], `${field} ${value} writes no audit row`);
      assert.deepEqual(await termsOf(w.t.admin, w.dmc.a), { fee: 0, markup: 0 },
        `${field} ${value} leaves the DMC's terms unchanged`);
    }
  }
  // A mixed body is refused as a whole: the valid half must not be applied.
  const mark = await auditMark();
  const mixed = await request("PATCH", "/api/admin/agencies/" + w.dmc.a, w.t.admin,
    { platformFeePercent: "2", marketplaceMarkupPercent: "abc" });
  assert.equal(mixed.status, 400, "one bad value rejects the whole PATCH");
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.a), { fee: 0, markup: 0 }, "no partial write");
  assert.deepEqual(await auditRows(mark), [], "no audit row for a rejected PATCH");
});

// S1-101c — the BED4BOOK fee is operator-only and one DMC never reaches another DMC's commercial terms:
// every non-operator attempt is refused, nothing is written and nothing is audited. A master agency that
// targets its OWN agency is denied by role (403); a foreign agency id is not in its scope at all, so the
// route answers 404 and never reveals whether that agency exists.
test("S1-101c non-operator roles cannot change another DMC's fee or markup", { skip }, async () => {
  const w = await seed();
  const attempts: [string, string, string, Record<string, unknown>, number][] = [
    // actor, what, token, body, expected status
    ["DMC A admin", "own fee", w.t.masterA, { platformFeePercent: "3" }, 403],
    ["DMC B admin", "own fee", w.t.masterB, { platformFeePercent: "3" }, 403],
    ["DMC A admin", "B's fee", w.t.masterA, { platformFeePercent: "3" }, 404],
    ["DMC A admin", "B's markup", w.t.masterA, { marketplaceMarkupPercent: "5" }, 404],
    ["DMC B admin", "A's fee", w.t.masterB, { platformFeePercent: "3" }, 404],
    ["DMC B admin", "A's markup", w.t.masterB, { marketplaceMarkupPercent: "5" }, 404]
  ];
  for (const [actor, what, token, body, expected] of attempts) {
    const target = actor === "DMC A admin"
      ? (what.startsWith("B's") ? w.dmc.b : w.dmc.a)
      : (what.startsWith("A's") ? w.dmc.a : w.dmc.b);
    const mark = await auditMark();
    const res = await request("PATCH", "/api/admin/agencies/" + target, token, body);
    assert.equal(res.status, expected,
      `${actor} changing ${what} must be refused with ${expected}, got ${res.status} ${JSON.stringify(res.body)}`);
    assert.deepEqual(await auditRows(mark), [], `${actor} ${what} refusal writes no audit row`);
  }
  // A sub-agency cannot reach agency management at all.
  const sub = await subTokenOf(w.dmc.a);
  const subMark = await auditMark();
  assert.equal((await request("PATCH", "/api/admin/agencies/" + w.dmc.a, sub, { platformFeePercent: "3" })).status, 403);
  assert.deepEqual(await auditRows(subMark), [], "sub-agency refusal writes no audit row");

  assert.deepEqual(await termsOf(w.t.admin, w.dmc.a), { fee: 0, markup: 0 }, "DMC A unchanged");
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.b), { fee: 0, markup: 0 }, "DMC B unchanged");

  // A DMC may still change its own marketplace markup (merged invariant: buyer-side markup is the DMC's own),
  // but never its own BED4BOOK fee.
  const ownMarkup = await request("PATCH", "/api/admin/agencies/" + w.dmc.a, w.t.masterA, { marketplaceMarkupPercent: "1.5" });
  assert.equal(ownMarkup.status, 200, JSON.stringify(ownMarkup.body));
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.a), { fee: 0, markup: 1.5 }, "own markup only, fee untouched");
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.b), { fee: 0, markup: 0 }, "DMC B untouched by A's own markup");

  // The operator remains able to change both values on any DMC.
  assert.equal((await request("PATCH", "/api/admin/agencies/" + w.dmc.a, w.t.admin, { platformFeePercent: "2.5" })).status, 200);
  assert.equal((await request("PATCH", "/api/admin/agencies/" + w.dmc.b, w.t.admin, { marketplaceMarkupPercent: "1.5" })).status, 200);
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.a), { fee: 2.5, markup: 1.5 }, "operator fee on A");
  assert.deepEqual(await termsOf(w.t.admin, w.dmc.b), { fee: 0, markup: 1.5 }, "operator markup on B only");
});
