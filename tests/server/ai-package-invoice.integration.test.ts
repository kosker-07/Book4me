// AIC2 S1-218b: no DMC surface exposes AI cost, model price or margin. The operator book is where AI spend
// lives (S1-217); the DMC reads only its own lines and its own package fee.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import { listAiCosts } from "../../server/ai/cost";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required for AI package invoice tests");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "aic2-package-invoice-secret-32-characters";

let db: Pool, server: any, base: string;
let dmcAgency: string, dmcToken: string;

const get = async (path: string, token: string) => {
  const r = await fetch(base + path, { headers: { authorization: "Bearer " + token } });
  const raw = await r.text();
  return { status: r.status, raw, body: raw ? JSON.parse(raw) : null };
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (skip) return;
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.end();
});
beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE agencies, users, ledger_entries, ledger_lines CASCADE");
  dmcAgency = randomUUID();
  const userId = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'AIC2 DMC','master')", [dmcAgency]);
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','master_agency',$3)",
    [userId, `aic2-${userId}@test.local`, dmcAgency]);
  dmcToken = issueSession({ sub: userId, role: "master_agency", agencyId: dmcAgency, ver: 0 }, process.env.SESSION_SECRET!);

  const entry = randomUUID();
  // The balance trigger is deferred to commit, so the entry and its two lines go in one transaction.
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO ledger_entries(id, book_owner_id, kind, currency, description)
      VALUES($1, NULL, 'ai_cost', 'EUR', 'AI cost claude-opus-5: 10 in / 10 out tokens')`, [entry]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES($1,'expense',NULL,0.5,0)", [entry]);
    await client.query("INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit) VALUES($1,'ai_provider_payable',NULL,0,0.5)", [entry]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

const COST_LEAK = /ai_cost|cost_eur|ai_provider_payable|claude|deepseek|model price|margin/i;

test("S1-218b: the DMC ledger shows its own lines only and no operator AI cost", { skip }, async () => {
  for (const book of ["operator", "own"]) {
    const r = await get(`/api/finance/ledger?book=${book}`, dmcToken);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.entries, [], `${book} book must not leak the operator AI cost entry`);
    assert.doesNotMatch(r.raw, COST_LEAK);
  }
});

test("S1-218c: the DMC AI surfaces answer 404 and the cost list is operator-only", { skip }, async () => {
  for (const path of ["/api/ai/agents", "/api/ai/costs", "/api/ai/usage"]) {
    const r = await get(path, dmcToken);
    assert.equal(r.status, 404, `${path} must not exist for a DMC`);
    assert.doesNotMatch(r.raw, COST_LEAK);
  }
  await assert.rejects(listAiCosts(db, { tenantId: dmcAgency }), /OPERATOR_ONLY/);
  const operator = await listAiCosts(db, { tenantId: null });
  assert.equal(operator.items.length, 1, "the operator still sees the AI cost line");
  assert.equal(operator.totalEur, "0.50");
});
