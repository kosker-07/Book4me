// S1.12 / S1-120: guest data retention and irreversible anonymisation.
// At the end of the retention period the guest identity is overwritten with a fixed token; nationality,
// age and the financial rows (ledger, proforma) stay because they carry legal retention duties.
// The booking_guests immutability trigger (006) stays in force: only the retention job may overwrite
// names, and a normal UPDATE is still refused. Rules are per data category and country, with the country
// rule taking precedence over the default row.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "privacy-retention-secret-at-least-32";
// The scheduled worker must never race the assertions; the tests call the job explicitly.
process.env.PRIVACY_RETENTION_WORKER = "off";

// The fixed, non-reversible replacement token. A hash of the name would still be personal data.
const ANON = "[redacted]";

let pool: any, withTransaction: any, server: Server, base = "";
let retention: any = null;
const PW = "privacy-password-1";
const ids = {
  dmc: randomUUID(), hotel: randomUUID(), room: randomUUID(), plan: randomUUID(),
  admin: randomUUID(), backOffice: randomUUID(), dmcUser: randomUUID(),
  expired: randomUUID(), young: randomUUID(), already: randomUUID(), country: randomUUID(), del: randomUUID()
};
let ledgerEntry = "";

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await res.text();
  let json: unknown;
  try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, body: json };
}

const login = async (email: string) => {
  const r = await call("POST", "/api/auth/login", { email, password: PW });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return (r.body as { token: string }).token;
};

const runJob = async () => {
  assert.ok(retention, "server/privacy/retention.ts must export anonymiseExpiredGuestData");
  return retention.anonymiseExpiredGuestData(pool, new Date());
};

async function booking(id: string, no: string, daysAgo: number, nationality: string, first: string, last: string, email: string) {
  await pool.query(`INSERT INTO bookings(id,booking_no,agency_id,hotel_id,rate_plan_id,check_in,check_out,room_count,total,currency,
      status,guest_first_name,guest_last_name,guest_email,guest_phone,guest_nationality)
    VALUES($1,$2,$3,$4,$5,CURRENT_DATE - $6::int - 2,CURRENT_DATE - $6::int,1,200,'EUR','approved',$7,$8,$9,'+49 30 1234567',$10)`,
    [id, no, ids.dmc, ids.hotel, ids.plan, daysAgo, first, last, email, nationality]);
}

