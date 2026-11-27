// TRF-LIST-1 (S1-261, S1-268): a sold transfer must appear in the agency and back-office
// booking lists, with its transfer facts, and must stay inside its own agency (404 elsewhere).
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "trf-list-1-secret-at-least-32-characters";
process.env.NODE_ENV = process.env.NODE_ENV || "test";

let pool: any, server: Server, base = "", hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, path: string, token: string, body?: object, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = Buffer.from(await r.arrayBuffer());
  let json: any = null;
  if ((r.headers.get("content-type") ?? "").includes("json")) { try { json = JSON.parse(raw.toString("utf8")); } catch { json = null; } }
  return { status: r.status, body: json };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

interface World {
  dmcA: string; subA: string; subB: string; product: string;
  tok: Record<"subA" | "subB" | "backOffice", string>;
}
let w: World;

async function seedUser(key: keyof World["tok"], role: string, agency: string | null) {
  const uid = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
    [uid, `trflist-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
  w.tok[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
}

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE transfer_bookings, transfer_products, transfer_contracts, contract_imports, dmc_contracts,
    bookings, booking_price_snapshots, booking_status_history, proforma_counters, vouchers, audit_logs, idempotency_keys,
    package_modules, packages, agency_module_toggles, fx_rates, fx_rate_history,
    hotels, rooms, rate_plans, agencies, users CASCADE`);

  const dmcA = randomUUID(), subA = randomUUID(), subB = randomUUID(), pkg = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES ($1,'Transfer on')", [pkg]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES ($1,'transfer',true),($1,'hotel',true)", [pkg]);
  await pool.query("INSERT INTO department_permissions(role,module) VALUES ('sub_agency','transfer') ON CONFLICT DO NOTHING");
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id,contract_services,package_id,marketplace_markup_percent)
    VALUES ($1,'Alpha DMC','master',NULL,ARRAY['hotel','transfer'],$4,10),
           ($2,'Alpha Sub A','sub',$1,ARRAY[]::text[],$4,0),
           ($3,'Alpha Sub B','sub',$1,ARRAY[]::text[],$4,0)`, [dmcA, subA, subB, pkg]);
  await pool.query(`INSERT INTO dmc_contracts(id,agency_id,version,starts_on,ends_on,services,currencies)
    VALUES ($1,$2,1,'2026-01-01','2028-12-31',ARRAY['Hotel','Transfer'],ARRAY['EUR'])`, [randomUUID(), dmcA]);
  await pool.query(`INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent)
    VALUES ($1,NULL,'allow',2)`, [dmcA]);

  const contractId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id,owner_agency_id,code,name,currency,valid_from,valid_to,
      cancellation_type,cancellation_policy,status)
    VALUES ($1,$2,'TR-L','Antalya airport transfers','EUR','2027-01-01','2027-12-31','cancellable',$3::jsonb,'active')`,
    [contractId, dmcA, JSON.stringify({ freeUntilHours: 24, percents: [100, 50, 0] })]);
  const product = randomUUID();
  await pool.query(`INSERT INTO transfer_products(id,transfer_contract_id,from_point,to_point,vehicle_type,capacity,price_minor,
      price_basis,service_class,valid_from,valid_to,status)
    VALUES ($1,$2,'AYT','BELEK','VIP Van',6,4500,'per_vehicle','private','2027-01-01','2027-12-31','active')`,
    [product, contractId]);

  w = { dmcA, subA, subB, product, tok: {} as World["tok"] };
  await seedUser("subA", "sub_agency", subA);
  await seedUser("subB", "sub_agency", subB);
  await seedUser("backOffice", "back_office", null);
});

const STAY_DATE = "2027-03-10";
const searchBody = { from: "AYT", to: "BELEK", date: STAY_DATE, adults: 2, children: 0, infants: 0 };

/** Sells one transfer for the given agency token and returns the booking no + id. */
async function sellTransfer(token: string) {
  const s = await call("POST", "/api/transfer/search", token, searchBody);
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const o = (s.body?.offers ?? []).find((x: any) => x.productId === w.product);
  assert.ok(o, "priced offer for the active product");
  const b = await call("POST", "/api/transfer/bookings", token,
    { quoteId: o.quoteId, pax: { adults: 2, children: 0, infants: 0 }, flight: { number: "TK1234", at: "2027-03-10T08:30:00Z" } },
    { "Idempotency-Key": randomUUID() });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const row = (await pool.query("SELECT id FROM bookings WHERE booking_no=$1", [b.body.bookingNo])).rows[0];
  return { bookingNo: b.body.bookingNo as string, id: row.id as string };
}

// ------------------------------------------------------------------ S1-261k agency list
test("S1-261k the agency booking list shows its transfer with the transfer facts", async () => {
  const sold = await sellTransfer(w.tok.subA);
  const r = await call("GET", "/api/agency/bookings", w.tok.subA);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const item = (r.body.items ?? []).find((x: any) => x.booking_no === sold.bookingNo);
  assert.ok(item, "the sold transfer is in its agency's list");
  assert.equal(item.kind, "transfer");
  assert.equal(item.hotel_name, null);
  assert.equal(item.transfer_date, STAY_DATE);
  assert.equal(item.direction, "arrival");
  assert.equal(item.from_point, "AYT");
  assert.equal(item.to_point, "BELEK");
});

// ------------------------------------------------------------- S1-261l back-office list
test("S1-261l the back-office booking list shows the transfer and filters it on transfer_date", async () => {
  const sold = await sellTransfer(w.tok.subA);
  const r = await call("GET", "/api/backoffice/bookings", w.tok.backOffice);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const item = (r.body.items ?? []).find((x: any) => x.booking_no === sold.bookingNo);
  assert.ok(item, "the transfer is in the back-office list");
  assert.equal(item.kind, "transfer");
  assert.equal(item.transfer_date, STAY_DATE);
  assert.equal(item.agency_name, "Alpha Sub A");

  const status = await call("GET", "/api/backoffice/bookings?status=pending", w.tok.backOffice);
  assert.equal(status.status, 200);
  assert.ok((status.body.items ?? []).some((x: any) => x.booking_no === sold.bookingNo), "pending filter keeps it");

  const inside = await call("GET", `/api/backoffice/bookings?from=${STAY_DATE}&to=${STAY_DATE}`, w.tok.backOffice);
  assert.equal(inside.status, 200);
  assert.ok((inside.body.items ?? []).some((x: any) => x.booking_no === sold.bookingNo), "date filter uses transfer_date");
  const outside = await call("GET", "/api/backoffice/bookings?from=2027-03-11&to=2027-03-12", w.tok.backOffice);
  assert.equal(outside.status, 200);
  assert.ok(!(outside.body.items ?? []).some((x: any) => x.booking_no === sold.bookingNo), "a transfer outside the date window is not listed");
});

// ---------------------------------------------------------------- S1-268c foreign record
test("S1-268c another agency neither lists the transfer nor opens its detail", async () => {
  const sold = await sellTransfer(w.tok.subB);
  const list = await call("GET", "/api/agency/bookings", w.tok.subA);
  assert.equal(list.status, 200);
  assert.ok(!(list.body.items ?? []).some((x: any) => x.booking_no === sold.bookingNo), "not listed for another agency");
  const detail = await call("GET", `/api/agency/bookings/${sold.id}`, w.tok.subA);
  assert.equal(detail.status, 404);
});
