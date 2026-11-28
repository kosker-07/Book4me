// LIST-FILTER-API-2 (#1287) — S1-111 / S1-115.
// Server-side filters for finance, CRM, admin agencies/users, sub-agencies and the sales report, plus the
// filtered export: every list above must answer `?format=csv|xlsx` with exactly the filtered set, from the
// same query as the screen (no second writer). Tenant scope never widens: a foreign id yields an empty set.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "list-filter-api-secret-at-least-32-chars";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, type, headers: r.headers, buf, json: type.includes("json") ? JSON.parse(buf.toString("utf8")) : null };
}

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
  await pool.query(`TRUNCATE ledger_lines, ledger_entries, agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    bookings, booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups,
    fx_rate_history, proforma_counters, query_log, crm_opportunities, crm_settings CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** DMC Alpha owns the hotel; Alpha Sub books it directly, Bravo Sub (DMC Bravo) books it through the marketplace. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null],
    [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]] as const)
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  const t: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", a],
    ["masterB", "master_agency", b], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const uid = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `lf-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: uid, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Filter Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 0 })).status, 201);
  for (const token of [t.subA!, t.subB!]) {
    const s = await request("POST", "/api/agency/searches", token, {
      checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
    });
    const bk = await request("POST", "/api/agency/bookings", token, {
      quoteId: s.json.results[0].quoteId,
      guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
      otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival"
    });
    assert.equal(bk.status, 201, JSON.stringify(bk.json));
  }
  return { a, b, subA, subB, h, t };
}

/** Two balanced entries in the same book: an EUR booking and a USD AI cost. One transaction: the balance
 *  trigger is a deferred constraint trigger, so an entry and its lines must commit together. */
async function ledger(w: { a: string; subA: string }) {
  const eur = randomUUID(), usd = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,$2,'booking','EUR','Booking approved')", [eur, w.a]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'sub',$2,100,0),($1,'platform_revenue',NULL,0,100)", [eur, w.subA]);
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,$2,'ai_cost','USD','AI call')", [usd, w.a]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'ai_provider_payable',NULL,3,0),($1,'platform_revenue',NULL,0,3)", [usd]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  return { eur, usd };
}

function csvRows(body: string): string[][] {
  const out: string[][] = [];
  for (const line of body.replace(/^\uFEFF/, "").split("\r\n")) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let cell = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { cells.push(cell); cell = ""; }
      else cell += ch;
    }
    cells.push(cell);
    out.push(cells);
  }
  return out;
}

const csvIds = (r: any, col: string) => {
  const rows = csvRows(r.buf.toString("utf8"));
  const i = rows[0]!.indexOf(col);
  assert.ok(i >= 0, `csv header misses ${col}`);
  return rows.slice(1).map(row => row[i]).sort();
};

// ---------------------------------------------------------------- finance
test("LF-1 ledger kind and currency narrow the entries; a malformed value is a 400", { skip }, async () => {
  const w = await world();
  await ledger(w);
  const all = await request("GET", "/api/finance/ledger", w.t.masterA!);
  assert.equal(all.json.entries.length, 2);

  const ai = await request("GET", "/api/finance/ledger?kind=ai_cost", w.t.masterA!);
  assert.equal(ai.json.entries.length, 1);
  assert.equal(ai.json.entries[0].kind, "ai_cost");

  const usd = await request("GET", "/api/finance/ledger?currency=usd", w.t.masterA!);
  assert.equal(usd.json.entries.length, 1);
  assert.equal(usd.json.entries[0].currency, "USD");

  assert.equal((await request("GET", "/api/finance/ledger?kind=no_such_kind", w.t.masterA!)).json.entries.length, 0);
  assert.equal((await request("GET", "/api/finance/ledger?kind=Booking!", w.t.masterA!)).status, 400);
  assert.equal((await request("GET", "/api/finance/ledger?currency=EURO", w.t.masterA!)).status, 400);
});

test("LF-2 ledger pages by limit/offset and reports total + nextCursor", { skip }, async () => {
  const w = await world();
  await ledger(w);
  const first = await request("GET", "/api/finance/ledger?limit=1", w.t.masterA!);
  assert.equal(first.json.entries.length, 1);
  assert.equal(first.json.total, 2);
  assert.equal(first.json.limit, 1);
  assert.equal(first.json.nextCursor, "1");
  const second = await request("GET", "/api/finance/ledger?limit=1&cursor=1", w.t.masterA!);
  assert.equal(second.json.entries.length, 1);
  assert.notEqual(second.json.entries[0].id, first.json.entries[0].id);
  assert.equal(second.json.nextCursor, null);
  assert.equal((await request("GET", "/api/finance/ledger?limit=0", w.t.masterA!)).status, 400);
});

