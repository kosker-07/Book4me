// AI5 (#513) S1-176: another user's or another DMC's data and conversations are closed to the
// assistant with 404, never 403.
//   S1-176a: another user's conversation is 404 for read, list and continue.
//   S1-176b: another DMC's record and conversation are 404 (tool call + conversation).
//   S1-176c: an operator (system_admin) has no side door into a tenant's conversation.
//
// Contract step 2 must provide:
//   server/ai/conversations.ts
//     listConversations(db, {actor, tenantId})                     -> Promise<{id, agentId, tenantId, lastSeenAt}[]>
//     getConversation(db, {id, actor, tenantId})                   -> Promise<{id, agentId, tenantId, messages:[...]} | null>
//     appendConversationMessage(db, {id, actor, tenantId, channel, text, runId?}) -> Promise<boolean>
//   server/ai/owner-routes.ts (ownerAssistantRouter, behind authenticate):
//     GET  /api/ai/assistant/conversations            -> 200 {items:[{id, agentId, tenantId, lastSeenAt}]}
//     GET  /api/ai/assistant/conversations/:id        -> 200 {id, agentId, tenantId, messages:[...]} | 404
//     POST /api/ai/assistant/conversations/:id/messages -> 200 {ok:true} | 404
// Visibility rule: a conversation is visible only when actor = the caller and tenant_id matches the
// caller's agency (null for platform users). A mismatched row answers 404, never 403.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai5-assistant-isolation-secret-32-chars";

let db: Pool, server: any, base: string;
let admin: string, admin2: string, dmcA: string, dmcB: string;
let cAdmin: string, cAdmin2: string, cDmcA: string, cDmcB: string;

const agencyA = "1a500000-0000-4000-8000-000000000001";
const agencyB = "1a500000-0000-4000-8000-000000000002";
const hotelB = "1a500000-0000-4000-8000-000000000012";
const roomB = "1a500000-0000-4000-8000-000000000022";
const rateB = "1a500000-0000-4000-8000-000000000032";
const bookingB = "1a500000-0000-4000-8000-000000000042";

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = { raw: raw.slice(0, 80) }; }
  return { status: r.status, body: parsed };
};

const seedConversation = async (id: string, actor: string, tenantId: string | null, agent = "owner-assistant") => {
  await db.query("INSERT INTO ai_conversations(id, agent_id, tenant_id, actor) VALUES($1,$2,$3,$4)", [id, agent, tenantId, actor]);
  await db.query(
    "INSERT INTO ai_conversation_messages(conversation_id, channel, role, body) VALUES($1,'chat','user','hello')", [id]);
};

