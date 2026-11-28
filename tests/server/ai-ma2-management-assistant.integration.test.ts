import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { checkCriticalThresholds } from "../../server/ai/alerts";
import { decideApproval, registerApprovalHandler } from "../../server/ai/approvals";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
let db: Pool;
before(() => { if (!skip) db = new Pool({ connectionString: url }); });
after(async () => { if (!skip) await db.end(); });

const truncate = () => db.query(`TRUNCATE owner_notifications, owner_notification_deliveries, notify_rules, email_outbox,
  approval_votes, approval_queue, bookings, inventory_daily, rate_plans, rooms, hotels, ai_runs, ai_jobs, users, agencies CASCADE`);

beforeEach(async () => { if (!skip) await truncate(); });

async function stockChain() {
  const master = (await db.query("INSERT INTO agencies(name,type) VALUES ('MA2 master','master') RETURNING id")).rows[0].id;
  const hotel = (await db.query("INSERT INTO hotels(owner_agency_id,name,location) VALUES ($1,'MA2 hotel','Antalya') RETURNING id", [master])).rows[0].id;
  const room = (await db.query("INSERT INTO rooms(hotel_id,name) VALUES ($1,'Standard') RETURNING id", [hotel])).rows[0].id;
  const plan = (await db.query("INSERT INTO rate_plans(room_id,board_name,currency) VALUES ($1,'BB','EUR') RETURNING id", [room])).rows[0].id;
  return { master, hotel, plan };
}

async function subAgency(creditLimitEur: number | null) {
  const { hotel, plan } = await stockChain();
  const sub = (await db.query("INSERT INTO agencies(name,type,credit_limit_eur) VALUES ('MA2 sub','sub',$1) RETURNING id", [creditLimitEur])).rows[0].id;
  return { sub, hotel, plan };
}

const withOwner = async (fn: () => Promise<void>) => {
  const prev = process.env.OWNER_EMAIL;
  process.env.OWNER_EMAIL = "owner@example.com";
  try { await fn(); } finally { if (prev === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = prev; }
};

test("S1-204b an owner-only (loss-making) approval applies only for the system administrator", { skip }, async () => {
  const approvalId = (await db.query(
    `INSERT INTO approval_queue(agent_id,action,payload,summary,risk,amount_eur,owner_only)
     VALUES ('accounting','ma2Refund','{}'::jsonb,'Refund 900 EUR (loss-making)','high',900,true) RETURNING id`)).rows[0].id;
  const owner = (await db.query("INSERT INTO users(email,password_hash,role) VALUES ('owner@example.com','x','system_admin') RETURNING id")).rows[0].id;
  const backOffice = (await db.query("INSERT INTO users(email,password_hash,role) VALUES ('bo@example.com','x','back_office') RETURNING id")).rows[0].id;
  let applied = 0;
  registerApprovalHandler("ma2Refund", async () => { applied++; });

  await assert.rejects(decideApproval(db, approvalId, backOffice, "approve", { role: "back_office" }), /NOT_OWNER/,
    "a back-office approval of a loss-making action is refused");
  const untouched = (await db.query("SELECT state, (SELECT count(*)::int FROM approval_votes WHERE approval_id=$1) AS votes FROM approval_queue WHERE id=$1", [approvalId])).rows[0];
  assert.equal(untouched.state, "pending");
  assert.equal(untouched.votes, 0, "the refused approver writes no vote");
  assert.equal(applied, 0, "the action did not run");

  const decided = await decideApproval(db, approvalId, owner, "approve", { role: "system_admin" });
  assert.equal(decided?.state, "approved");
  assert.equal(applied, 1, "the owner's own approval applies the action once");
  const again = await decideApproval(db, approvalId, owner, "approve", { role: "system_admin" });
  assert.equal(again?.state, "approved");
  assert.equal(applied, 1, "approving twice never runs the action twice");
});

test("S1-205a a sub-agency credit breach raises one panel alert and one owner e-mail per day", { skip }, async () => {
  await withOwner(async () => {
    const { sub, hotel, plan } = await subAgency(1000);
    await db.query(
      `INSERT INTO bookings(booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,status,guest_first_name,guest_last_name)
       VALUES ('MA2-1',$1,$2,$3,'2026-12-01','2026-12-03',1,950,'EUR','approved','Ada','Yilmaz')`, [sub, hotel, plan]);

    const first = await checkCriticalThresholds(db, { now: new Date("2026-11-25T06:00:00Z") });
    const credit = first.alerts.filter(a => a.kind === "credit");
    assert.equal(credit.length, 1, "the 95% credit usage is a critical breach");
    assert.match(credit[0].summary, /Kredi limiti kritik/);

    const panel = (await db.query("SELECT kind, summary, channel FROM owner_notifications")).rows;
    assert.equal(panel.length, 1, "the panel shows exactly one alert");
    assert.equal(panel[0].kind, "alert");
    assert.equal(panel[0].channel, "instant", "a critical threshold is always an immediate alert");
    const mail = (await db.query("SELECT kind, to_address, subject FROM email_outbox")).rows;
    assert.equal(mail.length, 1, "the owner gets one e-mail");
    assert.equal(mail[0].kind, "owner_alert");
    assert.equal(mail[0].to_address, "owner@example.com");

    const second = await checkCriticalThresholds(db, { now: new Date("2026-11-25T09:00:00Z") });
    assert.equal(second.alerts.filter(a => a.kind === "credit").length, 0, "the same breach does not alert twice in one day");
    assert.equal((await db.query("SELECT count(*)::int AS n FROM owner_notifications")).rows[0].n, 1);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM email_outbox")).rows[0].n, 1);
  });
});

test("S1-205b an allotment that fell to the critical threshold raises a panel alert and one owner e-mail", { skip }, async () => {
  await withOwner(async () => {
    const { plan } = await stockChain();
    await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment,reserved) VALUES ($1,'2026-12-05',100,4,2)", [plan]);

    const result = await checkCriticalThresholds(db, { now: new Date("2026-11-25T06:00:00Z") });
    const allotment = result.alerts.filter(a => a.kind === "allotment");
    assert.equal(allotment.length, 1, "2 free rooms is at the critical threshold");
    assert.match(allotment[0].summary, /Kontenjan kritik/);

    const panel = (await db.query("SELECT kind, summary FROM owner_notifications")).rows;
    assert.equal(panel.length, 1);
    assert.equal(panel[0].kind, "alert");
    assert.match(panel[0].summary, /Kontenjan kritik/);
    const mail = (await db.query("SELECT to_address FROM email_outbox WHERE kind='owner_alert'")).rows;
    assert.equal(mail.length, 1);
    assert.equal(mail[0].to_address, "owner@example.com");
  });
});