before(async () => {
  if (skip) return;
  ({ pool, withTransaction } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  retention = await import("../../server/privacy/retention").catch(() => null);
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  const { hashPassword } = await import("../../server/security");
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, bookings, booking_status_history, audit_logs,
    idempotency_keys, login_attempts, data_retention_rules CASCADE`);
  await pool.query("INSERT INTO agencies(id,name,type) VALUES($1,'Priv DMC','master')", [ids.dmc]);
  for (const [id, email, role, agency] of [
    [ids.admin, "admin-priv@test.local", "system_admin", null],
    [ids.backOffice, "bo-priv@test.local", "back_office", null],
    [ids.dmcUser, "dmc-priv@test.local", "master_agency", ids.dmc]
  ] as const)
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,$3,$4,$5)",
      [id, email, hashPassword(PW), role, agency]);
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Priv Hotel','Antalya','active')",
    [ids.hotel, ids.dmc]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name,max_adults,max_children) VALUES($1,$2,'Standard',2,1)", [ids.room, ids.hotel]);
  await pool.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [ids.plan, ids.room, JSON.stringify({ freeUntilDays: 7, penaltyType: "nights", penaltyValue: 1, noShowPenaltyType: "percent", noShowPenaltyValue: 100 }),
      JSON.stringify({ dueDaysBeforeCheckIn: 14 })]);

  // Test rule only: the migration seeds nothing, so each case sets the period it needs.
  await pool.query(`INSERT INTO data_retention_rules(category,country_code,retain_days,action,legal_hold_days)
    VALUES('guest_identity',NULL,30,'anonymise',0)`);
  // Country law wins over the default: Türkiye keeps identity for 10 years in this test.
  await pool.query(`INSERT INTO data_retention_rules(category,country_code,retain_days,action,legal_hold_days)
    VALUES('guest_identity','TR',3650,'anonymise',0)`);

  await booking(ids.expired, "B4B-PRIV-EXPIRED", 400, "DE", "Zeynep", "Kaya", "zeynep.kaya@example.test");
  await booking(ids.young, "B4B-PRIV-YOUNG", 5, "DE", "Elif", "Demir", "elif.demir@example.test");
  await booking(ids.already, "B4B-PRIV-ALREADY", 400, "DE", "Mehmet", "Yilmaz", "mehmet.yilmaz@example.test");
  // The country column is set on the booking; the lead guest agrees.
  await booking(ids.country, "B4B-PRIV-COUNTRY", 400, "TR", "Ayse", "Ozturk", "ayse.ozturk@example.test");

  await pool.query(`INSERT INTO booking_guests(booking_id,guest_index,first_name,last_name,guest_type,age,nationality,is_lead)
    VALUES($1,0,'Zeynep','Kaya','adult',NULL,'DE',true),($1,1,'Can','Kaya','child',7,'DE',false)`, [ids.expired]);
  await pool.query(`INSERT INTO booking_guests(booking_id,guest_index,first_name,last_name,guest_type,age,nationality,is_lead)
    VALUES($1,0,'Elif','Demir','adult',NULL,'DE',true)`, [ids.young]);
  await pool.query(`INSERT INTO booking_guests(booking_id,guest_index,first_name,last_name,guest_type,age,nationality,is_lead)
    VALUES($1,0,'Ayse','Ozturk','adult',NULL,'TR',true)`, [ids.country]);

  // Already anonymised: the timestamp marks the booking as done, so the job must skip it.
  await pool.query(`UPDATE bookings SET guest_first_name=$2,guest_last_name=$2,guest_email=NULL,
      guest_data_anonymised_at=now() - interval '1 day' WHERE id=$1`, [ids.already, ANON]);

  // Financial rows are legal records: they must survive untouched.
  await withTransaction(async (client: any) => {
    const entry = await client.query(`INSERT INTO ledger_entries(book_owner_id,booking_id,kind,currency,description)
      VALUES(NULL,$1,'booking','EUR','Priv retention test') RETURNING id`, [ids.expired]);
    ledgerEntry = entry.rows[0].id;
    await client.query(`INSERT INTO ledger_lines(entry_id,party_kind,party_agency_id,debit,credit)
      VALUES($1,'dmc',$2,200,0),($1,'platform_revenue',NULL,0,200)`, [ledgerEntry, ids.dmc]);
  });
  await pool.query(`INSERT INTO proformas(booking_id,number,year,seq,version,booking_status,payment_currency,payment_amount,
      contract_currency,contract_amount,seller_legal_name,issued_by,pdf,sha256)
    VALUES($1,'PRIV-2026-1',2026,1,1,'approved','EUR',200,'EUR',180,'Priv Seller',$2,decode('00','hex'),$3)`,
    [ids.expired, ids.admin, "a".repeat(64)]);
});

// S1-120a: the expired booking loses its guest identity, the ledger and proforma rows stay intact.
test("S1-120a expired booking is anonymised and the ledger and proforma rows are untouched", { skip }, async () => {
  const ledgerBefore = (await pool.query("SELECT entry_id,party_kind,party_agency_id,debit,credit FROM ledger_lines WHERE entry_id=$1 ORDER BY id", [ledgerEntry])).rows;
  const proformaBefore = (await pool.query("SELECT booking_id,number,version,payment_amount,sha256 FROM proformas WHERE booking_id=$1", [ids.expired])).rows;

  const result = await runJob();
  assert.equal(result.bookings, 1, `only the expired booking is due: ${JSON.stringify(result)}`);
  assert.equal(result.guests, 2, "both guest rows of the expired booking are anonymised");

  const b = (await pool.query(`SELECT guest_first_name,guest_last_name,guest_email,guest_phone,guest_nationality,guest_data_anonymised_at
    FROM bookings WHERE id=$1`, [ids.expired])).rows[0];
  assert.equal(b.guest_first_name, ANON, "a fixed token, not a hash of the name");
  assert.equal(b.guest_last_name, ANON);
  assert.equal(b.guest_email, null, "contact details are personal data too");
  assert.equal(b.guest_phone, null, "the phone number is cleared with the e-mail");
  assert.equal(b.guest_nationality, "DE", "nationality is kept");
  assert.ok(b.guest_data_anonymised_at, "the booking records when it was anonymised");

  const guests = (await pool.query(`SELECT first_name,last_name,nationality,guest_type,age
    FROM booking_guests WHERE booking_id=$1 ORDER BY guest_index`, [ids.expired])).rows;
  assert.deepEqual(guests.map((g: any) => g.first_name), [ANON, ANON], "every guest row is overwritten");
  assert.deepEqual(guests.map((g: any) => g.last_name), [ANON, ANON]);
  assert.deepEqual(guests.map((g: any) => g.nationality.trim()), ["DE", "DE"], "nationality is kept");
  assert.equal(guests[1].guest_type, "child");
  assert.equal(guests[1].age, 7, "age is kept");

  assert.deepEqual((await pool.query("SELECT entry_id,party_kind,party_agency_id,debit,credit FROM ledger_lines WHERE entry_id=$1 ORDER BY id", [ledgerEntry])).rows,
    ledgerBefore, "ledger lines are unchanged");
  assert.ok((await pool.query("SELECT 1 FROM ledger_entries WHERE id=$1", [ledgerEntry])).rowCount, "the ledger entry still exists");
  assert.deepEqual((await pool.query("SELECT booking_id,number,version,payment_amount,sha256 FROM proformas WHERE booking_id=$1", [ids.expired])).rows,
    proformaBefore, "the proforma is unchanged");
});

// S1-120b: a country-specific rule beats the default row.
test("S1-120b the country retention rule takes precedence over the default", { skip }, async () => {
  const result = await runJob();
  assert.equal(result.bookings, 1, `the TR booking must not expire under the default: ${JSON.stringify(result)}`);

  const expired = (await pool.query("SELECT guest_first_name FROM bookings WHERE id=$1", [ids.expired])).rows[0];
  assert.equal(expired.guest_first_name, ANON, "the DE booking follows the 30-day default");

  const country = (await pool.query("SELECT guest_first_name,guest_last_name,guest_data_anonymised_at FROM bookings WHERE id=$1", [ids.country])).rows[0];
  assert.equal(country.guest_first_name, "Ayse", "the TR rule (3650 days) wins over the default (30 days)");
  assert.equal(country.guest_last_name, "Ozturk");
  assert.equal(country.guest_data_anonymised_at, null);
});

// S1-120c: not-yet-expired and already-anonymised bookings are skipped, and a second run changes nothing.
test("S1-120c not-yet-expired and already-anonymised bookings are untouched and the job is idempotent", { skip }, async () => {
  const alreadyBefore = (await pool.query("SELECT guest_first_name,guest_data_anonymised_at FROM bookings WHERE id=$1", [ids.already])).rows[0];
  const auditBefore = (await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='privacy.guest_anonymised'")).rows[0].n;

  await runJob();
  const young = (await pool.query("SELECT guest_first_name,guest_last_name FROM bookings WHERE id=$1", [ids.young])).rows[0];
  assert.equal(young.guest_first_name, "Elif", "5 days past check-out is inside the 30-day period");
  assert.equal(young.guest_last_name, "Demir");
  const alreadyAfter = (await pool.query("SELECT guest_first_name,guest_data_anonymised_at FROM bookings WHERE id=$1", [ids.already])).rows[0];
  assert.deepEqual(alreadyAfter, alreadyBefore, "an already-anonymised booking is not touched again");

  const firstAudit = (await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='privacy.guest_anonymised'")).rows[0].n;
  assert.equal(firstAudit, auditBefore + 1, "one audit row per anonymised booking");

  const second = await runJob();
  assert.equal(second.bookings, 0, "a second run finds nothing to do");
  assert.equal(second.guests, 0);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='privacy.guest_anonymised'")).rows[0].n,
    firstAudit, "an empty run writes no audit row");
  assert.equal((await pool.query("SELECT guest_first_name FROM bookings WHERE id=$1", [ids.expired])).rows[0].guest_first_name, ANON);
});

// S1-120d: the narrow bypass belongs to the job; an ordinary UPDATE is still refused.
test("S1-120d a normal booking_guests UPDATE is still refused by the immutability trigger", { skip }, async () => {
  await assert.rejects(
    () => pool.query("UPDATE booking_guests SET first_name='Mallory' WHERE booking_id=$1 AND guest_index=0", [ids.expired]),
    (error: any) => error?.code === "42501",
    "an ordinary update must keep raising the 006 immutability error"
  );
  const row = (await pool.query("SELECT first_name FROM booking_guests WHERE booking_id=$1 AND guest_index=0", [ids.expired])).rows[0];
  assert.equal(row.first_name, "Zeynep", "the refused update changed nothing");
});

// S1-120e: only the platform operator manages retention rules; every change is audited.
test("S1-120e retention rules API is system_admin only and audited", { skip }, async () => {
  const admin = await login("admin-priv@test.local");
  const backOffice = await login("bo-priv@test.local");
  const dmc = await login("dmc-priv@test.local");
  const body = { rules: [{ category: "guest_identity", countryCode: "GR", retainDays: 120, action: "anonymise", legalHoldDays: 0 }] };

  for (const [who, token] of [["back-office", backOffice], ["DMC", dmc]] as const) {
    assert.equal((await call("GET", "/api/admin/privacy/retention-rules", undefined, token)).status, 403, `${who} may not read the rules`);
    assert.equal((await call("PUT", "/api/admin/privacy/retention-rules", body, token)).status, 403, `${who} may not write the rules`);
  }
  assert.equal((await call("GET", "/api/admin/privacy/retention-rules")).status, 401, "an anonymous caller is refused");

  const read = await call("GET", "/api/admin/privacy/retention-rules", undefined, admin);
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const seeded = (read.body as any).rules as any[];
  assert.ok(seeded.some(r => r.category === "guest_identity" && r.countryCode === null), `a default guest_identity rule is stored: ${JSON.stringify(seeded)}`);

  const put = await call("PUT", "/api/admin/privacy/retention-rules", body, admin);
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const afterPut = await call("GET", "/api/admin/privacy/retention-rules", undefined, admin);
  const gr = ((afterPut.body as any).rules as any[]).find(r => r.countryCode === "GR");
  assert.ok(gr, "the new country rule is stored");
  assert.equal(gr.retainDays, 120);
  assert.equal(gr.action, "anonymise");

  const audited = (await pool.query(`SELECT actor_id,entity_type,after FROM audit_logs
    WHERE action='privacy.retention_rules_updated' ORDER BY id DESC`)).rows[0];
  assert.ok(audited, "the rule change is audited");
  assert.equal(audited.actor_id, ids.admin);
  assert.equal(audited.entity_type, "data_retention_rules");
  assert.ok(JSON.stringify(audited.after).includes("GR"), "the audit row records the new rule");
  assert.ok(!JSON.stringify(audited.after).includes("Zeynep"), "no guest data in the rules audit");

  // Unknown action and a missing category are rejected.
  assert.equal((await call("PUT", "/api/admin/privacy/retention-rules",
    { rules: [{ category: "guest_identity", countryCode: "GR", retainDays: 10, action: "drop", legalHoldDays: 0 }] }, admin)).status, 400);
  assert.equal((await call("PUT", "/api/admin/privacy/retention-rules", { rules: [{ retainDays: 10, action: "anonymise" }] }, admin)).status, 400);
});

// S1-120f: the anonymisation audit row must not carry personal data.
test("S1-120f the anonymisation audit payload contains no guest name or contact detail", { skip }, async () => {
  await runJob();
  const rows = (await pool.query("SELECT entity_type,entity_id,after FROM audit_logs WHERE action='privacy.guest_anonymised'")).rows;
  assert.equal(rows.length, 1, "one audit row for the anonymised booking");
  const row = rows[0];
  assert.equal(row.entity_type, "booking");
  assert.equal(row.entity_id, ids.expired);
  const payload = JSON.stringify(row.after ?? {});
  for (const personal of ["Zeynep", "Kaya", "Can", "zeynep.kaya@example.test"])
    assert.ok(!payload.includes(personal), `audit payload must not include ${personal}: ${payload}`);
  assert.ok(payload.includes("guest_identity"), "the audit row names the data category");
});

// S1-120g: the `delete` action removes the guest rows and still anonymises the booking columns.
test("S1-120g a delete rule removes booking_guests rows, anonymises the booking and is audited", { skip }, async () => {
  await pool.query(`INSERT INTO data_retention_rules(category,country_code,retain_days,action,legal_hold_days)
    VALUES('guest_identity','NL',30,'delete',0)`);
  await booking(ids.del, "B4B-PRIV-DELETE", 400, "NL", "Noah", "Jansen", "noah.jansen@example.test");
  await pool.query(`INSERT INTO booking_guests(booking_id,guest_index,first_name,last_name,guest_type,age,nationality,is_lead)
    VALUES($1,0,'Noah','Jansen','adult',NULL,'NL',true),($1,1,'Mila','Jansen','child',9,'NL',false)`, [ids.del]);

  const result = await runJob();
  assert.equal(result.bookings, 2, `the DE and NL bookings are due: ${JSON.stringify(result)}`);

  assert.equal((await pool.query("SELECT count(*)::int AS n FROM booking_guests WHERE booking_id=$1", [ids.del])).rows[0].n,
    0, "the delete action removes every guest row of the booking");
  const b = (await pool.query(`SELECT guest_first_name,guest_last_name,guest_email,guest_phone,guest_nationality,guest_data_anonymised_at
    FROM bookings WHERE id=$1`, [ids.del])).rows[0];
  assert.equal(b.guest_first_name, ANON);
  assert.equal(b.guest_last_name, ANON);
  assert.equal(b.guest_email, null);
  assert.equal(b.guest_phone, null);
  assert.equal(b.guest_nationality, "NL", "nationality is kept even when the rows are deleted");
  assert.ok(b.guest_data_anonymised_at);

  const auditRow = (await pool.query("SELECT after FROM audit_logs WHERE action='privacy.guest_anonymised' AND entity_id=$1", [ids.del])).rows[0];
  assert.ok(auditRow, "the delete is audited");
  assert.equal((auditRow.after as any).action, "delete");
  assert.ok(!JSON.stringify(auditRow.after).includes("Noah"), "the audit payload carries no guest name");
});

// S1-120h: audit_logs.actor_id may only be NULL for system privacy actions.
test("S1-120h a NULL-actor audit row is refused for a non-privacy action", { skip }, async () => {
  await assert.rejects(
    () => pool.query(`INSERT INTO audit_logs(actor_id,agency_id,action,entity_type,entity_id)
      VALUES(NULL,NULL,'booking.created','booking','x')`),
    (error: any) => error?.code === "23514",
    "a user-written audit row still needs an actor"
  );
  await pool.query(`INSERT INTO audit_logs(actor_id,agency_id,action,entity_type,entity_id)
    VALUES(NULL,NULL,'privacy.system_note','booking','x')`);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='privacy.system_note' AND actor_id IS NULL")).rows[0].n,
    1, "system privacy actions may be written without an actor");
});

// S1-120i: owner decision 25 Nov 2026 — guest identity is kept 48 months (1461 days) after check-out.
const freshMigrate = async () => {
  await pool.query("DELETE FROM data_retention_rules");
  const sql = await readFile(new URL("../../server/migrations/114_guest_data_retention.sql", import.meta.url), "utf8");
  await pool.query(sql);
};

test("S1-120i after a fresh migrate a booking 1460 days past check-out is untouched", { skip }, async () => {
  await freshMigrate();
  const seeded = (await pool.query(`SELECT retain_days,action FROM data_retention_rules
    WHERE category='guest_identity' AND country_code IS NULL`)).rows;
  assert.deepEqual(seeded.map((r: any) => ({ retain_days: r.retain_days, action: r.action })),
    [{ retain_days: 1461, action: "anonymise" }], "48 months = 4 x 365 + 1 leap day");

  const id = randomUUID();
  await booking(id, "B4B-PRIV-1460", 1460, "DE", "Lena", "Fischer", "lena.fischer@example.test");
  const result = await runJob();
  assert.equal(result.bookings, 0, "1460 days is inside the 48-month period");
  assert.equal(result.guests, 0);

  const row = (await pool.query(`SELECT guest_first_name,guest_last_name,guest_email,guest_phone,guest_data_anonymised_at
    FROM bookings WHERE id=$1`, [id])).rows[0];
  assert.equal(row.guest_first_name, "Lena", "the identity stays before the period ends");
  assert.equal(row.guest_last_name, "Fischer");
  assert.equal(row.guest_email, "lena.fischer@example.test");
  assert.equal(row.guest_phone, "+49 30 1234567");
  assert.equal(row.guest_data_anonymised_at, null, "the booking is not stamped");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='privacy.guest_anonymised'")).rows[0].n,
    0, "no audit row when nothing is anonymised");
});

test("S1-120j after a fresh migrate a booking 1462 days past check-out is anonymised", { skip }, async () => {
  await freshMigrate();
  const id = randomUUID();
  await booking(id, "B4B-PRIV-1462", 1462, "DE", "Lena", "Fischer", "lena.fischer@example.test");
  const result = await runJob();
  assert.equal(result.bookings, 1, `1462 days is past the 48-month period: ${JSON.stringify(result)}`);

  const row = (await pool.query(`SELECT guest_first_name,guest_last_name,guest_email,guest_data_anonymised_at
    FROM bookings WHERE id=$1`, [id])).rows[0];
  assert.equal(row.guest_first_name, ANON, "the identity is irreversibly overwritten");
  assert.equal(row.guest_last_name, ANON);
  assert.equal(row.guest_email, null);
  assert.ok(row.guest_data_anonymised_at, "the booking records when it was anonymised");
});
// S1-120k: system privacy audit rows (no user actor) are visible to the operator audit API.
test("S1-120k the system anonymisation audit row is visible in the operator audit API", { skip }, async () => {
  await runJob();
  const admin = await login("admin-priv@test.local");
  const dmc = await login("dmc-priv@test.local");

  const audit = await call("GET", "/api/admin/audit?action=privacy.guest_anonymised", undefined, admin);
  assert.equal(audit.status, 200, JSON.stringify(audit.body));
  const items = (audit.body as any).items as any[];
  assert.equal(items.length, 1, `the system audit row must be listed: ${JSON.stringify(audit.body)}`);
  assert.equal(items[0].action, "privacy.guest_anonymised");
  assert.equal(items[0].actor_id, null, "the row keeps its null actor");
  assert.equal((audit.body as any).total, 1, "the total counts the null-actor row");

  const dmcAudit = await call("GET", "/api/dmc/audit?action=privacy.guest_anonymised", undefined, dmc);
  assert.equal(dmcAudit.status, 200, JSON.stringify(dmcAudit.body));
  assert.equal((dmcAudit.body as any).total, 0, "a DMC never sees the platform system row");
});

// S1-120l: a rule change during a batch must stop the stale rule from being applied.
test("S1-120l a rule change during a batch is honoured before each booking", { skip }, async () => {
  let mutated = false;
  const proxy = {
    query: async (text: string, params?: unknown[]) => {
      if (!mutated && /FROM bookings/.test(text)) {
        mutated = true;
        await pool.query(`UPDATE data_retention_rules SET retain_days = 3650
          WHERE category = 'guest_identity' AND country_code IS NULL`);
      }
      return pool.query(text, params);
    }
  };
  const result = await retention.anonymiseExpiredGuestData(proxy, new Date());
  assert.ok(mutated, "the test changed the default rule after the batch loaded it");
  assert.equal(result.bookings, 0, `nothing may be anonymised under the stale rule: ${JSON.stringify(result)}`);
  const b = (await pool.query("SELECT guest_first_name,guest_email FROM bookings WHERE id=$1", [ids.expired])).rows[0];
  assert.equal(b.guest_first_name, "Zeynep", "the guest identity survives under the corrected rule");
  assert.equal(b.guest_email, "zeynep.kaya@example.test");
});

// S1-120m: one rule per category and country, even under concurrent creation.
test("S1-120m the database refuses a second rule for the same category and country", { skip }, async () => {
  const admin = await login("admin-priv@test.local");
  const body = (days: number) => ({ rules: [{ category: "guest_identity", countryCode: "GR", retainDays: days, action: "anonymise", legalHoldDays: 0 }] });
  const both = await Promise.all([
    call("PUT", "/api/admin/privacy/retention-rules", body(100), admin),
    call("PUT", "/api/admin/privacy/retention-rules", body(200), admin)
  ]);
  for (const r of both) assert.equal(r.status, 200, JSON.stringify(r.body));
  const rows = (await pool.query(`SELECT retain_days FROM data_retention_rules
    WHERE category='guest_identity' AND country_code='GR'`)).rows;
  assert.equal(rows.length, 1, "concurrent rule creation leaves exactly one row");
  assert.ok([100, 200].includes(Number(rows[0].retain_days)), "the surviving rule is one of the two written");

  await assert.rejects(
    () => pool.query(`INSERT INTO data_retention_rules(category,country_code,retain_days,action)
      VALUES('guest_identity','GR',300,'anonymise')`),
    (error: any) => error?.code === "23505",
    "a direct duplicate insert is refused by the unique key"
  );
});
