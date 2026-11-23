// AI3 (#549): S1-174 tests first.
// A record-changing assistant action is never applied without the user's own approval; a loss-making
// action may only be approved by the owner (operator).
//
// Contract implemented by step 2:
//   server/ai/assistant-actions.ts exports
//     proposeAssistantAction(db, {actorId, tenantId, scope, kind, bookingId, value, lossMaking?, reason?})
//       -> Promise<{approvalId: string}>
//       kind "booking_status" | "booking_price". Writes one approval_queue row (action
//       "assistant:<kind>", risk "high", owner_only = lossMaking) and NOTHING to bookings.
//       scope "read" throws SCOPE_FORBIDDEN; a booking outside tenantId throws NOT_FOUND.
//     decideAssistantAction(db, {approvalId, userId, tenantId, role, decision})
//       -> Promise<{state: "pending"|"approved"|"rejected"|"expired"} | null>
//       null = not visible to this user (HTTP 404). owner_only + role !== "system_admin" throws NOT_OWNER.
//       On approve the change is applied exactly once and audited in audit_logs with action
//       "assistant:<kind>" and after.on_behalf_of = the proposing actor.
//     registerAssistantActionHandlers()
//   server/ai/tools/user.ts: userTools(db) exposes "proposeBookingChange" (risk "high", module
//   "reservations"), so a read_action assistant can propose but never write; scope "read" does not
//   get the tool at all.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
let db: Pool;

const agencyA = "1a300000-0000-4000-8000-000000000001";
const agencyB = "1a300000-0000-4000-8000-000000000002";
const hotelA = "1a300000-0000-4000-8000-000000000011";
const roomA = "1a300000-0000-4000-8000-000000000021";
const rateA = "1a300000-0000-4000-8000-000000000031";
const bookingA = "1a300000-0000-4000-8000-000000000041";
const bookingB = "1a300000-0000-4000-8000-000000000042";
const userA1 = "1a300000-0000-4000-8000-000000000051";
const userA2 = "1a300000-0000-4000-8000-000000000052";
const userB1 = "1a300000-0000-4000-8000-000000000053";

const actions = () => import("../../server/ai/assistant-actions");

