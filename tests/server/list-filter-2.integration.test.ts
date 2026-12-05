// LIST-FILTER-API-1 step 4: contract import list filters (#1289 cases CI1-CI4).
// Requires DATABASE_URL pointing to a THROWAWAY database (every test truncates).
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const DB_URL = process.env.DATABASE_URL;
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "integration-test-secret-at-least-32-chars";
process.env.NODE_ENV = process.env.NODE_ENV || "test";
if (!DB_URL && process.env.CI) throw new Error("DATABASE_URL is required for integration tests in CI.");
const skip = DB_URL ? false : "DATABASE_URL not set; integration tests skipped locally";

const id = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M1 = id("a", 1), M2 = id("a", 2);
const H1 = id("c", 1), H2 = id("c", 2), H3 = id("c", 3);
const IMP1 = id("e", 1), IMP2 = id("e", 2), IMP3 = id("e", 3), IMPF = id("e", 9);
const sha = (n: number) => String(n).repeat(64);

let server: Server, base = "", pool: any, hashPassword: (p: string) => string;
const tok: Record<string, string> = {};

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json, raw };
}
const list = (path: string, token: string) => call("GET", path, undefined, token);
const names = (r: { body: any }) => r.body.items.map((i: any) => i.file_name).sort();

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (skip) return;
  server.close();
  await pool.end();
});

beforeEach(async () => {
  if (skip) return;
  await pool.query("TRUNCATE agencies, users, hotels, contract_imports, audit_logs CASCADE");
  await pool.query(`INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,'DMC One','master',NULL),($2,'DMC Two','master',NULL)`, [M1, M2]);
  const pw = hashPassword("integration-password-1");
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('dmc1@test.local',$1,'master_agency',$2),('dmc2@test.local',$1,'master_agency',$3)", [pw, M1, M2]);
  await pool.query(`INSERT INTO hotels(id,owner_agency_id,name,location,status,category) VALUES
    ($1,$4,'Hotel One','Antalya','active','5'),($2,$4,'Hotel Two','Bodrum','active','4'),($3,$5,'Hotel Foreign','Antalya','active','4')`,
    [H1, H2, H3, M1, M2]);

  // imp1 + imp3: confirmed, no exceptions. imp2: preview with plan errors (CI4) and an Excel row named Hotel Two (CI3).
  // impF belongs to DMC Two and must never reach dmc1.
  await pool.query(`INSERT INTO contract_imports(id,owner_agency_id,uploaded_by,file_name,file_sha256,status,preview,result,created_at,confirmed_at)
    SELECT $1,$2,u.id,'one.xlsx',$3,'confirmed',
      '{"plans":[{"name":"Hotel One","perRoom":[],"warnings":[],"errors":[]}]}'::jsonb,
      jsonb_build_object('hotels',jsonb_build_array(jsonb_build_object('hotelId',$4::text))),
      '2026-11-10T09:00:00Z','2026-11-10T10:00:00Z' FROM users u WHERE u.agency_id=$2 LIMIT 1`, [IMP1, M1, sha(1), H1]);
  await pool.query(`INSERT INTO contract_imports(id,owner_agency_id,uploaded_by,file_name,file_sha256,status,preview,result,created_at)
    SELECT $1,$2,u.id,'two.xlsx',$3,'preview',
      '{"plans":[{"name":"Hotel Two","perRoom":[],"errors":[{"code":"BAD_PRICE","message":"x"}],"warnings":[]}]}'::jsonb,
      NULL,'2026-11-20T09:00:00Z' FROM users u WHERE u.agency_id=$2 LIMIT 1`, [IMP2, M1, sha(2)]);
  await pool.query(`INSERT INTO contract_imports(id,owner_agency_id,uploaded_by,file_name,file_sha256,status,preview,result,created_at,confirmed_at)
    SELECT $1,$2,u.id,'three.xlsx',$3,'confirmed',
      '{"plans":[{"name":"Hotel One","perRoom":[],"warnings":[],"errors":[]}]}'::jsonb,
      jsonb_build_object('hotels',jsonb_build_array(jsonb_build_object('hotelId',$4::text))),
      '2026-10-15T09:00:00Z','2026-10-15T10:00:00Z' FROM users u WHERE u.agency_id=$2 LIMIT 1`, [IMP3, M1, sha(3), H1]);
  await pool.query(`INSERT INTO contract_imports(id,owner_agency_id,uploaded_by,file_name,file_sha256,status,preview,result,created_at,confirmed_at)
    SELECT $1,$2,u.id,'foreign.xlsx',$3,'confirmed',
      '{"plans":[{"name":"Hotel Foreign","perRoom":[],"warnings":[],"errors":[]}]}'::jsonb,
      jsonb_build_object('hotels',jsonb_build_array(jsonb_build_object('hotelId',$4::text))),
      '2026-11-15T09:00:00Z','2026-11-15T10:00:00Z' FROM users u WHERE u.agency_id=$2 LIMIT 1`, [IMPF, M2, sha(9), H3]);

  for (const name of ["dmc1", "dmc2"]) {
    const r = await call("POST", "/api/auth/login", { email: `${name}@test.local`, password: "integration-password-1" });
    assert.equal(r.status, 200, `login ${name}`);
    tok[name] = r.body.token;
  }
});