test("LF-3 filtered balances export carries exactly the filtered rows", { skip }, async () => {
  const w = await world();
  await ledger(w);
  const json = await request("GET", "/api/finance/balances?currency=USD", w.t.masterA!);
  assert.equal(json.json.items.length, 2);
  const csv = await request("GET", "/api/finance/balances?currency=USD&format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  assert.equal(csvRows(csv.buf.toString("utf8")).length - 1, json.json.items.length);
  assert.ok(!csv.buf.toString("utf8").includes("EUR"), "an unfiltered currency leaked into the file");
});

test("LF-3b balances honour kind and the date range, and the export follows", { skip }, async () => {
  const w = await world();
  await ledger(w);
  const ai = await request("GET", "/api/finance/balances?kind=ai_cost", w.t.masterA!);
  assert.equal(ai.json.items.length, 2);
  assert.ok(ai.json.items.every((x: any) => x.currency === "USD"));
  const booking = await request("GET", "/api/finance/balances?kind=booking", w.t.masterA!);
  assert.ok(booking.json.items.every((x: any) => x.currency === "EUR"));
  assert.equal((await request("GET", `/api/finance/balances?from=${day(0)}`, w.t.masterA!)).json.items.length, 4);
  assert.equal((await request("GET", `/api/finance/balances?to=${day(-1)}`, w.t.masterA!)).json.items.length, 0);
  assert.equal((await request("GET", "/api/finance/balances?from=2026-13-01", w.t.masterA!)).status, 400);
  const csv = await request("GET", "/api/finance/balances?kind=ai_cost&format=csv", w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  assert.equal(csvRows(csv.buf.toString("utf8")).length - 1, ai.json.items.length);
  assert.ok(!csv.buf.toString("utf8").includes("EUR"), "an unfiltered kind leaked into the file");
});

test("LF-4 credit approvals filter by date range and sub-agency, export follows", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE bookings SET status = 'awaiting_credit_approval' WHERE agency_id = $1", [w.subA]);
  const all = await request("GET", "/api/dmc/credit-approvals", w.t.masterA!);
  assert.equal(all.json.items.length, 1);

  const mine = await request("GET", `/api/dmc/credit-approvals?agencyId=${w.subA}`, w.t.masterA!);
  assert.equal(mine.json.items.length, 1);
  const foreign = await request("GET", `/api/dmc/credit-approvals?agencyId=${w.subB}`, w.t.masterA!);
  assert.equal(foreign.json.items.length, 0);

  const today = day(0), yesterday = day(-1);
  assert.equal((await request("GET", `/api/dmc/credit-approvals?from=${today}`, w.t.masterA!)).json.items.length, 1);
  assert.equal((await request("GET", `/api/dmc/credit-approvals?to=${yesterday}`, w.t.masterA!)).json.items.length, 0);
  assert.equal((await request("GET", "/api/dmc/credit-approvals?from=2026-13-01", w.t.masterA!)).status, 400);

  const csv = await request("GET", `/api/dmc/credit-approvals?agencyId=${w.subA}&format=csv`, w.t.masterA!);
  assert.equal(csv.status, 200, JSON.stringify(csv.json));
  assert.deepEqual(csvIds(csv, "booking_no"), mine.json.items.map((x: any) => x.booking_no));
});

// ---------------------------------------------------------------- CRM / agencies / users / sub-agencies
test("LF-5 opportunities filter by stage, stalled and owner; the export matches", { skip }, async () => {
  const w = await world();
  const fresh = randomUUID(), old = randomUUID();
  const owner = (await pool.query("SELECT id FROM users WHERE email = 'lf-masterA@test.local'")).rows[0].id;
  await pool.query("INSERT INTO crm_opportunities(id, agency_id, account_agency_id, name, stage, owner_id) VALUES ($1,$2,$3,'Fresh deal','meeting',$4)", [fresh, w.a, w.subA, owner]);
  await pool.query("INSERT INTO crm_opportunities(id, agency_id, account_agency_id, name, stage, owner_id, stage_since) VALUES ($1,$2,$3,'Old deal','offer',$4,now() - interval '40 days')", [old, w.a, w.subA, owner]);
  const meeting = await request("GET", "/api/crm/opportunities?stage=meeting", w.t.admin!);
  assert.deepEqual(meeting.json.items.map((x: any) => x.id), [fresh]);
  const stalled = await request("GET", "/api/crm/opportunities?stalled=true", w.t.admin!);
  assert.deepEqual(stalled.json.items.map((x: any) => x.id), [old]);
  const byOwner = await request("GET", `/api/crm/opportunities?ownerId=${owner}`, w.t.admin!);
  assert.equal(byOwner.json.items.length, 2);
  assert.equal((await request("GET", "/api/crm/opportunities?stage=bogus", w.t.admin!)).status, 400);
  const csv = await request("GET", "/api/crm/opportunities?stage=meeting&format=csv", w.t.admin!);
  assert.deepEqual(csvIds(csv, "id"), meeting.json.items.map((x: any) => x.id));
});

test("LF-6 admin agencies filter by type and active; the export matches", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE agencies SET active = false WHERE id = $1", [w.subB]);
  const subs = await request("GET", "/api/admin/agencies?type=sub", w.t.admin!);
  assert.equal(subs.json.items.length, 2);
  const inactive = await request("GET", "/api/admin/agencies?active=false", w.t.admin!);
  assert.deepEqual(inactive.json.items.map((x: any) => x.id), [w.subB]);
  assert.equal((await request("GET", "/api/admin/agencies?type=bogus", w.t.admin!)).status, 400);
  const csv = await request("GET", "/api/admin/agencies?active=false&format=csv", w.t.admin!);
  assert.deepEqual(csvIds(csv, "id"), [w.subB]);
});

