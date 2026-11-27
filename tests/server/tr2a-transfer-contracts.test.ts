// TR2a (S1.23): transfer contract schema + pure rules, tests first.
// Step 1 of #359. These specs fail until migration 098 and the pure modules exist.
// Design: docs/analysis/TR1_transfer_loading.md, build order rows 1-4.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { validateTransferContract } from "../../server/validation";
import { planTransfers, transferRowCount } from "../../server/contract-import/transfer-plan";
import { readTransferGridPreview } from "../../server/contract-import/transfer-reader";
import { transferScope } from "../../server/transfer-scope";

const noDb = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
let pool: any;
before(async () => { if (!noDb) ({ pool } = await import("../../server/db")); });
after(async () => { if (!noDb && pool) await pool.end(); });

// ---------------------------------------------------------------------------------------------
// Schema smoke (TR1 §2.1-2.3). Migration 098 owns these tables and the contract_imports.kind column.
// Every write runs in a transaction that is rolled back, so the suite leaves no rows behind.
// ---------------------------------------------------------------------------------------------
const tableExists = async (name: string) => (await pool.query(
  "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1", [name])).rowCount === 1;

async function inRollback(fn: (c: any) => Promise<void>) {
  const c = await pool.connect();
  try { await c.query("BEGIN"); await fn(c); } finally { await c.query("ROLLBACK"); c.release(); }
}

async function rejectsInRollback(fn: (c: any) => Promise<unknown>, re: RegExp) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await assert.rejects(() => fn(c), re);
  } finally { await c.query("ROLLBACK"); c.release(); }
}

async function seedAgency(c: any) {
  const id = randomUUID();
  await c.query("INSERT INTO agencies(id,name,type) VALUES ($1,'TR Schema DMC','master')", [id]);
  return id;
}

const insertContract = (c: any, owner: string, over: Record<string, unknown> = {}) => {
  const r = { code: "TR1", name: "Schema contract", currency: "EUR", cancellation_type: "no_show", valid_from: "2027-01-01", valid_to: "2027-12-31", ...over };
  return c.query(
    `INSERT INTO transfer_contracts(owner_agency_id,code,name,currency,cancellation_type,valid_from,valid_to)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [owner, r.code, r.name, r.currency, r.cancellation_type, r.valid_from, r.valid_to]);
};

const insertProduct = (c: any, contract: string, over: Record<string, unknown> = {}) => {
  const r = { from_point: "AYT", to_point: "BELEK", vehicle_type: "VIP Van", capacity: 6, price_minor: 4500, valid_from: "2027-01-01", valid_to: "2027-12-31", ...over };
  return c.query(
    `INSERT INTO transfer_products(transfer_contract_id,from_point,to_point,vehicle_type,capacity,price_minor,valid_from,valid_to)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [contract, r.from_point, r.to_point, r.vehicle_type, r.capacity, r.price_minor, r.valid_from, r.valid_to]);
};

test("TR2a schema: transfer_contracts, transfer_products and contract_imports.kind exist", { skip: noDb }, async () => {
  assert.equal(await tableExists("transfer_contracts"), true, "migration 098 creates transfer_contracts");
  assert.equal(await tableExists("transfer_products"), true, "migration 098 creates transfer_products");
  const kind = await pool.query(
    "SELECT column_default FROM information_schema.columns WHERE table_name='contract_imports' AND column_name='kind'");
  assert.equal(kind.rowCount, 1, "contract_imports gains a kind column");
  assert.match(String(kind.rows[0].column_default), /'hotel'/, "kind defaults to hotel for existing rows");
});

