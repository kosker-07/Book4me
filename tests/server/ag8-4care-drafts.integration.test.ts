// AG8 4CARE (Phase 8a+, S1.21 §3 CRM3): slice B — approval-queued reminder/follow-up drafts.
// Contract (tests first): the agent drafts a personal follow-up but never sends it (S1-206, S1-204);
// the draft is sent only after a human approval (S1-174), through the DMC's own verified mail settings
// (S1-184, no platform fallback), scoped to the approving tenant's book, and exactly once.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;

let pool: any;
const tag = randomUUID().slice(0, 8);
let dmc: string, sub1: string, sub2: string, otherDmc: string, otherSub: string;
let dmcUser: string, sub1User: string, sub2User: string, inactiveUser: string, otherUser: string;
let pkg: string;
let carePrev: { enabled: boolean; model: string; daily_token_budget: number } | null = null;

const outbox = async (idemPrefix?: string) => (await pool.query(
  `SELECT id, tenant_id, kind, to_address, subject, html, text_body, status, last_error, idempotency_key
     FROM email_outbox
    WHERE idempotency_key LIKE $1 OR (idempotency_key IS NULL AND subject LIKE $2)`,
  [idemPrefix ? `${idemPrefix}%` : "~~none~~", `%${tag}%`])).rows;

const approvalRow = (o: { id?: string; tenant: string | null; account: string; subject?: string; body?: string }) => pool.query(
  `INSERT INTO approval_queue(id,agent_id,tenant_id,action,payload,summary,risk,required_approvals,state)
   VALUES($1,'4care',$2,'draftCrmFollowUp',$3,$4,'medium',1,'pending')`,
  [o.id ?? randomUUID(), o.tenant, JSON.stringify({ account_id: o.account, subject: o.subject ?? `Follow-up ${tag}`, body: o.body ?? `Hello from ${tag}` }), `Draft follow-up ${tag}`]);

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  dmc = randomUUID(); sub1 = randomUUID(); sub2 = randomUUID();
  otherDmc = randomUUID(); otherSub = randomUUID();
  dmcUser = randomUUID(); sub1User = randomUUID(); sub2User = randomUUID();
  inactiveUser = randomUUID(); otherUser = randomUUID();
  pkg = randomUUID();

  await pool.query("INSERT INTO packages(id,name) VALUES($1,$2)", [pkg, `Care B ${tag}`]);
  await pool.query("INSERT INTO package_modules(package_id,module,enabled) VALUES($1,'agent',true)", [pkg]);
  await pool.query(
    `INSERT INTO agencies(id,type,name,package_id) VALUES($1,'master',$2,$3),($4,'master',$5,NULL)`,
    [dmc, `Care DMC ${tag}`, pkg, otherDmc, `Care other DMC ${tag}`]);
  await pool.query(
    `INSERT INTO agencies(id,type,name,parent_agency_id) VALUES($1,'sub',$2,$3),($4,'sub',$5,$6),($7,'sub',$8,$9)`,
    [sub1, `Care Sub 1 ${tag}`, dmc, sub2, `Care Sub 2 ${tag}`, dmc, otherSub, `Care other sub ${tag}`, otherDmc]);
  await pool.query(
    `INSERT INTO users(id,agency_id,email,password_hash,role,active) VALUES
       ($1,$2,$3,'x','master_agency',true),($4,$5,$6,'x','sub_agency',true),
       ($7,$8,$9,'x','sub_agency',true),($10,$11,$12,'x','sub_agency',false),
       ($13,$14,$15,'x','sub_agency',true)`,
    [dmcUser, dmc, `care-b-dmc-${tag}@example.test`, sub1User, sub1, `care-b-sub1-${tag}@example.test`,
      sub2User, sub2, `care-b-sub2-${tag}@example.test`, inactiveUser, sub1, `care-b-off-${tag}@example.test`,
      otherUser, otherSub, `care-b-other-${tag}@example.test`]);
  await pool.query(
    `INSERT INTO tenant_mail_settings(tenant_id,credentials_enc,from_address,from_name,inbound_key,verified_domain,active)
     VALUES($1,'{"apiKey":"test"}',$2,'Care DMC',$3,$4,true)`,
    [dmc, `crm-${tag}@dmc.test`, `care-b-${tag}`, "dmc.test"]);

  carePrev = (await pool.query(
    "SELECT enabled, model, daily_token_budget FROM ai_agents WHERE id='4care'")).rows[0] ?? null;
  await pool.query(
    `INSERT INTO ai_agents(id,name,function_name,model,enabled,daily_token_budget)
     VALUES('4care','4CARE','crm','test-model',true,200000)
     ON CONFLICT (id) DO UPDATE SET enabled=true`);
});

