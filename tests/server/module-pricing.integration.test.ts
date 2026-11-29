// S1.6 module pricing (S1-054, S1-055, S1-056): the package x module matrix carries a price per
// package and an optional per-DMC override. No amount is hardcoded: the resolver reads the matrix rows,
// falling back to the seeded catalogue. A rebooking success fee is charged only for a confirmed
// rebooking and posts one balanced entry in the DMC's own book.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "module-pricing-tests-secret-at-least-32";

let pool: any, server: Server, base = "";
let adminToken: string, dmcToken: string;
let packageId: string, dmcId: string, otherDmcId: string;

async function call(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: any = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  return { status: res.status, body: json };
}

const pricing = () => import("../../server/module-pricing");
const tx = async (fn: (c: any) => Promise<any>) => (await import("../../server/db")).withTransaction(fn);

async function packagePrices() {
  const r = await call("GET", `/api/admin/packages/${packageId}/module-prices`, adminToken);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.modules;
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
  await pool.query("TRUNCATE agencies, users, packages, ledger_entries, ledger_lines, audit_logs CASCADE");
  const admin = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role) VALUES($1,$2,$3,'system_admin')",
    [admin, "pricing-admin@tests.local", hashPassword("password-123")]);
  adminToken = issueSession({ sub: admin, role: "system_admin", agencyId: null, ver: 0 }, process.env.SESSION_SECRET!);

  packageId = randomUUID();
  await pool.query("INSERT INTO packages(id,name) VALUES($1,'Pricing')", [packageId]);
  dmcId = randomUUID();
  otherDmcId = randomUUID();
  for (const [id, name] of [[dmcId, "DMC Pricing"], [otherDmcId, "DMC Other"]] as const) {
    await pool.query("INSERT INTO agencies(id,name,type,package_id,contract_services) VALUES($1,$2,'master',$3,$4)",
      [id, name, packageId, ["hotel", "transfer", "crm"]]);
  }
  const userId = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,'master_agency',$4)",
    [userId, "pricing-dmc@tests.local", hashPassword("password-123"), dmcId]);
  dmcToken = issueSession({ sub: userId, role: "master_agency", agencyId: dmcId, ver: 0 }, process.env.SESSION_SECRET!);
});

// ---------------------------------------------------------------- S1-054 package price + validation
test("S1-054a: the operator stores a price type on the package matrix and reads it back", { skip }, async () => {
  const put = await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { crm: { enabled: true, priceType: "monthly", monthlyAmount: 150, currency: "EUR" } }
  });
  assert.equal(put.status, 200, JSON.stringify(put.body));

  const modules = await packagePrices();
  assert.equal(modules.crm.priceType, "monthly");
  assert.equal(Number(modules.crm.monthlyAmount), 150);
  assert.equal(modules.crm.enabled, true);

  const badType = await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { crm: { enabled: true, priceType: "per_seat" } }
  });
  assert.equal(badType.status, 400);
  assert.equal(badType.body.error, "INVALID_PRICE");

  const missingAmount = await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { crm: { enabled: true, priceType: "monthly" } }
  });
  assert.equal(missingAmount.status, 400, "a monthly price needs an amount");

  const unknownModule = await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { nonsense: { enabled: true, priceType: "free" } }
  });
  assert.equal(unknownModule.status, 400);
  assert.equal(unknownModule.body.error, "INVALID_MODULES");

  const asDmc = await call("PUT", `/api/admin/packages/${packageId}/module-prices`, dmcToken, {
    modules: { crm: { enabled: true, priceType: "free" } }
  });
  assert.equal(asDmc.status, 403, "the matrix stays operator-only");
});

test("S1-054b: a per-DMC override wins over the package price; other DMCs keep the package price", { skip }, async () => {
  assert.equal((await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { crm: { enabled: true, priceType: "monthly", monthlyAmount: 150 } }
  })).status, 200);

  const putAgency = await call("PUT", `/api/admin/agencies/${dmcId}/module-prices`, adminToken, {
    modules: { crm: { priceType: "monthly_plus_success_fee", monthlyAmount: 99, successFeePct: 5 } }
  });
  assert.equal(putAgency.status, 200, JSON.stringify(putAgency.body));

  const { resolveModulePrice } = await pricing();
  const own = await resolveModulePrice(pool, { packageId, agencyId: dmcId, module: "crm" });
  assert.equal(own.priceType, "monthly_plus_success_fee");
  assert.equal(own.monthlyAmount, 99);
  assert.equal(own.successFeePct, 5);
  assert.equal(own.source, "agency");

  const other = await resolveModulePrice(pool, { packageId, agencyId: otherDmcId, module: "crm" });
  assert.equal(other.priceType, "monthly");
  assert.equal(other.monthlyAmount, 150);
  assert.equal(other.successFeePct, null);
  assert.equal(other.source, "package");
});