const booking = (id: string, agency: string, no: string, total = 120) =>
  db.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES($1,$2,$3,$4,$5,'2026-12-01','2026-12-03',1,$6,'EUR','approved','Ada','Lovelace')`,
    [id, no, agency, hotelA, rateA, total]);

const propose = (input: Record<string, unknown>) => ({
  actorId: userA1, tenantId: agencyA, scope: "read_action", kind: "booking_status",
  bookingId: bookingA, value: "cancelled", reason: "guest asked", ...input,
});

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
});
after(async () => { if (!skip) await db.end() });

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE bookings,rate_plans,rooms,hotels,agencies,approval_queue,approval_votes,audit_logs,booking_status_history CASCADE");
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'AI3 DMC A','master'),($2,'AI3 DMC B','master')", [agencyA, agencyB]);
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'AI3 Hotel A','Antalya','active')", [hotelA, agencyA]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [roomA, hotelA]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'AI3','EUR')", [rateA, roomA]);
  await db.query("INSERT INTO users(id,agency_id,email,role,password_hash) VALUES($1,$2,'ai3-a1@example.test','master_agency','x'),($3,$2,'ai3-a2@example.test','master_agency','x'),($4,$5,'ai3-b1@example.test','master_agency','x')",
    [userA1, agencyA, userA2, userB1, agencyB]);
  await booking(bookingA, agencyA, "AI3-A-1");
  await booking(bookingB, agencyB, "AI3-B-1");
  const { registerAssistantActionHandlers } = await actions();
  registerAssistantActionHandlers();
});

test("S1-174a: a proposed status change only lands in the approval queue, never in bookings", async () => {
  const { proposeAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, propose({}) as any);
  const row = (await db.query("SELECT action,tenant_id,state,risk,owner_only,payload FROM approval_queue WHERE id=$1", [approvalId])).rows[0];
  assert.equal(row.action, "assistant:booking_status");
  assert.equal(row.tenant_id, agencyA);
  assert.equal(row.state, "pending");
  assert.equal(row.risk, "high");
  assert.equal(row.owner_only, false);
  assert.equal(row.payload.actorId, userA1);
  assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [bookingA])).rows[0].status, "approved");
});

test("S1-174b: approving applies the change once and audits 'via assistant on behalf of' the user", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, propose({}) as any);
  const first = await decideAssistantAction(db, { approvalId, userId: userA1, tenantId: agencyA, role: "master_agency", decision: "approve" });
  assert.equal(first?.state, "approved");
  assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [bookingA])).rows[0].status, "cancelled");
  const audit = (await db.query("SELECT action,after FROM audit_logs WHERE entity_id=$1 AND action='assistant:booking_status'", [bookingA])).rows;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].after.via, "assistant");
  assert.equal(audit[0].after.on_behalf_of, userA1);
  // A second approve is a no-op: the queue item is already approved and the handler must not run again.
  const second = await decideAssistantAction(db, { approvalId, userId: userA1, tenantId: agencyA, role: "master_agency", decision: "approve" });
  assert.equal(second?.state, "approved");
  assert.equal(Number((await db.query("SELECT count(*) AS n FROM audit_logs WHERE entity_id=$1 AND action='assistant:booking_status'", [bookingA])).rows[0].n), 1);
});

test("S1-174c: rejecting an assistant proposal never applies it", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, propose({}) as any);
  const res = await decideAssistantAction(db, { approvalId, userId: userA1, tenantId: agencyA, role: "master_agency", decision: "reject" });
  assert.equal(res?.state, "rejected");
  assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [bookingA])).rows[0].status, "approved");
  assert.equal(Number((await db.query("SELECT count(*) AS n FROM audit_logs WHERE entity_id=$1 AND action LIKE 'assistant:%'", [bookingA])).rows[0].n), 0);
});

test("S1-174d: a loss-making proposal is owner_only and a DMC admin cannot approve it", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, propose({ kind: "booking_price", value: 80, lossMaking: true }) as any);
  assert.equal((await db.query("SELECT owner_only FROM approval_queue WHERE id=$1", [approvalId])).rows[0].owner_only, true);
  await assert.rejects(
    () => decideAssistantAction(db, { approvalId, userId: userA1, tenantId: agencyA, role: "master_agency", decision: "approve" }),
    /NOT_OWNER/);
  assert.equal((await db.query("SELECT total::float AS t FROM bookings WHERE id=$1", [bookingA])).rows[0].t, 120);
  const owner = await decideAssistantAction(db, { approvalId, userId: userA1, tenantId: agencyA, role: "system_admin", decision: "approve" });
  assert.equal(owner?.state, "approved");
  assert.equal((await db.query("SELECT total::float AS t FROM bookings WHERE id=$1", [bookingA])).rows[0].t, 80);
});

test("S1-174e: a read-only assistant cannot even propose a write", async () => {
  const { proposeAssistantAction } = await actions();
  const { toolsForUser } = await import("../../server/ai/agents/tools-map");
  const readTools = toolsForUser(db, { modules: ["reservations"], scope: "read", tenantId: agencyA });
  assert.equal(readTools.some((t: any) => t.name === "proposeBookingChange"), false);
  const actionTools = toolsForUser(db, { modules: ["reservations"], scope: "read_action", tenantId: agencyA });
  assert.equal(actionTools.some((t: any) => t.name === "proposeBookingChange"), true);
  await assert.rejects(() => proposeAssistantAction(db, propose({ scope: "read" }) as any), /SCOPE_FORBIDDEN/);
  assert.equal(Number((await db.query("SELECT count(*) AS n FROM approval_queue WHERE tenant_id=$1", [agencyA])).rows[0].n), 0);
});

test("S1-174f: another user or tenant cannot approve the proposal (404)", async () => {
  const { proposeAssistantAction, decideAssistantAction } = await actions();
  const { approvalId } = await proposeAssistantAction(db, propose({}) as any);
  assert.equal(await decideAssistantAction(db, { approvalId, userId: userB1, tenantId: agencyB, role: "master_agency", decision: "approve" }), null);
  assert.equal(await decideAssistantAction(db, { approvalId, userId: userA2, tenantId: agencyA, role: "master_agency", decision: "approve" }), null);
  assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [bookingA])).rows[0].status, "approved");
});
