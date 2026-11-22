// AI1 (S1.20 rules): S1-170 the assistant reaches only screens and records inside the asking user's
// effective permission; S1-171 the assistant scope is a subset of the user's scope.
// Contract implemented by step 2:
//   server/ai/assistant-scope.ts : ASSISTANT_SCOPES, narrowScope, scopeAllowsRisk, TOOL_MODULES
//   server/ai/agents/tools-map.ts: toolsForUser(db, {modules, scope, tenantId})
// Tenant-scoped tools must read only the asking user's agency and answer NOT_FOUND for any other row.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import { Pool } from "pg";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
let db: Pool;

const agencyA = "1a000000-0000-4000-8000-000000000001";
const agencyB = "1a000000-0000-4000-8000-000000000002";
const hotelA = "1a000000-0000-4000-8000-000000000011";
const hotelB = "1a000000-0000-4000-8000-000000000012";
const roomA = "1a000000-0000-4000-8000-000000000021";
const roomB = "1a000000-0000-4000-8000-000000000022";
const rateA = "1a000000-0000-4000-8000-000000000031";
const rateB = "1a000000-0000-4000-8000-000000000032";
const bookingA = "1a000000-0000-4000-8000-000000000041";
const bookingB = "1a000000-0000-4000-8000-000000000042";

const book = (id: string, agency: string, hotel: string, rate: string, no: string) =>
  db.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
    VALUES($1,$2,$3,$4,$5,'2026-12-01','2026-12-03',1,120,'EUR','approved','Ada','Lovelace')`, [id, no, agency, hotel, rate]);

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
});
after(async () => { if (!skip) await db.end() });
beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE bookings,rate_plans,rooms,hotels,agencies CASCADE");
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'AI1 DMC A','master'),($2,'AI1 DMC B','master')", [agencyA, agencyB]);
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'AI1 Hotel A','Antalya','active'),($3,$4,'AI1 Hotel B','Antalya','active')", [hotelA, agencyA, hotelB, agencyB]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double'),($3,$4,'Double')", [roomA, hotelA, roomB, hotelB]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency) VALUES($1,$2,'AI1','EUR'),($3,$4,'AI1','EUR')", [rateA, roomA, rateB, roomB]);
  await book(bookingA, agencyA, hotelA, rateA, "AI1-A-1");
  await book(bookingB, agencyB, hotelB, rateB, "AI1-B-1");
});

const assistantScope = () => import("../../server/ai/assistant-scope");
const toolsMap = () => import("../../server/ai/agents/tools-map");
const ctx = (tenantId: string | null) => ({ tenantId, runId: uuid(), agentId: "owner-assistant" });
const names = (tools: Array<{ name: string }>) => tools.map(t => t.name);

test("S1-171a: a read-only assistant cannot write", { skip }, async () => {
  const { toolsForUser } = await toolsMap();
  const read = names(toolsForUser(db, { modules: ["hotel", "transfer", "flight", "tour", "finance", "reservations", "reports", "agent", "crm"], scope: "read", tenantId: agencyA }));
  assert.ok(read.includes("getBooking"));
  assert.ok(!read.includes("draftReply"), "read scope must not offer draftReply");
  assert.ok(!read.includes("flagBooking"));
  assert.ok(!read.includes("changeBookingStatus"));

  const draft = names(toolsForUser(db, { modules: ["hotel", "transfer", "flight", "tour", "finance", "reservations", "reports", "agent", "crm"], scope: "read_draft", tenantId: agencyA }));
  assert.ok(draft.includes("draftReply"), "read_draft may prepare a draft");
  assert.ok(!draft.includes("changeBookingStatus"), "read_draft still cannot execute");

  const action = names(toolsForUser(db, { modules: ["hotel", "transfer", "flight", "tour", "finance", "reservations", "reports", "agent", "crm"], scope: "read_action", tenantId: agencyA }));
  assert.ok(action.includes("changeBookingStatus"), "read_action may offer an approved action");
});

test("S1-171b: the assistant scope is a subset of the user's, never wider", { skip }, async () => {
  const { narrowScope, scopeAllowsRisk, ASSISTANT_SCOPES } = await assistantScope();
  assert.deepEqual([...ASSISTANT_SCOPES], ["read", "read_draft", "read_action"]);
  assert.equal(narrowScope("read", "read_action"), "read");
  assert.equal(narrowScope("read", "read_draft"), "read");
  assert.equal(narrowScope("read_draft", "read_action"), "read_draft");
  assert.equal(narrowScope("read_draft", "read"), "read");
  assert.equal(narrowScope("read_action", "read_draft"), "read_draft");
  assert.equal(scopeAllowsRisk("read", "low"), true);
  assert.equal(scopeAllowsRisk("read", "medium"), false);
  assert.equal(scopeAllowsRisk("read_draft", "medium"), true);
  assert.equal(scopeAllowsRisk("read_draft", "high"), false);
  assert.equal(scopeAllowsRisk("read_action", "high"), true);
});

test("S1-170a: a screen outside the user's effective modules is not offered", { skip }, async () => {
  const { toolsForUser } = await toolsMap();
  const tools = names(toolsForUser(db, { modules: ["reservations"], scope: "read", tenantId: agencyA }));
  assert.ok(tools.includes("getBooking"), "reservations module keeps booking reads");
  assert.ok(!tools.includes("getFinanceSummary"), "finance screen must be denied without the finance module");
  assert.ok(!tools.includes("listDmcCredit"), "finance screen must be denied without the finance module");
  assert.ok(!tools.includes("getInboxEmail"), "mail screen must be denied without its module");
});

test("S1-170b: a record of another tenant is NOT_FOUND for the user's assistant", { skip }, async () => {
  const { toolsForUser } = await toolsMap();
  const getBooking = toolsForUser(db, { modules: ["reservations"], scope: "read", tenantId: agencyA })
    .find(t => t.name === "getBooking");
  assert.ok(getBooking, "getBooking must be offered");

  const own = JSON.parse(await getBooking!.run({ bookingId: bookingA }, ctx(agencyA)));
  assert.equal(own.error, undefined);
  assert.equal(own.id, bookingA);

  const other = JSON.parse(await getBooking!.run({ bookingId: bookingB }, ctx(agencyA)));
  assert.equal(other.error, "NOT_FOUND", "another agency's booking must not be readable");
});