test("S1-054c: every package and per-DMC price change is audited with before and after", { skip }, async () => {
  await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { crm: { enabled: true, priceType: "monthly", monthlyAmount: 150 } }
  });
  await call("PUT", `/api/admin/agencies/${dmcId}/module-prices`, adminToken, {
    modules: { crm: { priceType: "success_fee", successFeePct: 7 } }
  });

  const pkg = (await pool.query(
    "SELECT before, after FROM audit_logs WHERE action = 'package.module_prices_updated' ORDER BY created_at DESC LIMIT 1")).rows[0];
  assert.ok(pkg, "the package price change is audited");
  assert.equal(pkg.after.crm.priceType, "monthly");
  assert.equal(Number(pkg.after.crm.monthlyAmount), 150);

  const ag = (await pool.query(
    "SELECT before, after, target_agency_id FROM audit_logs WHERE action = 'agency.module_prices_updated' ORDER BY created_at DESC LIMIT 1")).rows[0];
  assert.ok(ag, "the per-DMC override is audited");
  assert.equal(ag.target_agency_id, dmcId);
  assert.equal(ag.after.crm.priceType, "success_fee");
  assert.equal(Number(ag.after.crm.successFeePct), 7);
});

test("S1-054d: the price panel enabled flag equals module access (no row means closed)", { skip }, async () => {
  // `hotel` is seeded enabled_default=true, but the package has no hotel row yet.
  const before = await packagePrices();
  assert.equal(before.hotel.enabled, false, "a missing package row is closed, not the catalogue default");

  const { effectivePermission } = await import("../../server/permissions");
  const access = (packageEnabled: boolean) => effectivePermission("hotel", {
    contractServices: ["hotel"], packageModuleEnabled: packageEnabled, roleTemplate: ["hotel"], agencyToggleEnabled: true
  });
  assert.equal(access(before.hotel.enabled), false, "the panel value matches the access resolver");

  assert.equal((await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { hotel: { enabled: true, priceType: "free" } }
  })).status, 200);
  const after = await packagePrices();
  assert.equal(after.hotel.enabled, true);
  assert.equal(access(after.hotel.enabled), true, "the panel value matches the access resolver");
});


// ---------------------------------------------------------------- S1-055 seeded catalogue
test("S1-055a: crm, transfer, hr and tour are seeded free; rate_relay is seeded success_fee", { skip }, async () => {
  const { rows } = await pool.query(
    "SELECT module, price_type, monthly_amount, success_fee_pct, enabled_default FROM module_price_catalogue WHERE module = ANY($1) ORDER BY module",
    [["crm", "transfer", "hr", "tour", "rate_relay"]]);
  const byModule = Object.fromEntries(rows.map((r: any) => [r.module, r]));
  for (const m of ["crm", "transfer", "hr", "tour"]) {
    assert.equal(byModule[m].price_type, "free", `${m} is seeded free`);
    assert.equal(byModule[m].monthly_amount, null);
    assert.equal(byModule[m].success_fee_pct, null);
  }
  assert.equal(byModule.rate_relay.price_type, "success_fee");
  assert.equal(byModule.rate_relay.enabled_default, false, "RateRelay is off until the operator sells it");
});

test("S1-055b: turning a free module into a paid one is an API change only", { skip }, async () => {
  assert.equal((await packagePrices()).transfer.priceType, "free", "the seeded default is free");
  assert.equal((await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { transfer: { enabled: true, priceType: "monthly", monthlyAmount: 49 } }
  })).status, 200);
  const modules = await packagePrices();
  assert.equal(modules.transfer.priceType, "monthly");
  assert.equal(Number(modules.transfer.monthlyAmount), 49);
  assert.equal(modules.transfer.enabled, true, "a price change does not close the module");
});

test("S1-055c: the RateRelay success fee percentage comes from the price row, never from code", { skip }, async () => {
  assert.equal((await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { rate_relay: { enabled: false, priceType: "success_fee", successFeePct: 12.5, currency: "EUR" } }
  })).status, 200);
  const { resolveModulePrice } = await pricing();
  const p = await resolveModulePrice(pool, { packageId, agencyId: dmcId, module: "rate_relay" });
  assert.equal(p.priceType, "success_fee");
  assert.equal(p.successFeePct, 12.5);
});

