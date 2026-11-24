// S4-010 / S4-019 / S4-020 (#318 step 1) — supplier call log, performance report, threshold alert.
// Tests first (R7): the implementation lands in #318 step 2. CI never calls Hotelbeds: fetch is mocked.
//
// Contract the implementation must satisfy:
//
//   migration 090_supplier_call_log.sql
//     table supplier_call_log (
//       id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
//       supplier text NOT NULL,
//       operation text NOT NULL,
//       outcome text NOT NULL CHECK (outcome IN ('ok','error','timeout')),
//       status_code integer NULL,
//       duration_ms integer NOT NULL,
//       created_at timestamptz NOT NULL DEFAULT now()
//     )
//     index on (created_at)
//     platform_settings.supplier_late_call_threshold_percent numeric NOT NULL DEFAULT 20
//
//   module server/suppliers/call-log.ts
//     export type SupplierCallOutcome = "ok" | "error" | "timeout"
//     export interface SupplierCallEntry {
//       supplier: string; operation: string; method: string; path: string;
//       status: number | null; durationMs: number; outcome: SupplierCallOutcome
//     }
//     export const SUPPLIER_LATE_CALL_MS = 3000
//     export const createSupplierCallSink = (db) => (entry: SupplierCallEntry) => Promise<void>
//       One row per external call. Only the fields above are stored: never the Api-key,
//       the secret, X-Signature, request/response bodies, guest names, or rateKeys (S4-010).
//     export const readSupplierCallReport = async (db, range: { from: Date; to: Date }) => ({
//       from, to, thresholdPercent, lateCallMs,
//       suppliers: [{
//         supplier, calls, ok, errors, timeouts, avgMs, worstMs,
//         lateCalls,       // durationMs >= SUPPLIER_LATE_CALL_MS
//         lateRatePercent, // lateCalls / calls * 100, rounded to 2 decimals
//         missedSearches   // operation "availability" with outcome != "ok" (S4-019)
//       }]
//     })
//     export const checkSupplierCallThreshold = async (db, options?: { day?: string; now?: Date })
//       => { alerts: string[] }
//       Day defaults to the Europe/Istanbul day of `now`. Alerts once per supplier per day
//       through the existing owner notification/mail path
//       (recordOwnerNotification, eventKey `supplier-call-threshold:<supplier>:<day>`).
//
//   route GET /api/operator/suppliers/report?from=<ISO>&to=<ISO>
//     system_admin only; every other role gets 404 like an unknown URL. Defaults: last 24 h.
//     Body is the readSupplierCallReport result.
//
//   client CallLog gains `outcome` ("ok" | "error" | "timeout"), so a transport timeout
//     reaches the sink as outcome "timeout" with status null.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Pool } from "pg";
import { createHotelbedsClient, type HotelbedsClient } from "../../server/suppliers/hotelbeds/client";
import { setHotelbedsClientForTests } from "../../server/suppliers/hotelbeds/smoke-routes";
import { issueSession } from "../../server/security";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "supplier-call-log-integration-secret";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const PATH = "/api/agency/searches";
const REPORT = "/api/operator/suppliers/report";
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const stay = { checkIn: day(40), checkOut: day(42) };

const API_KEY = "AK-LIVE-9f8e7d6c5b4a";
const SECRET = "SK-LIVE-0123456789abcdef";

type CallLogSink = (entry: {
  supplier: string; operation: string; method: string; path: string;
  status: number | null; durationMs: number; outcome: "ok" | "error" | "timeout";
}) => Promise<void>;

type CallLogModule = {
  SUPPLIER_LATE_CALL_MS: number;
  createSupplierCallSink: (db: Pool) => CallLogSink;
  readSupplierCallReport: (db: Pool, range: { from: Date; to: Date }) => Promise<any>;
  checkSupplierCallThreshold: (db: Pool, options?: { day?: string; now?: Date }) => Promise<{ alerts: string[] }>;
};