test("TR2a schema: the three cancellation values and the three status values are CHECK-guarded", { skip: noDb }, async () => {
  for (const value of ["no_show", "cancellable", "partially_cancellable"])
    await inRollback(async c => { const owner = await seedAgency(c); await insertContract(c, owner, { cancellation_type: value }); });
  for (const value of ["draft", "active", "inactive"])
    await inRollback(async c => { const owner = await seedAgency(c); const id = (await insertContract(c, owner)).rows[0].id;
      await c.query("UPDATE transfer_contracts SET status=$2 WHERE id=$1", [id, value]); });

  await rejectsInRollback(async c => { const owner = await seedAgency(c); await insertContract(c, owner, { cancellation_type: "flexible" }); }, /cancellation_type|check constraint/i);
  await rejectsInRollback(async c => { const owner = await seedAgency(c); const id = (await insertContract(c, owner)).rows[0].id;
    await c.query("UPDATE transfer_contracts SET status='published' WHERE id=$1", [id]); }, /status|check constraint/i);
  await rejectsInRollback(async c => { const owner = await seedAgency(c); await insertContract(c, owner, { code: "bad code!" }); }, /code|check constraint/i);
  await rejectsInRollback(async c => { const owner = await seedAgency(c); await insertContract(c, owner, { valid_from: "2027-12-31", valid_to: "2027-01-01" }); }, /check constraint/i);
});

test("TR2a schema: product capacity, price and validity CHECKs reject bad rows", { skip: noDb }, async () => {
  await rejectsInRollback(async c => { const owner = await seedAgency(c); const id = (await insertContract(c, owner)).rows[0].id;
    await insertProduct(c, id, { capacity: 0 }); }, /capacity|check constraint/i);
  await rejectsInRollback(async c => { const owner = await seedAgency(c); const id = (await insertContract(c, owner)).rows[0].id;
    await insertProduct(c, id, { capacity: 101 }); }, /capacity|check constraint/i);
  await rejectsInRollback(async c => { const owner = await seedAgency(c); const id = (await insertContract(c, owner)).rows[0].id;
    await insertProduct(c, id, { price_minor: -1 }); }, /price_minor|check constraint/i);
  await rejectsInRollback(async c => { const owner = await seedAgency(c); const id = (await insertContract(c, owner)).rows[0].id;
    await insertProduct(c, id, { valid_from: "2027-12-31", valid_to: "2027-01-01" }); }, /check constraint/i);
  await inRollback(async c => { const owner = await seedAgency(c); const id = (await insertContract(c, owner)).rows[0].id;
    await insertProduct(c, id, { capacity: 1, price_minor: 0 }); });
});

test("TR2a schema: unique keys cover (owner, code) and (contract, route, vehicle, valid_from)", { skip: noDb }, async () => {
  await rejectsInRollback(async c => {
    const owner = await seedAgency(c);
    await insertContract(c, owner, { code: "DUP" });
    await insertContract(c, owner, { code: "DUP" });
  }, /duplicate key|unique/i);
  await inRollback(async c => {
    const owner = await seedAgency(c);
    const other = randomUUID();
    await c.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Other DMC','master')", [other]);
    await insertContract(c, owner, { code: "SAME" });
    await insertContract(c, other, { code: "SAME" });
  });
  await rejectsInRollback(async c => {
    const owner = await seedAgency(c);
    const id = (await insertContract(c, owner)).rows[0].id;
    await insertProduct(c, id);
    await insertProduct(c, id);
  }, /duplicate key|unique/i);
  await inRollback(async c => {
    const owner = await seedAgency(c);
    const id = (await insertContract(c, owner)).rows[0].id;
    await insertProduct(c, id, { valid_from: "2027-01-01" });
    await insertProduct(c, id, { valid_from: "2027-06-01", valid_to: "2027-08-31" });
  });
});

test("TR2a schema: contract_imports.kind keeps hotel and transfer files independent in the confirmed index", { skip: noDb }, async () => {
  const sha = "a".repeat(64);
  await rejectsInRollback(async c => {
    const owner = await seedAgency(c);
    const user = randomUUID();
    await c.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,'schema-tr@test.local','x','system_admin')", [user]);
    await c.query(`INSERT INTO contract_imports(owner_agency_id,uploaded_by,file_sha256,status,preview,kind)
                   VALUES ($1,$2,$3,'confirmed','{}','hotel')`, [owner, user, sha]);
    await c.query(`INSERT INTO contract_imports(owner_agency_id,uploaded_by,file_sha256,status,preview,kind)
                   VALUES ($1,$2,$3,'confirmed','{}','transfer')`, [owner, user, sha]);
    await c.query(`INSERT INTO contract_imports(owner_agency_id,uploaded_by,file_sha256,status,preview,kind)
                   VALUES ($1,$2,$3,'confirmed','{}','hotel')`, [owner, user, sha]);
  }, /duplicate key|unique/i);
  await rejectsInRollback(async c => {
    const owner = await seedAgency(c);
    const user = randomUUID();
    await c.query("INSERT INTO users(id,email,password_hash,role) VALUES ($1,'schema-tr2@test.local','x','system_admin')", [user]);
    await c.query(`INSERT INTO contract_imports(owner_agency_id,uploaded_by,file_sha256,status,preview,kind)
                   VALUES ($1,$2,$3,'confirmed','{}','tour')`, [owner, user, sha]);
  }, /kind|check constraint/i);
});