test("LF-7 admin users filter by role and active; the export matches", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE users SET active = false WHERE email = 'lf-subB@test.local'");
  const subs = await request("GET", "/api/admin/users?role=sub_agency", w.t.admin!);
  assert.equal(subs.json.items.length, 2);
  const inactive = await request("GET", "/api/admin/users?active=false", w.t.admin!);
  assert.equal(inactive.json.items.length, 1);
  assert.equal(inactive.json.items[0].email, "lf-subB@test.local");
  assert.equal((await request("GET", "/api/admin/users?role=bogus", w.t.admin!)).status, 400);
  const csv = await request("GET", "/api/admin/users?role=sub_agency&format=csv", w.t.admin!);
  assert.deepEqual(csvIds(csv, "email"), subs.json.items.map((x: any) => x.email));
});

test("LF-8 sub-agency list filters by active and keeps the parent scope", { skip }, async () => {
  const w = await world();
  await pool.query("UPDATE agencies SET active = false WHERE id = $1", [w.subB]);
  assert.equal((await request("GET", "/api/dmc/subagencies?active=false", w.t.masterB!)).json.items.length, 1);
  assert.equal((await request("GET", "/api/dmc/subagencies?active=true", w.t.masterB!)).json.items.length, 0);
  assert.equal((await request("GET", "/api/dmc/subagencies?active=false", w.t.masterA!)).json.items.length, 0);
  const csv = await request("GET", "/api/dmc/subagencies?active=false&format=csv", w.t.masterB!);
  assert.deepEqual(csvIds(csv, "id"), [w.subB]);
});

// ---------------------------------------------------------------- reports
test("LF-9 sales report filters by agency, region, product type and currency", { skip }, async () => {
  const w = await world();
  const all = await request("GET", "/api/reports/sales", w.t.masterA!);
  assert.equal(all.json.items.length, 2);

  assert.equal((await request("GET", `/api/reports/sales?agencyId=${w.subA}`, w.t.masterA!)).json.items.length, 1);
  // A platform caller filters any agency; a DMC cannot reach another party's rows (S1-023x).
  assert.equal((await request("GET", `/api/reports/sales?agencyId=${w.subB}`, w.t.admin!)).json.items.length, 1);
  assert.equal((await request("GET", "/api/reports/sales?region=antalya", w.t.masterA!)).json.items.length, 2);
  assert.equal((await request("GET", "/api/reports/sales?region=izmir", w.t.masterA!)).json.items.length, 0);
  assert.equal((await request("GET", "/api/reports/sales?productType=hotel", w.t.masterA!)).json.items.length, 2);
  assert.equal((await request("GET", "/api/reports/sales?productType=transfer", w.t.masterA!)).json.items.length, 0);
  assert.equal((await request("GET", "/api/reports/sales?currency=EUR", w.t.masterA!)).json.items.length, 2);
  assert.equal((await request("GET", "/api/reports/sales?currency=USD", w.t.masterA!)).json.items.length, 0);
  assert.equal((await request("GET", "/api/reports/sales?agencyId=not-a-uuid", w.t.masterA!)).status, 400);

  const filtered = await request("GET", `/api/reports/sales?agencyId=${w.subA}&region=antalya`, w.t.masterA!);
  const csv = await request("GET", `/api/reports/sales?agencyId=${w.subA}&region=antalya&format=csv`, w.t.masterA!);
  assert.deepEqual(csvIds(csv, "booking_no"), filtered.json.items.map((x: any) => x.booking_no));
});

// #1515 / S1-023: the agencyId filter must not become a probe into another party's rows.
test("S1-023x a DMC filtering by another DMC's sub-agency id gets zero rows", { skip }, async () => {
  const w = await world();
  const r = await request("GET", `/api/reports/sales?agencyId=${w.subB}`, w.t.masterA!);
  assert.equal(r.status, 200);
  assert.equal(r.json.items.length, 0, "a foreign buyer id is not a filter the DMC can reach");
  assert.equal(r.json.totals.bookings, 0);
  const csv = await request("GET", `/api/reports/sales?agencyId=${w.subB}&format=csv`, w.t.masterA!);
  assert.deepEqual(csvIds(csv, "booking_no"), [], "the export does not widen the filter either");
});

test("S1-023y a DMC filtering by its own sub-agency id still filters", { skip }, async () => {
  const w = await world();
  const r = await request("GET", `/api/reports/sales?agencyId=${w.subA}`, w.t.masterA!);
  assert.equal(r.status, 200);
  assert.equal(r.json.items.length, 1);
  assert.equal(r.json.items[0].buyer, "Alpha Sub");
  const platform = await request("GET", `/api/reports/sales?agencyId=${w.subB}`, w.t.admin!);
  assert.equal(platform.status, 200);
  assert.equal(platform.json.items.length, 1, "a platform caller still filters any agency");
});