let db: Pool, server: Server, base: string;
let operator: string, backOffice: string, agencyToken: string;
let agency: string, subAgency: string;
let callLog: CallLogModule | null = null;

const impl = (): CallLogModule => {
  if (!callLog) throw new Error("server/suppliers/call-log.ts is missing — #318 step 2 adds it (migration 090 / mutation M91)");
  return callLog;
};

const request = async (method: string, path: string, token: string | null, body?: unknown) => {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-requested-with": "bed4book",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await r.text();
  const isJson = (r.headers.get("content-type") || "").includes("json");
  return { status: r.status, raw, body: isJson && raw ? JSON.parse(raw) as any : null };
};

const searchBody = (extra: Record<string, unknown> = {}) => ({
  checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"],
  ...extra,
});

const waitFor = async (predicate: () => Promise<boolean>, ms = 4_000, step = 40) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, step));
  }
  return predicate();
};

const callRows = async () => (await db.query("SELECT * FROM supplier_call_log ORDER BY created_at, operation")).rows;

/** 10 calls: 3 timeouts, 1 error, 6 ok. 3 late calls (>= 3000 ms) = 30 %, above the default 20 %. */
const seedReportRows = async () => {
  const insert = (operation: string, outcome: string, status: number | null, durationMs: number) =>
    db.query(
      "INSERT INTO supplier_call_log(supplier, operation, outcome, status_code, duration_ms) VALUES('hotelbeds',$1,$2,$3,$4)",
      [operation, outcome, status, durationMs],
    );
  for (let i = 0; i < 3; i++) await insert("availability", "timeout", null, 3000);
  await insert("availability", "error", 500, 500);
  for (let i = 0; i < 2; i++) await insert("availability", "ok", 200, 100);
  for (let i = 0; i < 4; i++) await insert("book", "ok", 200, 100);
};

before(async () => {
  if (skip) return;
  const { Pool } = await import("pg");
  db = new Pool({ connectionString: url });
  // Module may not exist yet (tests first): every test then fails with the same clear reason.
  try {
    callLog = (await import("../../server/suppliers/call-log")) as unknown as CallLogModule;
  } catch {
    callLog = null;
  }
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});