// ---------------------------------------------------------------------------------------------
// S1-200 a-f: pure validator for form entry. On invalid input it returns null and fills errors,
// so a route can answer 400 before any INSERT. No DB.
// ---------------------------------------------------------------------------------------------
const validBody = () => ({
  code: "TR-2027",
  name: "Antalya Airport transfers",
  currency: "EUR",
  cancellationType: "no_show",
  validFrom: "2027-01-01",
  validTo: "2027-12-31",
  products: [
    { from: "AYT", to: "BELEK", vehicleType: "VIP Van", capacity: 6, priceMinor: 4500, validFrom: "2027-01-01", validTo: "2027-12-31" },
    { from: "AYT", to: "KEMER", vehicleType: "Sedan", capacity: 3, priceMinor: 3000, validFrom: "2027-01-01", validTo: "2027-12-31" }
  ]
});

test("S1-200 a valid transfer contract body is accepted and normalised for write", () => {
  const errors: Record<string, string> = {};
  const out = validateTransferContract(validBody(), errors, ["EUR", "USD", "TRY"]);
  assert.deepEqual(errors, {});
  assert.ok(out, "a valid body returns a value the route may write");
  assert.equal(out!.code, "TR-2027");
  assert.equal(out!.cancellationType, "no_show");
  assert.equal(out!.products.length, 2);
  assert.equal(out!.products[0]!.priceBasis, "per_vehicle", "the demo and spec only sell per vehicle");
  assert.deepEqual(out!.cancellationPolicy, {}, "no policy body stores an empty object, not a default");
});

test("S1-200 b a missing code, name or currency is an error and nothing is returned", () => {
  for (const field of ["code", "name", "currency"] as const) {
    const body = validBody() as any;
    delete body[field];
    const errors: Record<string, string> = {};
    assert.equal(validateTransferContract(body, errors, ["EUR"]), null, field + " removed");
    assert.equal(errors[field], "REQUIRED", field + " names the field");
  }
  const errors: Record<string, string> = {};
  assert.equal(validateTransferContract({ ...validBody(), currency: "CHF" }, errors, ["EUR"]), null);
  assert.equal(errors.currency, "UNKNOWN_CURRENCY", "currency must be an available row, not free text");
});

test("S1-200 c a cancellation type outside the three spec values is rejected", () => {
  for (const value of ["flexible", "NO_SHOW", ""]) {
    const errors: Record<string, string> = {};
    assert.equal(validateTransferContract({ ...validBody(), cancellationType: value }, errors, ["EUR"]), null, value);
    assert.ok(errors.cancellationType, "cancellationType is named for " + JSON.stringify(value));
  }
});

test("S1-200 d every product is validated: route text, capacity bounds and a non-negative price", () => {
  const cases: [string, Record<string, unknown>][] = [
    ["products[0].from", { from: "" }],
    ["products[0].to", { to: "   " }],
    ["products[0].vehicleType", { vehicleType: "" }],
    ["products[0].capacity", { capacity: 0 }],
    ["products[0].capacity", { capacity: 101 }],
    ["products[0].priceMinor", { priceMinor: -1 }]
  ];
  for (const [key, over] of cases) {
    const body = validBody();
    body.products[0] = { ...body.products[0]!, ...over } as any;
    const errors: Record<string, string> = {};
    assert.equal(validateTransferContract(body, errors, ["EUR"]), null, key);
    assert.ok(errors[key], key + " is named");
  }
  const errors: Record<string, string> = {};
  assert.equal(validateTransferContract({ ...validBody(), products: [] }, errors, ["EUR"]), null);
  assert.equal(errors.products, "AT_LEAST_ONE_PRODUCT");
});

