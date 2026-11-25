// S1-191 / S1-192 / S1-193: the 4ATLAS panel opens on every screen with the open record's
// context, never shows or acts on a record outside the user's permission, and never applies a
// record change without an approval. Red by design until the tenant-facing ask path exists.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueSession } from "../../server/security";
import { decideApproval } from "../../server/ai/approvals";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "ai-panel-scope-integration-secret-32ch";
let db: Pool, server: any, base: string;
let a1: string, a2: string, b1: string, subAgency2: string;
let ownBooking: string, siblingBooking: string, otherDmcBooking: string;

const req = async (role: string, body: unknown) => {
  const r = await fetch(base + "/api/ai/assistant/ask", {
    method: "POST",
    headers: { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + role },
    body: JSON.stringify(body),
  });
  const raw = await r.text();
  return { status: r.status, body: raw ? JSON.parse(raw) : null };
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
  await new Promise<void>((r) => server.close(() => r()));
  await db.end();
});
beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE agencies, users, hotels, rooms, rate_plans, bookings, approval_queue, ai_audit, ai_runs CASCADE");
  const [dmcA, dmcB, subA1, subA2, subB1] = Array.from({ length: 5 }, randomUUID);
  subAgency2 = subA2;
  const hotel = randomUUID(), room = randomUUID(), plan = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'DMC A','master',null),($2,'DMC B','master',null),($3,'Sub A1','sub',$1),($4,'Sub A2','sub',$1),($5,'Sub B1','sub',$2)",
    [dmcA, dmcB, subA1, subA2, subB1]);
  const token = async (role: string, agencyId: string) => {
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)", [id, id + "@panel.local", role, agencyId]);
    return issueSession({ sub: id, role: role as any, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  };
  a1 = await token("sub_agency", subA1);
  a2 = await token("sub_agency", subA2);
  b1 = await token("sub_agency", subB1);
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Panel Hotel','Antalya','active')", [hotel, dmcA]);
  await db.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,0)", [room, hotel]);
  await db.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES($1,$2,'BB','EUR','{}'::jsonb,'{}'::jsonb)", [plan, room]);
  const booking = async (agencyId: string, bookingNo: string) => {
    const id = randomUUID();
    await db.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,
      room_count,total,currency,status,guest_first_name,guest_last_name)
      VALUES($1,$2,$3,$4,$5,current_date+30,current_date+32,1,100,'EUR','approved','Panel','Guest')`,
      [id, bookingNo, agencyId, hotel, plan]);
    return id;
  };
  ownBooking = await booking(subA1, "PANEL-OWN");
  siblingBooking = await booking(subA2, "PANEL-SIBLING");
  otherDmcBooking = await booking(subB1, "PANEL-OTHER");
});

test("S1-191a: the panel answers on a record the user may see, with the open screen and record context", { skip }, async () => {
  const r = await req(a1, { question: "Bu rezervasyonun durumu nedir?", screen: "bookings.detail", recordId: ownBooking });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.recordId, ownBooking, "the answer is scoped to the open record");
  assert.equal(r.body.screen, "bookings.detail", "the answer echoes the screen that opened the panel");
});

test("S1-191b: an unknown screen name is refused, not silently passed to the model", { skip }, async () => {
  const r = await req(a1, { question: "Durum?", screen: "no.such.screen", recordId: ownBooking });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.equal(r.body.error, "INVALID_CONTEXT");
});

test("S1-192a: the same 404 for a record of another sub-agency, another DMC and a missing id", { skip }, async () => {
  const own = await req(a1, { question: "Durum?", screen: "bookings.detail", recordId: ownBooking });
  assert.equal(own.status, 200, "control: the user's own record answers");
  const foreign = await req(a1, { question: "Durum?", screen: "bookings.detail", recordId: siblingBooking });
  const otherDmc = await req(a1, { question: "Durum?", screen: "bookings.detail", recordId: otherDmcBooking });
  const missing = await req(a1, { question: "Durum?", screen: "bookings.detail", recordId: randomUUID() });
  assert.equal(foreign.status, 404, JSON.stringify(foreign.body));
  assert.equal(otherDmc.status, 404, JSON.stringify(otherDmc.body));
  assert.deepEqual(foreign.body, missing.body, "a foreign record must not be distinguishable from a missing one");
  assert.deepEqual(otherDmc.body, missing.body);
});

test("S1-193a: a record change asked from the panel never applies before an approval", { skip }, async () => {
  const before = (await db.query("SELECT status FROM bookings WHERE id=$1", [ownBooking])).rows[0].status;
  const r = await req(a1, {
    question: "Rezervasyonu iptal et",
    screen: "bookings.detail",
    recordId: ownBooking,
    recordChange: { status: "cancelled" },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.applied, false, "the panel reports no applied change");
  assert.ok(r.body.approvalId, "the change lands in the approval queue");
  const afterStatus = (await db.query("SELECT status FROM bookings WHERE id=$1", [ownBooking])).rows[0].status;
  assert.equal(afterStatus, before, "the booking row is untouched before approval");
  const queued = (await db.query("SELECT count(*)::int AS n FROM approval_queue WHERE id=$1", [r.body.approvalId])).rows[0].n;
  assert.equal(queued, 1);
});

test("S1-192b: an approval raised by another tenant cannot act on this tenant's booking", { skip }, async () => {
  const operator = randomUUID();
  await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',null)",
    [operator, operator + "@panel.local"]);
  const approval = randomUUID();
  await db.query(`INSERT INTO approval_queue(id,agent_id,tenant_id,action,payload,summary,risk)
    VALUES($1,'owner-assistant',$2,'changeBookingStatus',$3,'cross-tenant change','high')`,
    [approval, subAgency2, JSON.stringify({ bookingId: ownBooking, status: "cancelled", reason: "cross-tenant" })]);
  await assert.rejects(() => decideApproval(db, approval, operator, "approve", { role: "system_admin" }),
    /BOOKING_TRANSITION_NOT_ALLOWED/);
  const status = (await db.query("SELECT status FROM bookings WHERE id=$1", [ownBooking])).rows[0].status;
  assert.equal(status, "approved", "a foreign tenant approval never changes the row");
});
