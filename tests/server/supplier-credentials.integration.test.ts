// S4-010a (#571 step 2) — supplier credentials are encrypted at rest, never in logs, API responses or
// error bodies. Tests first: the store (server/suppliers/credentials.ts) and the operator route
// (server/suppliers/credential-routes.ts) land in step 3.
//
// Contract the implementation must satisfy:
//   table  supplier_credentials(supplier text PRIMARY KEY, credentials_enc text NOT NULL, updated_at)
//          No plaintext column exists: the only value column is credentials_enc.
//   store  saveSupplierCredentials(db, supplier, { apiKey, secret }) -> { supplier, configured, updatedAt }
//          loadSupplierCredentials(db, supplier) -> { apiKey, secret } | null  (throws on corrupt input)
//          readSupplierCredentialInfo(db, supplier) -> { supplier, configured, updatedAt }
//   route  GET|PUT /api/operator/suppliers/:supplier/credentials, system_admin only (404 for anyone else)
//          PUT body { apiKey, secret }; nothing is ever echoed back.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "supplier-credentials-integration-secret";
// 32 bytes, base64: the key the credential store must use. Never a real key.
process.env.SUPPLIER_SECRET_KEY = Buffer.alloc(32, 11).toString("base64");

const API_KEY = "hb-test-key-S4-010a-9f3c";
const SECRET = "hb-test-secret-S4-010a-2b71";
const SUPPLIER = "hotelbeds";
const PATH = "/api/operator/suppliers/" + SUPPLIER + "/credentials";

type Info = { supplier: string; configured: boolean; updatedAt: string | null };
type Credentials = {
  saveSupplierCredentials(db: any, supplier: string, input: { apiKey: string; secret: string }): Promise<Info>;
  loadSupplierCredentials(db: any, supplier: string): Promise<{ apiKey: string; secret: string } | null>;
  readSupplierCredentialInfo(db: any, supplier: string): Promise<Info>;
};
let mod: Credentials | null = null;
let db: Pool, server: any, base: string;
let operator: string, backOffice: string, agency: string;

const call = async (method: string, token: string | null, path: string, body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-requested-with": "bed4book",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await r.text();
  const json = (r.headers.get("content-type") || "").includes("json");
  return { status: r.status, raw, body: json && raw ? JSON.parse(raw) : null };
};

const row = async () =>
  (await db.query("SELECT * FROM supplier_credentials WHERE supplier = $1", [SUPPLIER])).rows[0];

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
  // Module may not exist yet (tests first): every test then fails with a clear message.
  try {
    mod = (await import("../../server/suppliers/credentials")) as Credentials;
  } catch {
    mod = null;
  }
});

after(async () => {
  if (skip) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  // The table arrives with step 3; keep it empty so counts stay deterministic.
  await db.query(
    "DO $$ BEGIN IF to_regclass('public.supplier_credentials') IS NOT NULL THEN EXECUTE 'TRUNCATE supplier_credentials'; END IF; END $$",
  );
  await db.query("TRUNCATE audit_logs, agencies, users CASCADE");
  const operatorId = randomUUID(), backOfficeId = randomUUID(), agencyId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Master','master')", [agencyId]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [operatorId, operatorId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','back_office',NULL)", [backOfficeId, backOfficeId + "@test.local"]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)", [agencyId, agencyId + "@test.local", agencyId]);
  const secret = process.env.SESSION_SECRET!;
  operator = issueSession({ sub: operatorId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  backOffice = issueSession({ sub: backOfficeId, role: "back_office", agencyId: null, ver: 0 }, secret);
  agency = issueSession({ sub: agencyId, role: "master_agency", agencyId, ver: 0 }, secret);
});

test("S4-010a-1 credentials are stored as ciphertext in a table with no plaintext column", { skip }, async () => {
  assert.ok(mod, "server/suppliers/credentials.ts must exist");
  const info = await mod.saveSupplierCredentials(db, SUPPLIER, { apiKey: API_KEY, secret: SECRET });
  assert.deepEqual(info, { supplier: SUPPLIER, configured: true, updatedAt: info.updatedAt });
  assert.ok(info.updatedAt && !Number.isNaN(Date.parse(info.updatedAt)));

  const stored = await row();
  assert.ok(stored, "a supplier_credentials row exists");
  assert.ok(!JSON.stringify({ ...stored, id: undefined }).includes(API_KEY), "the api key is not stored in the clear");
  assert.ok(!JSON.stringify({ ...stored, id: undefined }).includes(SECRET), "the secret is not stored in the clear");
  assert.ok(
    !Buffer.from(String(stored.credentials_enc), "base64").toString("utf8").includes(SECRET),
    "the ciphertext does not decode to the secret",
  );

  const columns = (
    await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='supplier_credentials'",
    )
  ).rows.map((r: any) => String(r.column_name)).sort();
  assert.deepEqual(columns, ["credentials_enc", "supplier", "updated_at"], "no plaintext credential column exists");

  const loaded = await mod.loadSupplierCredentials(db, SUPPLIER);
  assert.deepEqual(loaded, { apiKey: API_KEY, secret: SECRET }, "the stored credentials decrypt to the input");
});