after(async () => {
  if (skip) return;
  if (carePrev) {
    await pool.query("UPDATE ai_agents SET enabled=$1, model=$2, daily_token_budget=$3 WHERE id='4care'",
      [carePrev.enabled, carePrev.model, carePrev.daily_token_budget]);
  } else {
    await pool.query("DELETE FROM ai_agents WHERE id='4care'");
  }
  await pool.query("DELETE FROM approval_votes WHERE approval_id IN (SELECT id FROM approval_queue WHERE payload->>'subject' LIKE $1)", [`%${tag}%`]);
  await pool.query("DELETE FROM approval_queue WHERE payload->>'subject' LIKE $1", [`%${tag}%`]);
  await pool.query("DELETE FROM email_outbox WHERE to_address LIKE $1", [`%-${tag}@%`]);
  await pool.query("DELETE FROM tenant_mail_settings WHERE tenant_id=$1", [dmc]);
  await pool.query("DELETE FROM users WHERE id = ANY($1)",
    [[dmcUser, sub1User, sub2User, inactiveUser, otherUser]]);
  await pool.query("DELETE FROM agencies WHERE id = ANY($1)", [[dmc, sub1, sub2, otherDmc, otherSub]]);
  await pool.query("DELETE FROM package_modules WHERE package_id=$1", [pkg]);
  await pool.query("DELETE FROM packages WHERE id=$1", [pkg]);
  await pool.end();
});

async function load() {
  const care = await import("../../server/ai/tools/care");
  const agents = await import("../../server/ai/agents/4care");
  const handlers = await import("../../server/ai/tools/care-handlers");
  handlers.registerCareApprovalHandlers();
  const approvals = await import("../../server/ai/approvals");
  return { ...care, ...agents, ...handlers, ...approvals };
}

const ctx = (tenantId: string | null) => ({ tenantId, runId: randomUUID(), agentId: "4care" });

