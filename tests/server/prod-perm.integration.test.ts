// S1-347 / S1-344 (S1.30 §2b item 4): product writes. The DMC admin and a sub-agency whose parent
// switched can_load_products on may load products, special offers, stop-sales and market rules inside
// their own / parent's scope. Every other sub-agency user gets 403; a foreign record answers 404.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "prod-perm-tests-secret-at-least-32-characters";

let pool: any, server: Server, base: string;
let dmc1: string, dmc2: string, platform: string;
let tokenDmc1: string, tokenDmc2: string;
let tokenSubOff: string, tokenSubOn: string, tokenSubNoParent: string;
let subOffId: string, subOnId: string, subForeignId: string, subNoParentId: string, subNoParentUser: string;
let h1: string, h2: string, hPlatform: string, room1: string, plan1: string, contract1: string;

async function api(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "x-requested-with": "bed4book" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await res.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: res.status, body: parsed };
}

const stopSale = (hotelId: string, token: string, body: Record<string, unknown> = {}) =>
  api("POST", `/api/admin/hotels/${hotelId}/stop-sales`, token,
    { fromDate: "2026-12-01", toDate: "2026-12-02", reason: "maintenance", ...body });
const offer = (hotelId: string, token: string) => api("POST", `/api/admin/hotels/${hotelId}/special-offers`, token, {
  type: "discount", pct: 10, minNights: 1, stayFrom: "2026-12-01", stayTo: "2026-12-31",
  saleFrom: "2026-11-01", saleTo: "2026-11-20", active: true, roomIds: [room1],
});
const rule = (contractId: string, token: string) =>
  api("POST", `/api/admin/contracts/${contractId}/nationality-rules`, token, { ruleType: "exclude", countryCode: "DE" });
const hotel = (name: string, token: string) => api("POST", "/api/admin/hotels", token, { name, location: "Antalya" });
const confirmImport = (importId: string, token: string) =>
  api("POST", `/api/contracts/import/${importId}/confirm`, token, { cancellationPolicy: {}, paymentTerms: {} });
const contract = (hotelId: string, token: string) => api("POST", `/api/admin/hotels/${hotelId}/contracts`, token, {
  code: "C" + Math.random().toString(36).slice(2, 8).toUpperCase(), name: "New Contract", currency: "EUR",
  sellerLegalName: "Seller GmbH",
});
const patchContract = (id: string, token: string) => api("PATCH", `/api/admin/contracts/${id}`, token, { name: "Contract Renamed" });
const movePlan = (id: string, ratePlanId: string, token: string) =>
  api("POST", `/api/admin/contracts/${id}/rate-plans`, token, {
    ratePlanId,
    cancellationPolicy: { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 50, noShowPenaltyType: "nights", noShowPenaltyValue: 1 },
    paymentTerms: { dueDaysBeforeCheckIn: 7 },
  });