const messageCount = async (id: string) =>
  (await db.query("SELECT count(*)::int AS n FROM ai_conversation_messages WHERE conversation_id=$1", [id])).rows[0].n;

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (skip) return;
  await new Promise<void>(r => server.close(() => r()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  await db.query(`TRUNCATE ai_conversation_messages, ai_conversations, ai_audit, ai_runs,
    bookings, rate_plans, rooms, hotels, users, agencies CASCADE`);

  const adminId = uuid(), admin2Id = uuid(), dmcAId = uuid(), dmcBId = uuid();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'AI5 DMC A','master'),($2,'AI5 DMC B','master')", [agencyA, agencyB]);
  for (const [id, role, agency] of [
    [adminId, "system_admin", null], [admin2Id, "system_admin", null],
    [dmcAId, "master_agency", agencyA], [dmcBId, "master_agency", agencyB],
  ] as const) {
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, id + "@test.local", role, agency]);
  }
  const token = (id: string, role: any, agencyId: string | null) =>
    issueSession({ sub: id, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  admin = token(adminId, "system_admin", null);
  admin2 = token(admin2Id, "system_admin", null);
  dmcA = token(dmcAId, "master_agency", agencyA);
  dmcB = token(dmcBId, "master_agency", agencyB);

  // One hotel/booking owned by DMC B, so a tenant-scoped tool can prove cross-tenant reads are closed.
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'AI5 Hotel B','Antalya','active')", [hotelB, agencyB]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [roomB, hotelB]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'AI5','EUR')", [rateB, roomB]);
  await db.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES($1,'AI5-B-1',$2,$3,$4,'2026-12-01','2026-12-03',1,120,'EUR','approved','Ada','Lovelace')`, [bookingB, agencyB, hotelB, rateB]);

  cAdmin = uuid(); cAdmin2 = uuid(); cDmcA = uuid(); cDmcB = uuid();
  await seedConversation(cAdmin, adminId, null);
  await seedConversation(cAdmin2, admin2Id, null);
  await seedConversation(cDmcA, dmcAId, agencyA);
  await seedConversation(cDmcB, dmcBId, agencyB);
});

test("S1-176a: another user's conversation answers 404 on read, list and continue", { skip }, async () => {
  const own = await req("/api/ai/assistant/conversations/" + cAdmin, admin);
  assert.equal(own.status, 200, "a user reads their own conversation");
  assert.equal(own.body.id, cAdmin);

  const other = await req("/api/ai/assistant/conversations/" + cAdmin2, admin);
  assert.equal(other.status, 404, "another user's conversation is 404, not 403");

  const list = await req("/api/ai/assistant/conversations", admin);
  assert.equal(list.status, 200);
  const ids = list.body.items.map((c: any) => c.id);
  assert.ok(ids.includes(cAdmin), "own conversation is listed");
  assert.ok(!ids.includes(cAdmin2), "another user's conversation is not listed");

  const before = await messageCount(cAdmin2);
  const cont = await req("/api/ai/assistant/conversations/" + cAdmin2 + "/messages", admin, "POST", { text: "peek" });
  assert.equal(cont.status, 404, "continue on another user's conversation is 404");
  assert.equal(await messageCount(cAdmin2), before, "a rejected continue writes nothing");
});

test("S1-176b: another DMC's record and conversation answer 404", { skip }, async () => {
  // Record: a tenant-scoped tool resolves only the caller's agency.
  const { toolsForUser } = await import("../../server/ai/agents/tools-map");
  const getBooking = toolsForUser(db, { modules: ["reservations"], scope: "read", tenantId: agencyA })
    .find(t => t.name === "getBooking");
  assert.ok(getBooking, "getBooking must be offered to the reservations module");
  const other = JSON.parse(await getBooking!.run({ bookingId: bookingB }, { tenantId: agencyA, runId: uuid(), agentId: "owner-assistant" }));
  assert.equal(other.error, "NOT_FOUND", "another DMC's booking must not be readable");

  const own = await req("/api/ai/assistant/conversations/" + cDmcA, dmcA);
  assert.equal(own.status, 200, "a DMC user reads their own conversation");
  assert.equal(own.body.id, cDmcA);

  const otherConv = await req("/api/ai/assistant/conversations/" + cDmcB, dmcA);
  assert.equal(otherConv.status, 404, "another DMC's conversation is 404");

  const list = await req("/api/ai/assistant/conversations", dmcA);
  const ids = list.body.items.map((c: any) => c.id);
  assert.ok(ids.includes(cDmcA));
  assert.ok(!ids.includes(cDmcB), "another DMC's conversation is not listed");

  const before = await messageCount(cDmcB);
  const cont = await req("/api/ai/assistant/conversations/" + cDmcB + "/messages", dmcA, "POST", { text: "peek" });
  assert.equal(cont.status, 404);
  assert.equal(await messageCount(cDmcB), before);
});

test("S1-176c: an operator has no side door into a tenant's conversation", { skip }, async () => {
  const readA = await req("/api/ai/assistant/conversations/" + cDmcA, admin);
  assert.equal(readA.status, 404, "system_admin cannot read a DMC conversation");
  const readB = await req("/api/ai/assistant/conversations/" + cDmcB, admin);
  assert.equal(readB.status, 404);

  const list = await req("/api/ai/assistant/conversations", admin);
  const ids = list.body.items.map((c: any) => c.id);
  assert.ok(!ids.includes(cDmcA) && !ids.includes(cDmcB), "operator list holds no tenant conversations");

  const before = await messageCount(cDmcA);
  const cont = await req("/api/ai/assistant/conversations/" + cDmcA + "/messages", admin, "POST", { text: "side door" });
  assert.equal(cont.status, 404, "system_admin cannot continue a DMC conversation");
  assert.equal(await messageCount(cDmcA), before);
});