test("S4-010a-2 the operator route is write-only: neither PUT nor GET returns the values", { skip }, async () => {
  assert.ok(mod, "server/suppliers/credentials.ts must exist");
  const put = await call("PUT", operator, PATH, { apiKey: API_KEY, secret: SECRET });
  assert.equal(put.status, 200, `PUT failed: ${put.raw}`);
  assert.equal(put.body.supplier, SUPPLIER);
  assert.equal(put.body.configured, true);
  assert.ok(!put.raw.includes(API_KEY) && !put.raw.includes(SECRET), "PUT echoes no credential value");

  const get = await call("GET", operator, PATH);
  assert.equal(get.status, 200, `GET failed: ${get.raw}`);
  assert.equal(get.body.supplier, SUPPLIER);
  assert.equal(get.body.configured, true);
  assert.ok(get.body.updatedAt, "GET returns the update time, not the value");
  assert.ok(!get.raw.includes(API_KEY) && !get.raw.includes(SECRET), "GET returns no credential value");

  const stored = await row();
  assert.ok(stored, "the route really stored the credentials");
  assert.ok(!JSON.stringify(stored).includes(API_KEY) && !JSON.stringify(stored).includes(SECRET));

  const audits = JSON.stringify((await db.query("SELECT before, after FROM audit_logs")).rows);
  assert.ok(!audits.includes(API_KEY) && !audits.includes(SECRET), "audit rows keep no credential value");
});

test("S4-010a-3 an invalid payload is rejected without echoing the value", { skip }, async () => {
  const bad = await call("PUT", operator, PATH, { apiKey: API_KEY, secret: "" });
  assert.equal(bad.status, 400, `expected a validation error: ${bad.raw}`);
  assert.equal(bad.body.error, "VALIDATION_FAILED");
  assert.ok(!bad.raw.includes(API_KEY) && !bad.raw.includes(SECRET), "the error body echoes no credential value");
  assert.equal(await row(), undefined, "nothing is stored on a validation error");
});

test("S4-010a-4 only system_admin sees the credential route; every other role gets 404", { skip }, async () => {
  assert.equal((await call("GET", operator, PATH)).status, 200, "the operator reaches the route");
  const put = await call("PUT", operator, PATH, { apiKey: API_KEY, secret: SECRET });
  assert.equal(put.status, 200, `the operator writes the credentials: ${put.raw}`);
  for (const token of [backOffice, agency]) {
    const get = await call("GET", token, PATH);
    assert.equal(get.status, 404, `GET by non-admin: ${get.raw}`);
    const put = await call("PUT", token, PATH, { apiKey: API_KEY, secret: SECRET });
    assert.equal(put.status, 404, `PUT by non-admin: ${put.raw}`);
  }
});

test("S4-010a-5 a corrupt ciphertext fails closed with an error that carries no secret", { skip }, async () => {
  assert.ok(mod, "server/suppliers/credentials.ts must exist");
  await mod.saveSupplierCredentials(db, SUPPLIER, { apiKey: API_KEY, secret: SECRET });
  await db.query("UPDATE supplier_credentials SET credentials_enc = 'AAAA' WHERE supplier = $1", [SUPPLIER]);
  await assert.rejects(
    () => mod!.loadSupplierCredentials(db, SUPPLIER),
    (error: unknown) => {
      assert.ok(error instanceof Error, "a corrupt ciphertext throws");
      const text = String(error.message);
      assert.ok(!text.includes(API_KEY) && !text.includes(SECRET), "the error message carries no credential value");
      return true;
    },
  );
  const get = await call("GET", operator, PATH);
  assert.ok(!get.raw.includes(API_KEY) && !get.raw.includes(SECRET), "the route reports the failure without the value");
});