const imports = (token: string) => api("GET", "/api/contracts/imports", token);
const hotelsList = (token: string) => api("GET", "/api/admin/hotels", token);
const hotelRead = (id: string, token: string) => api("GET", `/api/admin/hotels/${id}`, token);
const offersList = (hotelId: string, token: string) => api("GET", `/api/admin/hotels/${hotelId}/special-offers`, token);
const calendar = (ratePlanId: string, token: string) => api("GET", `/api/admin/rate-plans/${ratePlanId}/calendar`, token);
const contractsList = (hotelId: string, token: string) => api("GET", `/api/admin/hotels/${hotelId}/contracts`, token);
const contractRead = (id: string, token: string) => api("GET", `/api/admin/contracts/${id}`, token);
const eligibility = (id: string, token: string) => api("GET", `/api/admin/contracts/${id}/eligibility?nationalities=DE`, token);
const publicationAgencies = (ratePlanId: string, token: string) =>
  api("GET", `/api/admin/publication-agencies?ratePlanId=${ratePlanId}`, token);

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
  const { issueSession } = await import("../../server/security");
  await pool.query("TRUNCATE agencies, users, login_attempts CASCADE");
  platform = randomUUID(); dmc1 = randomUUID(); dmc2 = randomUUID();
  const subOff = randomUUID(), subOn = randomUUID(), subForeign = randomUUID();
  subOffId = subOff; subOnId = subOn; subForeignId = subForeign;
  await pool.query("INSERT INTO agencies(id,name,type,is_platform_owner) VALUES($1,'BED4BOOK','master',true)", [platform]);
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'DMC One','master'),($2,'DMC Two','master')", [dmc1, dmc2]);
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id,can_load_products) VALUES
    ($1,'Sub Off','sub',$4,false),($2,'Sub On','sub',$4,true),($3,'Sub Foreign','sub',$5,true)`,
    [subOff, subOn, subForeign, dmc1, dmc2]);
  // S1-347j/k: the flag is on but the parent link is gone; the child id is never a product owner.
  subNoParentId = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,can_load_products) VALUES($1,'Sub No Parent','sub',NULL,true)", [subNoParentId]);
  const mkUser = async (role: string, agencyId: string) => {
    const id = randomUUID();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)",
      [id, id + "@test.local", role, agencyId]);
    return issueSession({ sub: id, role: role as any, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  };
  tokenDmc1 = await mkUser("master_agency", dmc1);
  tokenDmc2 = await mkUser("master_agency", dmc2);
  tokenSubOff = await mkUser("sub_agency", subOff);
  tokenSubOn = await mkUser("sub_agency", subOn);
  tokenSubNoParent = await mkUser("sub_agency", subNoParentId);
  subNoParentUser = (await pool.query("SELECT id FROM users WHERE agency_id = $1", [subNoParentId])).rows[0].id;

  h1 = randomUUID(); h2 = randomUUID(); hPlatform = randomUUID();
  room1 = randomUUID(); plan1 = randomUUID(); contract1 = randomUUID();
  await pool.query(`INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES
    ($1,$4,'Parent DMC Hotel','Antalya','active'),($2,$5,'Foreign DMC Hotel','Bodrum','active'),($3,$6,'BED4BOOK Hotel','Izmir','active')`,
    [h1, h2, hPlatform, dmc1, dmc2, platform]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room1, h1]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'BB','EUR')", [plan1, room1]);
  await pool.query("INSERT INTO hotel_contracts(id,hotel_id,code,name,currency) VALUES($1,$2,'C1','Contract One','EUR')", [contract1, h1]);
});

const count = async (sql: string, params: unknown[]) => Number((await pool.query(sql, params)).rows[0].n);

// ---------------------------------------------------------------- S1-347a
test("S1-347a sub-agency with can_load_products off gets 403 on stop-sale/SPO/import confirm/nationality rule", { skip }, async () => {
  assert.equal((await stopSale(h1, tokenSubOff)).status, 403);
  assert.equal((await offer(h1, tokenSubOff)).status, 403);
  assert.equal((await rule(contract1, tokenSubOff)).status, 403);
  assert.equal((await confirmImport(randomUUID(), tokenSubOff)).status, 403);
  assert.equal((await hotel("Sub Off Hotel", tokenSubOff)).status, 403);
  const contractsBefore = await count("SELECT count(*) AS n FROM hotel_contracts WHERE hotel_id = $1", [h1]);
  assert.equal((await contract(h1, tokenSubOff)).status, 403);
  assert.equal((await patchContract(contract1, tokenSubOff)).status, 403);
  assert.equal((await movePlan(contract1, plan1, tokenSubOff)).status, 403);
  assert.equal((await imports(tokenSubOff)).status, 403);
  assert.equal(await count("SELECT count(*) AS n FROM hotel_contracts WHERE hotel_id = $1", [h1]), contractsBefore);
  assert.equal(await count("SELECT count(*) AS n FROM hotel_stop_sales", []), 0);
  assert.equal(await count("SELECT count(*) AS n FROM special_offers", []), 0);
});

// ---------------------------------------------------------------- S1-347b
test("S1-347b flag on: writes land on the parent DMC's hotel only", { skip }, async () => {
  const ss = await stopSale(h1, tokenSubOn);
  assert.equal(ss.status, 201, JSON.stringify(ss.body));
  const so = await offer(h1, tokenSubOn);
  assert.equal(so.status, 201, JSON.stringify(so.body));
  const nr = await rule(contract1, tokenSubOn);
  assert.equal(nr.status, 201, JSON.stringify(nr.body));
  const h = await hotel("Loaded By Sub", tokenSubOn);
  assert.equal(h.status, 201, JSON.stringify(h.body));

  const owner = (await pool.query("SELECT owner_agency_id FROM hotels WHERE id = $1", [h.body.id])).rows[0];
  assert.equal(owner.owner_agency_id, dmc1, "a sub-agency loads onto its parent DMC, never itself");

  const c = await contract(h1, tokenSubOn);
  assert.equal(c.status, 201, JSON.stringify(c.body));
  assert.equal((await patchContract(contract1, tokenSubOn)).status, 200);
  assert.equal((await movePlan(contract1, plan1, tokenSubOn)).status, 200);
  assert.equal((await imports(tokenSubOn)).status, 200);
  const auditedContract = (await pool.query("SELECT agency_id FROM audit_logs WHERE action = 'contract.created' AND entity_id = $1", [c.body.id])).rows[0];
  assert.equal(auditedContract.agency_id, dmc1, "the contract audit trail is the parent DMC's");
  const audited = (await pool.query("SELECT agency_id FROM audit_logs WHERE action = 'stop_sale.created' AND entity_id = $1", [ss.body.id])).rows[0];
  assert.equal(audited.agency_id, dmc1, "the audit trail is the parent DMC's");
  assert.equal(await count("SELECT count(*) AS n FROM hotel_stop_sales WHERE hotel_id = $1", [h1]), 1);
  assert.equal(await count("SELECT count(*) AS n FROM special_offers WHERE hotel_id = $1", [h1]), 1);
  assert.equal(await count("SELECT count(*) AS n FROM contract_nationality_rules WHERE contract_id = $1", [contract1]), 1);
});

// ---------------------------------------------------------------- S1-347c
test("S1-347c flag on, another DMC's hotel answers 404", { skip }, async () => {
  const foreignContract = randomUUID();
  await pool.query("INSERT INTO hotel_contracts(id,hotel_id,code,name,currency) VALUES($1,$2,'C2','Contract Two','EUR')", [foreignContract, h2]);
  assert.equal((await stopSale(h2, tokenSubOn)).status, 404);
  assert.equal((await offer(h2, tokenSubOn)).status, 404);
  assert.equal((await rule(foreignContract, tokenSubOn)).status, 404);
  const foreignBefore = await count("SELECT count(*) AS n FROM hotel_contracts WHERE hotel_id = $1", [h2]);
  assert.equal((await contract(h2, tokenSubOn)).status, 404);
  assert.equal((await patchContract(foreignContract, tokenSubOn)).status, 404);
  assert.equal(await count("SELECT count(*) AS n FROM hotel_contracts WHERE hotel_id = $1", [h2]), foreignBefore);
  assert.equal(await count("SELECT count(*) AS n FROM hotel_stop_sales WHERE hotel_id = $1", [h2]), 0);
  assert.equal(await count("SELECT count(*) AS n FROM special_offers WHERE hotel_id = $1", [h2]), 0);
  assert.equal(await count("SELECT count(*) AS n FROM contract_nationality_rules WHERE contract_id = $1", [foreignContract]), 0);
});

// ---------------------------------------------------------------- S1-347d
test("S1-347d DMC admin unchanged (regression)", { skip }, async () => {
  assert.equal((await stopSale(h1, tokenDmc1)).status, 201);
  assert.equal((await offer(h1, tokenDmc1)).status, 201);
  assert.equal((await rule(contract1, tokenDmc1)).status, 201);
  assert.equal((await hotel("Loaded By DMC", tokenDmc1)).status, 201);
  assert.equal((await stopSale(h2, tokenDmc1)).status, 404);
  assert.equal((await stopSale(h1, tokenDmc2)).status, 404);
});

// ---------------------------------------------------------------- S1-344a
test("S1-344a flag on cannot touch BED4BOOK-owned hotel", { skip }, async () => {
  assert.equal((await stopSale(hPlatform, tokenSubOn)).status, 404);
  assert.equal((await offer(hPlatform, tokenSubOn)).status, 404);
  const platformBefore = await count("SELECT count(*) AS n FROM hotel_contracts WHERE hotel_id = $1", [hPlatform]);
  assert.equal((await contract(hPlatform, tokenSubOn)).status, 404);
  assert.equal(await count("SELECT count(*) AS n FROM hotel_stop_sales WHERE hotel_id = $1", [hPlatform]), 0);
  assert.equal(await count("SELECT count(*) AS n FROM hotel_contracts WHERE hotel_id = $1", [hPlatform]), platformBefore);
});

// ---------------------------------------------------------------- S1-347e
test("S1-347e flag on: sub-agency reads what it loaded on the parent DMC", { skip }, async () => {
  const loaded = await hotel("Loaded For Read", tokenSubOn);
  assert.equal(loaded.status, 201, JSON.stringify(loaded.body));

  const list = await hotelsList(tokenSubOn);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.deepEqual(list.body.items.map((row: any) => row.id).sort(), [h1, loaded.body.id].sort(),
    "the list is the parent DMC's scope only");

  assert.equal((await hotelRead(h1, tokenSubOn)).status, 200, "parent DMC hotel detail");
  assert.equal((await hotelRead(loaded.body.id, tokenSubOn)).status, 200, "the hotel the sub-agency loaded");
  assert.equal((await offersList(h1, tokenSubOn)).status, 200);
  assert.equal((await calendar(plan1, tokenSubOn)).status, 200);
  assert.equal((await contractsList(h1, tokenSubOn)).status, 200);
  assert.equal((await contractRead(contract1, tokenSubOn)).status, 200);
  assert.equal((await eligibility(contract1, tokenSubOn)).status, 200);
});

// ---------------------------------------------------------------- S1-347f
test("S1-347f flag off still answers 403 on every product read", { skip }, async () => {
  assert.equal((await hotelsList(tokenSubOff)).status, 403);
  assert.equal((await hotelRead(h1, tokenSubOff)).status, 403);
  assert.equal((await offersList(h1, tokenSubOff)).status, 403);
  assert.equal((await calendar(plan1, tokenSubOff)).status, 403);
  assert.equal((await contractsList(h1, tokenSubOff)).status, 403);
  assert.equal((await contractRead(contract1, tokenSubOff)).status, 403);
  assert.equal((await eligibility(contract1, tokenSubOff)).status, 403);
});

// ---------------------------------------------------------------- S1-347g
test("S1-347g flag on: foreign and BED4BOOK-owned records answer 404 on read", { skip }, async () => {
  const foreignContract = randomUUID(), platformContract = randomUUID();
  const plan2 = randomUUID(), planPlatform = randomUUID();
  const room2 = randomUUID(), roomPlatform = randomUUID();
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0),($3,$4,'Standard',2,0)",
    [room2, h2, roomPlatform, hPlatform]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'BB','EUR'),($3,$4,'BB','EUR')",
    [plan2, room2, planPlatform, roomPlatform]);
  await pool.query("INSERT INTO hotel_contracts(id,hotel_id,code,name,currency) VALUES($1,$2,'C2','Foreign Contract','EUR'),($3,$4,'C3','Platform Contract','EUR')",
    [foreignContract, h2, platformContract, hPlatform]);

  assert.equal((await hotelRead(h2, tokenSubOn)).status, 404);
  assert.equal((await hotelRead(hPlatform, tokenSubOn)).status, 404);
  assert.equal((await offersList(h2, tokenSubOn)).status, 404);
  assert.equal((await offersList(hPlatform, tokenSubOn)).status, 404);
  assert.equal((await calendar(plan2, tokenSubOn)).status, 404);
  assert.equal((await calendar(planPlatform, tokenSubOn)).status, 404);
  assert.equal((await contractsList(h2, tokenSubOn)).status, 404);
  assert.equal((await contractsList(hPlatform, tokenSubOn)).status, 404);
  assert.equal((await contractRead(foreignContract, tokenSubOn)).status, 404);
  assert.equal((await contractRead(platformContract, tokenSubOn)).status, 404);
  assert.equal((await eligibility(foreignContract, tokenSubOn)).status, 404);
});
// ---------------------------------------------------------------- S1-347j
test("S1-347j revoked flag between guard and owner lookup → 403, no row under the child or the parent", { skip }, async () => {
  const { uploadOwnerAgencyId } = await import("../../server/admin-routes");
  // The guard already resolved and cached the parent; the flag is revoked before the owner lookup runs.
  const stale = { auth: { sub: subNoParentUser, role: "sub_agency", agencyId: subOnId }, productOwnerAgencyId: dmc1 } as any;
  await pool.query("UPDATE agencies SET can_load_products = false WHERE id = $1", [subOnId]);
  await assert.rejects(uploadOwnerAgencyId(stale),
    (e: any) => e.status === 403 && e.message === "PRODUCT_LOAD_REVOKED");

  const loaded = await hotel("Revoked Sub Hotel", tokenSubOn);
  assert.equal(loaded.status, 403, JSON.stringify(loaded.body));
  assert.equal(await count("SELECT count(*) AS n FROM hotels WHERE name = 'Revoked Sub Hotel' AND owner_agency_id = $1", [subOnId]), 0);
  assert.equal(await count("SELECT count(*) AS n FROM hotels WHERE name = 'Revoked Sub Hotel' AND owner_agency_id = $1", [dmc1]), 0);
  assert.equal((await confirmImport(randomUUID(), tokenSubOn)).status, 403);
});

// ---------------------------------------------------------------- S1-347k
test("S1-347k a sub-agency with no parent is denied on import list/confirm, never scoped to the child id", { skip }, async () => {
  const { uploadOwnerAgencyId } = await import("../../server/admin-routes");
  const importId = randomUUID();
  await pool.query(`INSERT INTO contract_imports(id, owner_agency_id, uploaded_by, file_name, file_sha256, preview)
    VALUES($1,$2,$3,'orphan.xlsx',repeat('a',64),'{"plans":[],"skipped":[],"readerWarnings":[]}'::jsonb)`,
    [importId, subNoParentId, subNoParentUser]);
  await assert.rejects(uploadOwnerAgencyId({ auth: { sub: subNoParentUser, role: "sub_agency", agencyId: subNoParentId } } as any),
    (e: any) => e.status === 403 && e.message === "PRODUCT_LOAD_REVOKED");

  const list = await imports(tokenSubNoParent);
  assert.equal(list.status, 403, JSON.stringify(list.body));
  assert.equal((await confirmImport(importId, tokenSubNoParent)).status, 403);
  const row = (await pool.query("SELECT status, owner_agency_id FROM contract_imports WHERE id = $1", [importId])).rows[0];
  assert.equal(row.status, "preview", "confirm must not write");
  assert.equal(row.owner_agency_id, subNoParentId, "the row is never re-homed to another agency");
});

// ---------------------------------------------------------------- S1-347h
test("S1-347h flagged sub lists its publish targets", { skip }, async () => {
  const targets = await publicationAgencies(plan1, tokenSubOn);
  assert.equal(targets.status, 200, JSON.stringify(targets.body));
  assert.deepEqual(targets.body.items.map((row: any) => row.id).sort(), [subOffId, subOnId, platform].sort(),
    "the publish-target list is the parent DMC's own active sub-agencies plus the BED4BOOK market");

  assert.equal((await publicationAgencies(plan1, tokenSubOff)).status, 403,
    "a sub-agency without can_load_products still gets 403");
});

// ---------------------------------------------------------------- S1-347i
test("S1-347i inactive or non-master parent grants nothing", { skip }, async () => {
  const { productParentAgencyId } = await import("../../server/admin-routes");
  const subReq = { auth: { role: "sub_agency", agencyId: subOnId } } as any;

  // The parent is active but not a master agency: it is not a valid load target.
  await pool.query("UPDATE agencies SET type = 'sub' WHERE id = $1", [dmc1]);
  assert.equal(await productParentAgencyId(subReq), null, "a non-master parent grants nothing");
  assert.equal((await hotelsList(tokenSubOn)).status, 403, "non-master parent grants no product read");

  // The parent is a master agency but inactive: it is not a valid load target either.
  await pool.query("UPDATE agencies SET type = 'master', active = false WHERE id = $1", [dmc1]);
  assert.equal(await productParentAgencyId(subReq), null, "an inactive parent grants nothing");
  assert.equal((await hotelsList(tokenSubOn)).status, 403, "inactive parent grants no product read");
});

// ---------------------------------------------------------------- S1-347l
test("S1-347l parent revoked between read guard and handler → 403, never a child-scoped read", { skip }, async () => {
  const { productReadScopeAgencyId } = await import("../../server/admin-routes");
  // The read guard resolved and cached the parent; the parent link is gone before the handler's own lookup.
  const stale = { auth: { sub: subNoParentUser, role: "sub_agency", agencyId: subOnId }, productOwnerAgencyId: dmc1 } as any;
  await pool.query("UPDATE agencies SET parent_agency_id = NULL WHERE id = $1", [subOnId]);
  await assert.rejects(productReadScopeAgencyId(stale),
    (e: any) => e.status === 403 && e.message === "PRODUCT_READ_REVOKED");

  // A hotel the sub-agency itself owns must never become the read scope of a revoked sub-agency.
  const childHotel = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Child Owned','Antalya','active')",
    [childHotel, subOnId]);
  await pool.query("UPDATE agencies SET parent_agency_id = $1 WHERE id = $2", [dmc1, subOnId]);

  const original = pool.query.bind(pool);
  let lookups = 0;
  pool.query = async (sql: any, params?: any) => {
    if (typeof sql === "string" && sql.includes("parent_agency_id FROM agencies")) {
      lookups += 1;
      if (lookups === 2) await original("UPDATE agencies SET parent_agency_id = NULL WHERE id = $1", [subOnId]);
    }
    return original(sql, params);
  };
  try {
    const list = await hotelsList(tokenSubOn);
    assert.equal(lookups, 2, "the guard and the handler each look the parent up");
    assert.equal(list.status, 403, JSON.stringify(list.body));
  } finally {
    pool.query = original;
    await pool.query("UPDATE agencies SET parent_agency_id = $1 WHERE id = $2", [dmc1, subOnId]);
  }
});


// ---------------------------------------------------------------- S1-347m
test("S1-347m parent revoked on the handler's second owner lookup → 403/404 on GET /api/admin/contracts/:id, never a child-scoped 200", { skip }, async () => {
  // A contract on a hotel the sub-agency itself owns must never become readable through the child id.
  const childHotel = randomUUID();
  const childContract = randomUUID();
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Sub Owned Contract Hotel','Antalya','active')",
    [childHotel, subOnId]);
  await pool.query("INSERT INTO hotel_contracts(id,hotel_id,code,name,currency) VALUES($1,$2,'CS1','Child Contract','EUR')",
    [childContract, childHotel]);

  const original = pool.query.bind(pool);
  let lookups = 0;
  pool.query = async (sql: any, params?: any) => {
    if (typeof sql === "string" && sql.includes("parent_agency_id FROM agencies")) {
      lookups += 1;
      // guard = 1st; the handler's first owner lookup = 2nd. Revoke before its second lookup.
      if (lookups === 3) await original("UPDATE agencies SET parent_agency_id = NULL WHERE id = $1", [subOnId]);
    }
    return original(sql, params);
  };
  try {
    const res = await contractRead(childContract, tokenSubOn);
    assert.notEqual(res.status, 200, "a revoked sub-agency never reads a child-owned contract: " + JSON.stringify(res.body));
    assert.ok(res.status === 403 || res.status === 404, JSON.stringify(res.body));
    assert.equal(lookups, 2, "the read guard plus exactly one handler owner lookup; the fallback lookup is gone");
  } finally {
    pool.query = original;
    await pool.query("UPDATE agencies SET parent_agency_id = $1 WHERE id = $2", [dmc1, subOnId]);
  }
});

