// F3 (S1.3, S1-022): one child type only ("alt acente" = agencies.type 'sub'), and the parent owns the
// can_load_products switch. A foreign DMC can neither read nor flip it, nor exceed the parent scope.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "f3-alt-acente-tests-secret-at-least-32";

let pool: any, server: Server, base: string, tokenA: string, tokenB: string, subA: string;

async function request(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, body: (await res.json()) as any };
}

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
  const { hashPassword, issueSession } = await import("../../server/security");
  await pool.query("TRUNCATE agencies, users CASCADE");
  const a = randomUUID(), b = randomUUID();
  subA = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'DMC A','master'),($2,'DMC B','master')", [a, b]);
  await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Alt A','sub',$2)", [subA, a]);
  const ua = randomUUID(), ub = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4),($5,$6,$3,'master_agency',$7)",
    [ua, "a@tests.local", hashPassword("password-123"), a, ub, "b@tests.local", b]);
  tokenA = issueSession({ sub: ua, role: "master_agency", agencyId: a, ver: 0 }, process.env.SESSION_SECRET!);
  tokenB = issueSession({ sub: ub, role: "master_agency", agencyId: b, ver: 0 }, process.env.SESSION_SECRET!);
});

test("F3 alt acente: defaults to can_load_products false and the parent can flip it", { skip }, async () => {
  let read = await request("GET", "/api/dmc/subagencies/" + subA, tokenA);
  assert.equal(read.status, 200);
  assert.equal(read.body.can_load_products, false, "a new alt acente cannot load products");

  const on = await request("PATCH", "/api/dmc/subagencies/" + subA, tokenA, { canLoadProducts: true });
  assert.equal(on.status, 200);
  assert.equal(on.body.can_load_products, true);

  read = await request("GET", "/api/dmc/subagencies/" + subA, tokenA);
  assert.equal(read.body.can_load_products, true);

  const off = await request("PATCH", "/api/dmc/subagencies/" + subA, tokenA, { canLoadProducts: false });
  assert.equal(off.body.can_load_products, false);
});

test("F3 alt acente: created with the flag, and the value must be a boolean", { skip }, async () => {
  const created = await request("POST", "/api/dmc/subagencies", tokenA, { name: "Alt New", canLoadProducts: true });
  assert.equal(created.status, 201);
  assert.equal(created.body.can_load_products, true);

  const stored = (await pool.query("SELECT can_load_products FROM agencies WHERE id = $1", [created.body.id])).rows[0];
  assert.equal(stored.can_load_products, true);

  const bad = await request("POST", "/api/dmc/subagencies", tokenA, { name: "Alt Bad", canLoadProducts: "yes" });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body, { error: "INVALID_SUBAGENCY" });

  const unknownKey = await request("POST", "/api/dmc/subagencies", tokenA, { name: "Alt Bad", type: "alt_dmc" });
  assert.equal(unknownKey.status, 400, "there is no separate alt DMC child type");
});

test("F3 alt acente: a foreign DMC cannot read or flip the flag", { skip }, async () => {
  const missing = randomUUID();
  const foreignRead = await request("GET", "/api/dmc/subagencies/" + subA, tokenB);
  const absentRead = await request("GET", "/api/dmc/subagencies/" + missing, tokenB);
  assert.equal(foreignRead.status, 404);
  assert.deepEqual(foreignRead, absentRead);

  const foreignPatch = await request("PATCH", "/api/dmc/subagencies/" + subA, tokenB, { canLoadProducts: true });
  const absentPatch = await request("PATCH", "/api/dmc/subagencies/" + missing, tokenB, { canLoadProducts: true });
  assert.equal(foreignPatch.status, 404);
  assert.deepEqual(foreignPatch, absentPatch);

  const stored = (await pool.query("SELECT can_load_products FROM agencies WHERE id = $1", [subA])).rows[0];
  assert.equal(stored.can_load_products, false, "the foreign attempt changed nothing");
});

test("F3 alt acente: only the parent's own sub-agency is managed, not another master", { skip }, async () => {
  const otherMaster = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'DMC C','master')", [otherMaster]);
  const res = await request("PATCH", "/api/dmc/subagencies/" + otherMaster, tokenA, { canLoadProducts: true });
  assert.equal(res.status, 404);
});