test("S1-200 e product validity windows must be real dates and never end before they start", () => {
  const bad = validBody();
  bad.products[0] = { ...bad.products[0]!, validFrom: "2027-05-01", validTo: "2027-04-01" };
  const errors: Record<string, string> = {};
  assert.equal(validateTransferContract(bad, errors, ["EUR"]), null);
  assert.ok(errors["products[0].validTo"], "the end date carries the order error");

  const impossible = validBody();
  impossible.products[0] = { ...impossible.products[0]!, validFrom: "2027-02-30" };
  const dateErrors: Record<string, string> = {};
  assert.equal(validateTransferContract(impossible, dateErrors, ["EUR"]), null);
  assert.ok(dateErrors["products[0].validFrom"], "2027-02-30 is not a calendar date");
});

test("S1-200 e a missing product validity date is an error; no product is dropped", () => {
  for (const field of ["validFrom", "validTo"] as const) {
    const body = validBody() as any;
    delete body.products[0][field];
    const errors: Record<string, string> = {};
    assert.equal(validateTransferContract(body, errors, ["EUR"]), null, field + " missing");
    assert.equal(errors["products[0]." + field], "REQUIRED_VALID_DATE", field + " is required");
  }
  const all = validBody();
  all.products = all.products.map(({ validFrom, validTo, ...rest }) => rest) as any;
  const errors: Record<string, string> = {};
  assert.equal(validateTransferContract(all, errors, ["EUR"]), null, "no product may be silently removed");
  assert.equal(errors["products[1].validFrom"], "REQUIRED_VALID_DATE");
});

test("S1-200 f the contract envelope follows the same validity rule", () => {
  const errors: Record<string, string> = {};
  assert.equal(validateTransferContract({ ...validBody(), validFrom: "2027-12-31", validTo: "2027-01-01" }, errors, ["EUR"]), null);
  assert.ok(errors.validTo, "the contract end date carries the order error");
  const dateErrors: Record<string, string> = {};
  assert.equal(validateTransferContract({ ...validBody(), validFrom: "2027-13-01" }, dateErrors, ["EUR"]), null);
  assert.ok(dateErrors.validFrom, "2027-13-01 is not a calendar date");
});

// ---------------------------------------------------------------------------------------------
// S1-202 c-f: cancellation policy. S1-202 makes the policy the uploader's choice, but a policy the
// cancel SQL cannot read must be refused at upload: a typo would otherwise silently mean "free cancel".
// ---------------------------------------------------------------------------------------------
const withPolicy = (cancellationType: string, cancellationPolicy: unknown) => ({
  ...validBody(), cancellationType, cancellationPolicy
});

test("S1-202 c a no_show contract may leave the policy empty; a non-object policy is refused", () => {
  const errors: Record<string, string> = {};
  assert.ok(validateTransferContract(withPolicy("no_show", {}), errors, ["EUR"]), "an empty policy fits no_show");
  assert.deepEqual(errors, {});
  const absent: any = withPolicy("no_show", undefined);
  delete absent.cancellationPolicy;
  const noField: Record<string, string> = {};
  assert.ok(validateTransferContract(absent, noField, ["EUR"]), "an absent policy is an empty policy");
  assert.deepEqual(noField, {});
  const list: Record<string, string> = {};
  assert.equal(validateTransferContract(withPolicy("no_show", []), list, ["EUR"]), null);
  assert.equal(list.cancellationPolicy, "REQUIRED_OBJECT", "an array is not a policy object");
});

test("S1-202 d cancellable and partially_cancellable name every missing policy field and accept a zero free window", () => {
  for (const type of ["cancellable", "partially_cancellable"]) {
    const errors: Record<string, string> = {};
    assert.equal(validateTransferContract(withPolicy(type, {}), errors, ["EUR"]), null, type + ": an empty policy is refused");
    for (const field of ["freeUntilDays", "penaltyType", "penaltyValue"])
      assert.ok(errors["cancellationPolicy." + field], type + " names cancellationPolicy." + field);
    const zero: Record<string, string> = {};
    assert.ok(validateTransferContract(withPolicy(type, { freeUntilDays: 0, penaltyType: "nights", penaltyValue: 1 }), zero, ["EUR"]),
      "0 free days and a 1-night penalty are valid");
    assert.deepEqual(zero, {});
  }
});

