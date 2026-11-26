// TRF-PUBLISH-1 (S1.23 l.326, S1.26 S1-254, S1.27 §1): publish and withdraw a transfer contract and
// its products. A contract becomes sellable only through the publish route: the sale reads active rows.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "trf-publish-1-secret-at-least-32-characters";
process.env.NODE_ENV = process.env.NODE_ENV || "test";

let pool: any, server: Server, base = "", hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string;

async function call(method: string, path: string, token: string, body?: object, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, body: type.includes("json") ? await r.json() as any : null };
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
  dmcA: string; dmcB: string; subA: string;
  tok: Record<"masterA" | "masterB" | "subA", string>;
  contractId: string; productId: string; emptyContractId: string;
}
let w: World;

const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);
const setStatus = (table: "transfer_contracts" | "transfer_products", id: string, status: string) =>
  pool.query(`UPDATE ${table} SET status = $2 WHERE id = $1`, [id, status]);

async function seedUser(key: string, role: string, agency: string | null) {
  const uid = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
    [uid, `trfpublish-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
  w.tok[key as keyof World["tok"]] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
}

beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE transfer_bookings, transfer_products, transfer_contracts, contract_imports, dmc_contracts,
    bookings, booking_price_snapshots, booking_status_history, proforma_counters, vouchers, audit_logs, idempotency_keys,
    package_modules, packages, agency_module_toggles, fx_rates, fx_rate_history,
    hotels, rooms, rate_plans, agencies, users CASCADE`);

  const dmcA = randomUUID(), dmcB = randomUUID(), subA = randomUUID();
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id,contract_services,marketplace_markup_percent)
    VALUES ($1,'Alpha DMC','master',NULL,ARRAY['hotel','transfer'],0),
           ($2,'Bravo DMC','master',NULL,ARRAY['hotel','transfer'],0),
           ($3,'Alpha Sub','sub',$1,ARRAY[]::text[],0)`, [dmcA, dmcB, subA]);
  await pool.query(`INSERT INTO dmc_contracts(id,agency_id,version,starts_on,ends_on,services,currencies)
    VALUES ($1,$2,1,'2026-01-01','2028-12-31',ARRAY['Hotel','Transfer'],ARRAY['EUR'])`, [randomUUID(), dmcA]);
  await pool.query(`INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,effect,platform_margin_percent)
    VALUES ($1,NULL,'allow',0)`, [dmcA]);

  const contractId = randomUUID(), productId = randomUUID(), emptyContractId = randomUUID();
  await pool.query(`INSERT INTO transfer_contracts(id,owner_agency_id,code,name,currency,valid_from,valid_to,
      cancellation_type,cancellation_policy,status)
    VALUES ($1,$2,'TR-PUB','Published Antalya transfers','EUR','2027-01-01','2027-12-31','cancellable','{}'::jsonb,'draft'),
           ($3,$2,'TR-EMPTY','Empty contract','EUR','2027-01-01','2027-12-31','cancellable','{}'::jsonb,'draft')`,
    [contractId, dmcA, emptyContractId]);
  await pool.query(`INSERT INTO transfer_products(id,transfer_contract_id,from_point,to_point,vehicle_type,capacity,
      price_minor,price_basis,service_class,valid_from,valid_to,status)
    VALUES ($1,$2,'AYT','BELEK','VIP Van',6,4500,'per_vehicle','private','2027-01-01','2027-12-31','draft')`,
    [productId, contractId]);

  w = { dmcA, dmcB, subA, tok: {} as World["tok"], contractId, productId, emptyContractId };
  for (const [key, role, agency] of [["masterA", "master_agency", dmcA], ["masterB", "master_agency", dmcB],
    ["subA", "sub_agency", subA]] as const)
    await seedUser(key, role, agency);
});

const STAY_DATE = "2027-03-10";
const search = (token: string) => call("POST", "/api/transfer/search", token,
  { from: "AYT", to: "BELEK", date: STAY_DATE, adults: 2, children: 0, infants: 0 });
const contractStatus = async (id: string = w.contractId) =>
  (await pool.query("SELECT status FROM transfer_contracts WHERE id = $1", [id])).rows[0]?.status;
const productStatus = async () =>
  (await pool.query("SELECT status FROM transfer_products WHERE id = $1", [w.productId])).rows[0]?.status;
const patchContract = (token: string, status: string, id: string = w.contractId) =>
  call("PATCH", `/api/admin/transfers/contracts/${id}/status`, token, { status });
const patchProduct = (token: string, status: string) =>
  call("PATCH", `/api/admin/transfers/contracts/${w.contractId}/products/${w.productId}/status`, token, { status });

// ------------------------------------------------------------------ S1-254 publish
test("S1-254t-a activating a contract publishes nothing until its products are activated, then search finds the offer", async () => {
  const c = await patchContract(w.tok.masterA, "active");
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(await contractStatus(), "active");
  assert.equal(await productStatus(), "draft", "activating a contract does not activate its draft products");
  assert.equal((await search(w.tok.subA)).body?.offers?.length ?? 0, 0, "no active product -> nothing on sale");

  const p = await patchProduct(w.tok.masterA, "active");
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(await productStatus(), "active");
  const r = await search(w.tok.subA);
  assert.equal(r.status, 200);
  const hit = (r.body?.offers ?? []).filter((o: any) => o.productId === w.productId);
  assert.equal(hit.length, 1, "the activated product is on sale");
  assert.equal(hit[0].vehicleType, "VIP Van");

  const audit = (await pool.query(`SELECT action, entity_type, entity_id, agency_id, target_agency_id, before, after
    FROM audit_logs WHERE action = 'transfer_contract.status_changed' AND entity_id = $1`, [w.contractId])).rows[0];
  assert.ok(audit, "the publish writes an audit row");
  assert.equal(audit.entity_type, "transfer_contract");
  assert.equal(audit.agency_id, w.dmcA);
  assert.equal(audit.target_agency_id, w.dmcA);
  assert.equal(audit.before?.status, "draft");
  assert.equal(audit.after?.status, "active");
});

test("S1-254t-b withdrawing a product empties the search and refuses an older quote, the existing booking stays", async () => {
  await setStatus("transfer_contracts", w.contractId, "active");
  await setStatus("transfer_products", w.productId, "active");
  const before = await search(w.tok.subA);
  const offer = (before.body?.offers ?? []).filter((o: any) => o.productId === w.productId)[0];
  assert.ok(offer?.quoteId, "a published product gives a quote");
  const first = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: offer.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(first.status, 201, JSON.stringify(first.body));

  const p = await patchProduct(w.tok.masterA, "inactive");
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(await productStatus(), "inactive");
  const after = await search(w.tok.subA);
  assert.equal((after.body?.offers ?? []).filter((o: any) => o.productId === w.productId).length, 0,
    "an inactive product is not on sale");

  const refused = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: offer.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal(refused.body?.error, "PRODUCT_NOT_AVAILABLE");

  assert.equal(await count("SELECT count(*) AS n FROM bookings WHERE kind = 'transfer'"), 1,
    "the booking made before the withdrawal is untouched");
  const kept = (await pool.query("SELECT status FROM bookings WHERE booking_no = $1", [first.body.bookingNo])).rows[0];
  assert.equal(kept.status, "pending");
});

test("S1-254t-b2 withdrawing the contract takes every product off sale and refuses an older quote", async () => {
  await setStatus("transfer_contracts", w.contractId, "active");
  await setStatus("transfer_products", w.productId, "active");
  const before = await search(w.tok.subA);
  const offer = (before.body?.offers ?? [])[0];
  assert.ok(offer?.quoteId);

  const c = await patchContract(w.tok.masterA, "inactive");
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(await contractStatus(), "inactive");
  assert.equal((await search(w.tok.subA)).body?.offers?.length ?? 0, 0);

  const refused = await call("POST", "/api/transfer/bookings", w.tok.subA,
    { quoteId: offer.quoteId, pax: { adults: 2, children: 0, infants: 0 } }, { "Idempotency-Key": randomUUID() });
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.equal(refused.body?.error, "PRODUCT_NOT_AVAILABLE");
});

test("S1-254t-c another operator cannot publish or withdraw the contract and gets the missing-contract 404", async () => {
  const r = await patchContract(w.tok.masterB, "active");
  assert.equal(r.status, 404, JSON.stringify(r.body));
  assert.equal(r.body?.error, "TRANSFER_CONTRACT_NOT_FOUND");
  assert.equal(await contractStatus(), "draft");
  const p = await patchProduct(w.tok.masterB, "active");
  assert.equal(p.status, 404, JSON.stringify(p.body));
  assert.equal(await productStatus(), "draft");
});

test("S1-254t-d a sub-agency cannot publish a contract", async () => {
  const r = await patchContract(w.tok.subA, "active");
  assert.equal(r.status, 403, JSON.stringify(r.body));
  assert.equal(await contractStatus(), "draft");
  const p = await patchProduct(w.tok.subA, "active");
  assert.equal(p.status, 403, JSON.stringify(p.body));
  assert.equal(await productStatus(), "draft");
});

test("S1-254t-e an empty contract cannot be activated", async () => {
  const r = await patchContract(w.tok.masterA, "active", w.emptyContractId);
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body?.error, "TRANSFER_CONTRACT_EMPTY");
  assert.equal(await contractStatus(w.emptyContractId), "draft");
});

test("S1-254t-f only draft->active, active->inactive and inactive->active are allowed", async () => {
  const fromDraft = await patchContract(w.tok.masterA, "inactive");
  assert.equal(fromDraft.status, 409, JSON.stringify(fromDraft.body));
  assert.equal(fromDraft.body?.error, "INVALID_TRANSITION");

  assert.equal((await patchContract(w.tok.masterA, "active")).status, 200);
  const againActive = await patchContract(w.tok.masterA, "active");
  assert.equal(againActive.status, 409, JSON.stringify(againActive.body));
  assert.equal(againActive.body?.error, "INVALID_TRANSITION");

  assert.equal((await patchContract(w.tok.masterA, "inactive")).status, 200);
  assert.equal((await patchContract(w.tok.masterA, "active")).status, 200);
  assert.equal(await contractStatus(), "active");
});