test("S1-055d: a success-fee price without a percentage is refused, never saved silently", { skip }, async () => {
  for (const priceType of ["success_fee", "monthly_plus_success_fee"] as const) {
    const body = priceType === "monthly_plus_success_fee"
      ? { enabled: true, priceType, monthlyAmount: 50 }
      : { enabled: true, priceType };
    const r = await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
      modules: { rate_relay: body }
    });
    assert.equal(r.status, 400, `${priceType} without a pct is refused`);
    assert.equal(r.body.error, "INVALID_PRICE");
  }
  // The seeded catalogue row keeps its null pct until an operator sets one.
  const cat = (await pool.query("SELECT price_type, success_fee_pct FROM module_price_catalogue WHERE module = 'rate_relay'")).rows[0];
  assert.equal(cat.price_type, "success_fee");
  assert.equal(cat.success_fee_pct, null, "the seeded catalogue row is untouched");
  const pm = (await pool.query("SELECT count(*)::int AS n FROM package_modules WHERE package_id = $1 AND module = 'rate_relay'", [packageId])).rows[0];
  assert.equal(pm.n, 0, "a refused save writes no package row");
});

// ---------------------------------------------------------------- S1-056 rebooking success fee
async function configuredPct(pct: number) {
  await call("PUT", `/api/admin/packages/${packageId}/module-prices`, adminToken, {
    modules: { rate_relay: { enabled: false, priceType: "success_fee", successFeePct: pct, currency: "EUR" } }
  });
  const { resolveModulePrice } = await pricing();
  return (await resolveModulePrice(pool, { packageId, agencyId: dmcId, module: "rate_relay" })).successFeePct;
}

const feeRows = async (ref: string) => {
  const entries = (await pool.query(
    "SELECT id, kind, currency, book_owner_id, rebooking_ref FROM ledger_entries WHERE rebooking_ref = $1", [ref])).rows;
  const lines = (await pool.query(
    `SELECT l.entry_id, l.party_kind, l.party_agency_id, l.debit::text, l.credit::text
       FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id WHERE e.rebooking_ref = $1 ORDER BY l.id`, [ref])).rows;
  return { entries, lines };
};

test("S1-056a: a confirmed rebooking posts one balanced success-fee entry in the DMC book", { skip }, async () => {
  const pct = await configuredPct(12.5);
  const { postRebookingSuccessFee } = await pricing();
  const ref = randomUUID();
  const out = await tx(c => postRebookingSuccessFee(c, {
    bookOwnerId: dmcId, currency: "EUR", saving: 200, pct, rebookingRef: ref, state: "confirmed"
  }));
  assert.equal(out.posted, true, JSON.stringify(out));
  assert.equal(out.fee, 25);

  const { entries, lines } = await feeRows(ref);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, "rebooking_success_fee");
  assert.equal(entries[0].currency, "EUR");
  assert.equal(entries[0].book_owner_id, dmcId, "the fee lands in the DMC's own book");
  assert.equal(lines.length, 2);
  const dmc = lines.find((l: any) => l.party_kind === "dmc");
  const platform = lines.find((l: any) => l.party_kind === "platform_revenue");
  assert.equal(Number(dmc.debit), 25);
  assert.equal(Number(dmc.credit), 0);
  assert.equal(dmc.party_agency_id, dmcId);
  assert.equal(Number(platform.credit), 25);
  assert.equal(platform.party_agency_id, null);
});

test("S1-056b: no fee unless the new booking is supplier-confirmed", { skip }, async () => {
  const pct = await configuredPct(10);
  const { postRebookingSuccessFee } = await pricing();
  for (const state of ["pending", "supplier_pending", "failed"]) {
    const ref = randomUUID();
    const out = await tx(c => postRebookingSuccessFee(c, {
      bookOwnerId: dmcId, currency: "EUR", saving: 200, pct, rebookingRef: ref, state
    }));
    assert.equal(out.posted, false, `state ${state} posts nothing`);
    assert.equal((await feeRows(ref)).entries.length, 0, `state ${state} leaves the ledger untouched`);
  }
});

test("S1-056c: a failed or reverted rebooking creates no fee", { skip }, async () => {
  const pct = await configuredPct(10);
  const { postRebookingSuccessFee } = await pricing();
  for (const state of ["reverted", "cancelled", "rejected"]) {
    const ref = randomUUID();
    const out = await tx(c => postRebookingSuccessFee(c, {
      bookOwnerId: dmcId, currency: "EUR", saving: 500, pct, rebookingRef: ref, state
    }));
    assert.equal(out.posted, false);
    assert.equal((await feeRows(ref)).entries.length, 0);
  }
});