test("CI0 import list keeps items and adds the page envelope", { skip }, async () => {
  const r = await list("/api/contracts/imports", tok.dmc1!);
  assert.equal(r.status, 200);
  assert.deepEqual(names(r), ["one.xlsx", "three.xlsx", "two.xlsx"]);
  assert.equal(r.body.total, 3);
  assert.equal(r.body.limit, 100);
  assert.equal(r.body.offset, 0);
  assert.equal(r.body.nextCursor, null);
});

test("CI1 status=confirmed keeps only confirmed imports", { skip }, async () => {
  const r = await list("/api/contracts/imports?status=confirmed", tok.dmc1!);
  assert.equal(r.status, 200);
  assert.deepEqual(names(r), ["one.xlsx", "three.xlsx"]);
  assert.equal(r.body.total, 2);
});

test("CI2 from/to narrows on created_at", { skip }, async () => {
  const r = await list("/api/contracts/imports?from=2026-11-01&to=2026-11-30", tok.dmc1!);
  assert.equal(r.status, 200);
  assert.deepEqual(names(r), ["one.xlsx", "two.xlsx"]);
});

test("CI3 hotelId matches a confirmed hotel and a preview plan by name", { skip }, async () => {
  const confirmed = await list(`/api/contracts/imports?hotelId=${H1}`, tok.dmc1!);
  assert.equal(confirmed.status, 200);
  assert.deepEqual(names(confirmed), ["one.xlsx", "three.xlsx"]);
  const preview = await list(`/api/contracts/imports?hotelId=${H2}`, tok.dmc1!);
  assert.deepEqual(names(preview), ["two.xlsx"]);
  const foreign = await list(`/api/contracts/imports?hotelId=${H3}`, tok.dmc1!);
  assert.equal(foreign.status, 200);
  assert.deepEqual(names(foreign), []);
});

test("CI4 hasExceptions=true reads plan errors; false is the complement", { skip }, async () => {
  const yes = await list("/api/contracts/imports?hasExceptions=true", tok.dmc1!);
  assert.equal(yes.status, 200);
  assert.deepEqual(names(yes), ["two.xlsx"]);
  const no = await list("/api/contracts/imports?hasExceptions=false", tok.dmc1!);
  assert.deepEqual(names(no), ["one.xlsx", "three.xlsx"]);
});

test("CI5 another DMC sees only its own rows; bad input is 400 INVALID_FILTER", { skip }, async () => {
  const other = await list("/api/contracts/imports", tok.dmc2!);
  assert.deepEqual(names(other), ["foreign.xlsx"]);
  const bad = await list("/api/contracts/imports?status=done", tok.dmc1!);
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "INVALID_FILTER");
  const badFlag = await list("/api/contracts/imports?hasExceptions=maybe", tok.dmc1!);
  assert.equal(badFlag.status, 400);
});

test("CI6 confirmed import matches only its result hotel, not a same-named preview hotel", { skip }, async () => {
  // confirmed import: result -> H1 (Hotel One), preview names Hotel Two (H2)
  await pool.query(`INSERT INTO contract_imports(id,owner_agency_id,uploaded_by,file_name,file_sha256,status,preview,result,created_at,confirmed_at)
    SELECT $1,$2,u.id,'dup.xlsx',$3,'confirmed',
      '{"plans":[{"name":"Hotel Two","perRoom":[],"warnings":[],"errors":[]}]}'::jsonb,
      jsonb_build_object('hotels',jsonb_build_array(jsonb_build_object('hotelId',$4::text))),
      '2026-12-01T09:00:00Z','2026-12-01T10:00:00Z' FROM users u WHERE u.agency_id=$2 LIMIT 1`, [id('e', 5), M1, sha(5), H1]);

  const byH2 = await list(`/api/contracts/imports?hotelId=${H2}`, tok.dmc1!);
  assert.equal(byH2.status, 200);
  assert.deepEqual(names(byH2), ["two.xlsx"], "confirmed import with result H1 must not match H2 by preview name");

  const byH1 = await list(`/api/contracts/imports?hotelId=${H1}`, tok.dmc1!);
  assert.deepEqual(names(byH1), ["dup.xlsx", "one.xlsx", "three.xlsx"], "confirmed import still matches its result hotel");
});