test("S1-202 e each policy field is bound: free window integer >= 0, penalty type in the two SQL values, value > 0", () => {
  const cases: [string, Record<string, unknown>][] = [
    ["cancellationPolicy.freeUntilDays", { freeUntilDays: -1, penaltyType: "percent", penaltyValue: 10 }],
    ["cancellationPolicy.freeUntilDays", { freeUntilDays: 1.5, penaltyType: "percent", penaltyValue: 10 }],
    ["cancellationPolicy.penaltyType", { freeUntilDays: 2, penaltyType: "percentage", penaltyValue: 10 }],
    ["cancellationPolicy.penaltyValue", { freeUntilDays: 2, penaltyType: "percent", penaltyValue: 0 }],
    ["cancellationPolicy.penaltyValue", { freeUntilDays: 2, penaltyType: "percent", penaltyValue: 101 }],
    ["cancellationPolicy.penaltyValue", { freeUntilDays: 2, penaltyType: "nights", penaltyValue: 0 }]
  ];
  for (const [field, policy] of cases) {
    const errors: Record<string, string> = {};
    assert.equal(validateTransferContract(withPolicy("cancellable", policy), errors, ["EUR"]), null, JSON.stringify(policy));
    assert.ok(errors[field], field + " is named for " + JSON.stringify(policy));
  }
  const full: Record<string, string> = {};
  assert.ok(validateTransferContract(withPolicy("cancellable", { freeUntilDays: 7, penaltyType: "percent", penaltyValue: 100 }), full, ["EUR"]),
    "a 100 percent penalty and a 7 day window are valid");
  assert.deepEqual(full, {});
  const nights: Record<string, string> = {};
  assert.ok(validateTransferContract(withPolicy("partially_cancellable", { freeUntilDays: 7, penaltyType: "nights", penaltyValue: 60 }), nights, ["EUR"]),
    "the 100 cap applies to percent only");
  assert.deepEqual(nights, {});
});

test("S1-202 f a key the cancel SQL does not read is a field error, so no typo policy is stored", () => {
  const errors: Record<string, string> = {};
  const policy = { freeUntilDays: 3, penaltyType: "percent", penaltyValue: 40, penaltyPercent: 40 };
  assert.equal(validateTransferContract(withPolicy("cancellable", policy), errors, ["EUR"]), null);
  assert.ok(errors["cancellationPolicy.penaltyPercent"], "the typo key is named");
  assert.equal(errors["cancellationPolicy.freeUntilDays"], undefined, "the valid keys stay clean");
});

// ---------------------------------------------------------------------------------------------
// S1-201 a, e, f: pure reader/planner. Bad rows are listed in skipped[] and never enter a plan.
// NOTE: the Excel header template is QUESTION 10 (open). These specs feed rows straight to the
// planner and only exercise reader input rejection, so no header shape is invented here.
// ---------------------------------------------------------------------------------------------
const row = (over: Record<string, unknown> = {}) => ({
  from: "AYT", to: "BELEK", vehicle: "VIP Van", capacity: 6, price: 45, currency: "EUR",
  validFrom: "2027-01-01", validTo: "2027-12-31", sheet: "Transfers", row: 2, ...over
});

test("S1-201 a valid route rows load; a bad row is listed in skipped[] and never enters the plan", () => {
  const result = planTransfers([
    row({ row: 2 }),
    row({ row: 3, to: "KEMER", vehicle: "Sedan", capacity: 3, price: 30 }),
    row({ row: 4, to: "SIDE", vehicle: "Minibus", capacity: 12, price: 70 }),
    row({ row: 5, to: "" })
  ]);
  const products = result.contracts.flatMap(c => c.products);
  assert.equal(products.length, 3, "three valid rows become products");
  assert.equal(result.skipped.length, 1, "the bad row is listed");
  assert.equal(result.skipped[0]!.row, 5);
  assert.equal(result.skipped[0]!.sheet, "Transfers");
  assert.ok(result.skipped[0]!.code, "the skipped row carries a reason code");
  assert.equal(products.some(p => p.to === ""), false, "a bad row never enters the plan");
  assert.equal(transferRowCount(result.contracts), 3);
});
test("S1-201 g a price is converted with the currency's own minor units", () => {
  const priceOf = (over: Record<string, unknown>) => planTransfers([row(over)]).contracts[0]?.products[0]?.priceMinor;
  assert.equal(priceOf({ currency: "EUR", price: 45 }), 4500, "EUR has two decimals");
  assert.equal(priceOf({ currency: "JPY", price: 4500 }), 4500, "JPY has no decimals");
  assert.equal(priceOf({ currency: "KWD", price: 12.345 }), 12345, "KWD has three decimals");
});