test("S1-056d: the fee is the configured percentage of the realised saving", { skip }, async () => {
  const { postRebookingSuccessFee } = await pricing();
  for (const [pct, saving, fee] of [[10, 200, 20], [7.5, 80, 6], [2, 100, 2]] as const) {
    const ref = randomUUID();
    const out = await tx(c => postRebookingSuccessFee(c, {
      bookOwnerId: dmcId, currency: "EUR", saving, pct, rebookingRef: ref, state: "confirmed"
    }));
    assert.equal(out.posted, true, `pct ${pct}`);
    assert.equal(out.fee, fee);
  }
  for (const pct of [null, 0]) {
    const ref = randomUUID();
    const out = await tx(c => postRebookingSuccessFee(c, {
      bookOwnerId: dmcId, currency: "EUR", saving: 200, pct: pct as any, rebookingRef: ref, state: "confirmed"
    }));
    assert.equal(out.posted, false, `pct ${pct} cannot price a fee`);
    assert.equal((await feeRows(ref)).entries.length, 0);
  }
});

test("S1-056e: one rebooking is charged once", { skip }, async () => {
  const pct = await configuredPct(10);
  const { postRebookingSuccessFee } = await pricing();
  const ref = randomUUID();
  const first = await tx(c => postRebookingSuccessFee(c, {
    bookOwnerId: dmcId, currency: "EUR", saving: 200, pct, rebookingRef: ref, state: "confirmed"
  }));
  const second = await tx(c => postRebookingSuccessFee(c, {
    bookOwnerId: dmcId, currency: "EUR", saving: 200, pct, rebookingRef: ref, state: "confirmed"
  }));
  assert.equal(first.posted, true);
  assert.equal(second.posted, false);
  assert.equal((await feeRows(ref)).entries.length, 1);
});

test("S1-056f: the new ledger kind keeps every earlier kind", { skip }, async () => {
  const { rows } = await pool.query(
    `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'public.ledger_entries'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%kind%'`);
  const def = rows.map((r: any) => r.def).join(" ");
  for (const kind of ["booking", "reversal", "ai_cost", "booking_cancel_penalty", "payment", "rebooking_success_fee"])
    assert.ok(def.includes(`'${kind}'`), `kind check keeps ${kind}: ${def}`);
});

test("S1-056h: a rolled-back post leaves no orphan entry, and the retry with the same ref succeeds", { skip }, async () => {
  const pct = await configuredPct(10);
  const { postRebookingSuccessFee } = await pricing();
  const ref = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const first = await postRebookingSuccessFee(client, {
      bookOwnerId: dmcId, currency: "EUR", saving: 200, pct, rebookingRef: ref, state: "confirmed"
    });
    assert.equal(first.posted, true);
    await client.query("ROLLBACK");
  } finally { client.release(); }
  assert.equal((await feeRows(ref)).entries.length, 0, "a failure before commit leaves nothing");
  assert.equal((await feeRows(ref)).lines.length, 0);

  const retry = await tx(c => postRebookingSuccessFee(c, {
    bookOwnerId: dmcId, currency: "EUR", saving: 200, pct, rebookingRef: ref, state: "confirmed"
  }));
  assert.equal(retry.posted, true, JSON.stringify(retry));
  const { entries, lines } = await feeRows(ref);
  assert.equal(entries.length, 1, "the retry posts once");
  assert.equal(lines.length, 2, "the retry posts its two lines with the entry");
});

test("S1-056g: the kind check keeps 'payment' (#913) next to the new success-fee kind (#1217)", { skip }, async () => {
  const pct = await configuredPct(10);
  const { postRebookingSuccessFee } = await pricing();
  const fee = await tx(c => postRebookingSuccessFee(c, {
    bookOwnerId: dmcId, currency: "EUR", saving: 200, pct, rebookingRef: randomUUID(), state: "confirmed"
  }));
  assert.equal(fee.posted, true, JSON.stringify(fee));

  const payment = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description) VALUES ($1,$2,'payment','EUR','prepayment')", [payment, dmcId]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES ($1,'dmc',$2,100,0),($1,'platform_revenue',NULL,0,100)", [payment, dmcId]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }

  const rows = (await pool.query("SELECT kind FROM ledger_entries WHERE id IN ($1,$2) ORDER BY kind", [payment, fee.entryId])).rows;
  assert.deepEqual(rows.map((r: any) => r.kind), ["payment", "rebooking_success_fee"]);
});