test("B1: a follow-up draft is queued, never sent by the agent (S1-206)", { skip }, async () => {
  const { careTools, makeCareAgent, runAgent } = {
    ...(await load()), runAgent: (await import("../../server/ai/runtime")).runAgent,
  };
  const tools = careTools(pool);
  const tool = tools.find((t: any) => t.name === "draftCrmFollowUp");
  assert.ok(tool, "draftCrmFollowUp tool is missing");
  assert.equal(tool.risk, "medium", "a draft that leads to mail is never low risk");
  await assert.rejects(
    tool.run({ account_id: sub1, subject: `Follow-up ${tag}`, body: "Hello" }, ctx(dmc)),
    /APPROVAL_REQUIRED/, "the agent must never send the draft itself");
  await assert.rejects(
    tool.run({ account_id: otherSub, subject: `Follow-up ${tag}`, body: "Hello" }, ctx(dmc)),
    /NOT_FOUND|APPROVAL_REQUIRED/, "a cross-tenant draft must not be built");

  const queued: any[] = [];
  let step = 0;
  const model = {
    complete: async () => step++ === 0
      ? { content: [{ type: "tool_use", id: "d1", name: "draftCrmFollowUp",
          input: { account_id: sub1, subject: `Follow-up ${tag}`, body: `Hello ${tag}` } }],
          stopReason: "tool_use", inputTokens: 1, outputTokens: 1 }
      : { content: [{ type: "text", text: "Draft awaits approval" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 },
  };
  const store = {
    tokensUsedToday: async () => 0, startRun: async () => randomUUID(),
    addUsage: async () => {}, finishRun: async () => {}, audit: async () => {},
    enqueueApproval: async (a: any) => { queued.push(a); return randomUUID(); },
  };
  const agent = makeCareAgent({ enabled: true, model: "test-model", dailyTokenBudget: 200000 }, tools);
  const result = await runAgent({ store, model }, agent, { tenantId: dmc, trigger: "question", prompt: "Draft a follow-up" });
  assert.equal(result.status, "done");
  assert.equal(queued.length, 1, "exactly one draft waits for a human");
  assert.equal(queued[0].action, "draftCrmFollowUp");
  assert.equal(queued[0].risk, "medium");
  assert.equal(queued[0].tenantId, dmc);
  assert.equal(queued[0].payload.account_id, sub1);
  assert.equal((await outbox(`crm-ai-draft:`)).length, 0, "nothing may be sent before an approval");
});

test("B2: an approved draft sends once, from the DMC's own settings (S1-174, S1-184)", { skip }, async () => {
  const { decideApproval } = await load();
  const id = randomUUID();
  const body = `<b>Merhaba</b> ${tag}`;
  await approvalRow({ id, tenant: dmc, account: sub1, subject: `Follow-up ${tag}`, body });
  const decision = await decideApproval(pool, id, dmcUser, "approve", { role: "master_agency" });
  assert.equal(decision?.state, "approved");
  const rows = await outbox(`crm-ai-draft:${id}:`);
  assert.equal(rows.length, 1, "one mail per active account user");
  assert.equal(rows[0].tenant_id, dmc, "mail leaves through the DMC, never the platform");
  assert.equal(rows[0].to_address, `care-b-sub1-${tag}@example.test`);
  assert.equal(rows[0].subject, `Follow-up ${tag}`);
  assert.equal(rows[0].text_body, body);
  assert.ok(rows[0].html.includes("&lt;b&gt;Merhaba&lt;/b&gt;"), "the body is escaped in the HTML part");
  assert.equal(rows[0].status, "queued");
  const platformRows = await pool.query(
    "SELECT count(*)::int AS n FROM email_outbox WHERE tenant_id IS NULL AND subject LIKE $1", [`%${tag}%`]);
  assert.equal(platformRows.rows[0].n, 0, "no platform mail for a DMC draft");
  const inactive = (await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE to_address LIKE $1", [`care-b-off-${tag}@%`]));
  assert.equal(inactive.rows[0].n, 0, "an inactive user receives nothing");
});

test("B3: without verified DMC mail settings the mail fails, it never falls back to the platform (S1-184)", { skip }, async () => {
  const { decideApproval } = await load();
  await pool.query("UPDATE tenant_mail_settings SET active=false WHERE tenant_id=$1", [dmc]);
  try {
    const id = randomUUID();
    await approvalRow({ id, tenant: dmc, account: sub2, subject: `Follow-up ${tag}` });
    const decision = await decideApproval(pool, id, dmcUser, "approve", { role: "master_agency" });
    assert.equal(decision?.state, "approved");
    const rows = await outbox(`crm-ai-draft:${id}:`);
    assert.equal(rows.length, 1, "the outbox keeps the attempt for the operator to see");
    assert.equal(rows[0].status, "failed");
    assert.equal(rows[0].last_error, "MAIL_NOT_CONFIGURED");
    assert.equal(rows[0].tenant_id, dmc);
    const platformRows = await pool.query(
      "SELECT count(*)::int AS n FROM email_outbox WHERE tenant_id IS NULL AND subject LIKE $1", [`%${tag}%`]);
    assert.equal(platformRows.rows[0].n, 0, "never platform mail");
  } finally {
    await pool.query("UPDATE tenant_mail_settings SET active=true WHERE tenant_id=$1", [dmc]);
  }
});

test("B4: an approval cannot send a draft into another DMC's book (S1-206, mutation guard)", { skip }, async () => {
  const { decideApproval } = await load();
  const id = randomUUID();
  // The row claims the dmc tenant, but the payload targets another DMC's account.
  await approvalRow({ id, tenant: dmc, account: otherSub, subject: `Follow-up ${tag}` });
  await assert.rejects(
    decideApproval(pool, id, dmcUser, "approve", { role: "master_agency" }),
    /NOT_FOUND/, "the handler re-checks the account scope");
  const row = (await pool.query("SELECT state, result FROM approval_queue WHERE id=$1", [id])).rows[0];
  assert.equal(row.state, "pending", "the failed action reopens for a retry, not a silent success");
  assert.match(String(row.result), /^FAILED: NOT_FOUND/);
  const rows = await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE to_address LIKE $1", [`care-b-other-${tag}@%`]);
  assert.equal(rows.rows[0].n, 0, "the other DMC's contact receives nothing");
});

test("B5: a rejected draft sends nothing (S1-174)", { skip }, async () => {
  const { decideApproval } = await load();
  const id = randomUUID();
  await approvalRow({ id, tenant: dmc, account: sub1, subject: `Follow-up ${tag}` });
  const decision = await decideApproval(pool, id, dmcUser, "reject", { role: "master_agency" });
  assert.equal(decision?.state, "rejected");
  assert.equal((await outbox(`crm-ai-draft:${id}:`)).length, 0, "a rejection never sends");
});