test("S1-201 h a blank or unparsable price is skipped, never a free product", () => {
  const result = planTransfers([
    row({ row: 2, price: "" }), row({ row: 3, price: "  " }),
    row({ row: 4, price: null }), row({ row: 5, price: "n/a" })
  ]);
  assert.equal(result.contracts.length, 0, "no zero-price product is planned");
  assert.deepEqual(result.skipped.map(s => s.code), ["INVALID_PRICE", "INVALID_PRICE", "INVALID_PRICE", "INVALID_PRICE"]);
});

test("S1-201 i a missing or unsupported currency is skipped instead of assumed EUR", () => {
  const missing = planTransfers([row({ currency: "" }), row({ row: 3, currency: undefined })]);
  assert.equal(missing.contracts.length, 0, "an empty cell must not become a EUR plan");
  assert.deepEqual(missing.skipped.map(s => s.code), ["INVALID_CURRENCY", "INVALID_CURRENCY"]);
  const unknown = planTransfers([row({ currency: "ABC" })]);
  assert.equal(unknown.contracts.length, 0, "a three-letter code outside currencies is not planned");
  assert.equal(unknown.skipped[0]!.code, "INVALID_CURRENCY");
});

test("S1-201 j a price beyond the safe integer range is skipped, not planned", () => {
  const result = planTransfers([row({ currency: "KWD", price: 1e15 })]);
  assert.equal(result.contracts.length, 0, "1e15 KWD is 1e18 fils: more than a bigint column can carry safely");
  assert.equal(result.skipped[0]!.code, "INVALID_PRICE");
});

test("S1-201 k a route name containing the tuple separator is not read as a duplicate", () => {
  const result = planTransfers([row({ from: "AYT|A", to: "B" }), row({ row: 3, from: "AYT", to: "A|B" })]);
  assert.equal(transferRowCount(result.contracts), 2, "both distinct routes stay in the plan");
  assert.deepEqual(result.skipped, []);
});



test("S1-201 e a non-zip upload is rejected as INVALID_XLSX", () => {
  assert.throws(() => readTransferGridPreview(Buffer.from("broken")), /INVALID_XLSX/);
});

test("S1-201 f an empty upload is rejected as FILE_REQUIRED", () => {
  assert.throws(() => readTransferGridPreview(Buffer.alloc(0)), /FILE_REQUIRED/);
});

// ---------------------------------------------------------------------------------------------
// S1-203 a: pure scope gate. Both sources agree in these cases.
// The disagreeing-sources case is QUESTION 11 (open) and is deliberately not asserted.
// ---------------------------------------------------------------------------------------------
test("S1-203 a a DMC whose contract scope has hotel but not transfer fails the gate with 403", () => {
  assert.throws(
    () => transferScope({ contractServices: ["hotel"], dmcContractServices: ["Hotel"] }),
    (e: any) => e?.status === 403 && e?.message === "TRANSFER_SCOPE_MISSING");
  assert.throws(
    () => transferScope({ contractServices: [], dmcContractServices: [] }),
    (e: any) => e?.status === 403 && e?.message === "TRANSFER_SCOPE_MISSING");
});

test("S1-203 a a DMC with transfer scope in both sources passes the gate regardless of case", () => {
  assert.equal(transferScope({ contractServices: ["hotel", "transfer"], dmcContractServices: ["Hotel", "Transfer"] }), true);
  // TBD(Q11): the case where only one source lists transfer is not decided.
});