after(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  setHotelbedsClientForTests(null);
  delete process.env.OWNER_EMAIL;
  await db.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales,
    audit_logs, notify_rules, owner_notifications, owner_notification_deliveries, email_outbox CASCADE`);
  // The table arrives with #318 step 2; keep it empty so counts are deterministic.
  await db.query(
    "DO $$ BEGIN IF to_regclass('public.supplier_call_log') IS NOT NULL THEN EXECUTE 'TRUNCATE supplier_call_log'; END IF; END $$",
  );
  await db.query(`INSERT INTO platform_settings(id,legal_name,address,tax_office,tax_number)
    VALUES (1,'BED4BOOK Turizm A.Ş.','Antalya, TR','Antalya Kurumlar','1234567890')
    ON CONFLICT (id) DO UPDATE SET legal_name=EXCLUDED.legal_name`);
  // The column arrives with migration 090; until then the reset is a no-op and the report test stays red.
  await db.query("UPDATE platform_settings SET supplier_late_call_threshold_percent = 20 WHERE id = 1").catch(() => undefined);

  agency = randomUUID();
  subAgency = randomUUID();
  await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'Call Log DMC','master')", [agency]);
  await db.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES($1,'Call Log Sub','sub',$2)", [subAgency, agency]);

  const secret = process.env.SESSION_SECRET!;
  const makeUser = async (role: string, agencyId: string | null) => {
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x',$3,$4)",
      [id, role + "-" + id.slice(0, 8) + "@test.local", role, agencyId]);
    return issueSession({ sub: id, role, agencyId, ver: 0 }, secret);
  };
  operator = await makeUser("system_admin", null);
  backOffice = await makeUser("back_office", null);
  agencyToken = await makeUser("master_agency", agency);

  const hotel = randomUUID();
  const room = randomUUID();
  const plan = randomUUID();
  await db.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES($1,$2,'Own Call Log Hotel','Antalya','active')", [hotel, agency]);
  await db.query("INSERT INTO rooms(id,hotel_id,name) VALUES($1,$2,'Double')", [room, hotel]);
  await db.query(`INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms)
    VALUES($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)`,
    [plan, room, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await db.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES($1,$2,100,5),($1,$3,100,5)",
    [plan, stay.checkIn, day(41)]);
  await db.query("INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value,active) VALUES($1,$2,$3,'percent',0,true)",
    [subAgency, hotel, plan]);
});

// S4-010: one row per external call, and never a credential, signature header, or guest name.
test("S4-010 every supplier call is logged once, with no key, secret, X-Signature, or guest names", { skip }, async () => {
  const sent: { url: string; headers: Record<string, string> }[] = [];
  const fetchImpl = async (input: string, init?: RequestInit) => {
    sent.push({ url: input, headers: (init?.headers ?? {}) as Record<string, string> });
    const payload = input.includes("/bookings")
      ? { booking: { status: "CONFIRMED", reference: "HB-1" } }
      : { audits: [] };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
  };
  const client = createHotelbedsClient({ apiKey: API_KEY, secret: SECRET, fetch: fetchImpl, onCall: impl().createSupplierCallSink(db) });

  await client.status();
  await client.book({
    rateKey: "20261201|20261203|W|1|123|DBL|BB|TR|RO|1~2~0",
    rateType: "BOOKABLE",
    clientReference: "B4B-REF-1",
    holder: { name: "Ada", surname: "Lovelace" },
    guests: [{ name: "Grace", surname: "Hopper" }],
  });

  // The client really sent the credentials: the negative checks below are meaningful.
  assert.equal(sent.length, 2);
  assert.ok(sent.every((entry) => entry.headers["Api-key"] === API_KEY));
  assert.ok(sent.every((entry) => typeof entry.headers["X-Signature"] === "string" && entry.headers["X-Signature"].length > 0));

  assert.ok(await waitFor(async () => (await callRows()).length === 2), "two calls must write two rows");
  const rows = await callRows();
  const byOperation = new Map(rows.map((row: any) => [row.operation, row]));
  assert.deepEqual([...byOperation.keys()].sort(), ["book", "status"]);

  const statusRow: any = byOperation.get("status");
  assert.equal(statusRow.supplier, "hotelbeds");
  assert.equal(statusRow.method, "GET");
  assert.equal(statusRow.path, "/hotel-api/1.0/status");
  assert.equal(statusRow.status_code, 200);
  assert.equal(statusRow.outcome, "ok");
  assert.ok(Number.isInteger(statusRow.duration_ms) && statusRow.duration_ms >= 0);

  const bookRow: any = byOperation.get("book");
  assert.equal(bookRow.method, "POST");
  assert.equal(bookRow.path, "/hotel-api/1.0/bookings");
  assert.equal(bookRow.status_code, 200);
  assert.equal(bookRow.outcome, "ok");

  const stored = JSON.stringify(rows);
  for (const forbidden of [API_KEY, SECRET, "X-Signature", "x-signature", "Ada", "Lovelace", "Grace", "Hopper"]) {
    assert.equal(stored.includes(forbidden), false, `call log leaked ${forbidden}`);
  }
  // Bodies and headers are not stored at all: the row is exactly the documented shape.
  assert.deepEqual(
    Object.keys(statusRow).sort(),
    ["created_at", "duration_ms", "id", "method", "operation", "outcome", "path", "status_code", "supplier"],
  );
});

// S4-019: a supplier timeout is recorded, and our own search results still answer 200.
test("S4-019 a timed-out supplier is logged as timeout and the search still returns 200 with own results", { skip }, async () => {
  const client: HotelbedsClient = createHotelbedsClient({
    apiKey: API_KEY,
    secret: SECRET,
    fetch: async () => { throw Object.assign(new Error("supplier did not answer"), { name: "TimeoutError" }); },
    onCall: impl().createSupplierCallSink(db),
  });
  setHotelbedsClientForTests(() => client);

  const r = await request("POST", PATH, operator, searchBody({ agencyId: subAgency, supplier_test: "hotelbeds" }));
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual((r.body.results as any[]).map((item) => item.total), ["200.00"]);
  assert.equal((r.body.results as any[]).filter((item) => item.source === "supplier").length, 0);

  assert.ok(await waitFor(async () => (await callRows()).length === 1), "the skipped supplier call must be logged");
  const [row]: any[] = await callRows();
  assert.equal(row.supplier, "hotelbeds");
  assert.equal(row.operation, "availability");
  assert.equal(row.outcome, "timeout");
  assert.equal(row.status_code, null);
  assert.ok(row.duration_ms >= 0);
  const stored = JSON.stringify(row);
  for (const forbidden of [API_KEY, SECRET, "X-Signature"]) assert.equal(stored.includes(forbidden), false);
});

// S4-020: the report aggregates the rows; the threshold alert fires once per day per supplier.
test("S4-020-1 report returns avg/worst time, timeout and error rates, and missed searches", { skip }, async () => {
  await seedReportRows();

  const r = await request("GET", REPORT, operator);
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.lateCallMs, 3000);
  assert.equal(r.body.thresholdPercent, 20);
  const hb = (r.body.suppliers as any[]).find((entry) => entry.supplier === "hotelbeds");
  assert.ok(hb, JSON.stringify(r.body));
  assert.equal(hb.calls, 10);
  assert.equal(hb.ok, 6);
  assert.equal(hb.errors, 1);
  assert.equal(hb.timeouts, 3);
  assert.equal(hb.avgMs, 1010);
  assert.equal(hb.worstMs, 3000);
  assert.equal(hb.lateCalls, 3);
  assert.equal(hb.lateRatePercent, 30);
  assert.equal(hb.missedSearches, 4);
});

test("S4-020-1b report route is system_admin only: 404 for every other role", { skip }, async () => {
  await seedReportRows();
  assert.equal((await request("GET", REPORT, backOffice)).status, 404);
  assert.equal((await request("GET", REPORT, agencyToken)).status, 404);
  assert.equal((await request("GET", REPORT, null)).status, 401);
});

test("S4-020-2 a late-call rate below the threshold sends no notification", { skip }, async () => {
  await seedReportRows();
  await db.query("UPDATE platform_settings SET supplier_late_call_threshold_percent = 50 WHERE id = 1");
  process.env.OWNER_EMAIL = "owner-call-log@test.local";

  const result = await impl().checkSupplierCallThreshold(db);
  assert.deepEqual(result.alerts, []);
  const notes = await db.query("SELECT count(*)::int AS n FROM owner_notifications");
  assert.equal(notes.rows[0].n, 0);
  const mails = await db.query("SELECT count(*)::int AS n FROM email_outbox");
  assert.equal(mails.rows[0].n, 0);
});

test("S4-020-2b a crossed threshold alerts exactly once per day per supplier", { skip }, async () => {
  await seedReportRows();
  process.env.OWNER_EMAIL = "owner-call-log@test.local";

  const first = await impl().checkSupplierCallThreshold(db);
  assert.deepEqual(first.alerts, ["hotelbeds"]);

  const second = await impl().checkSupplierCallThreshold(db);
  assert.deepEqual(second.alerts, [], "a second run on the same day must not alert again");

  const notes = await db.query("SELECT * FROM owner_notifications WHERE event_key LIKE 'supplier-call-threshold:hotelbeds:%'");
  assert.equal(notes.rowCount, 1);
  assert.match(String(notes.rows[0].summary), /hotelbeds/i);
  const mails = await db.query("SELECT count(*)::int AS n FROM email_outbox");
  assert.equal(mails.rows[0].n, 1, "the existing mail path must deliver the single alert");
});
