// S4-010b (#571 step 2) — every outbound supplier call writes one call-log row, including calls made by a
// client that was built without an explicit sink. Tests first: the default sink wiring lands in step 3.
//
// Contract the implementation must satisfy:
//   client  createHotelbedsClient(options) logs through options.onCall when given, and otherwise through the
//           process-wide default sink that server/app.ts installs at startup (createSupplierCallSink(pool)).
//   row     supplier_call_log keeps operational metadata only: no api key, no secret, no signature, no bodies.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

const url = process.env.DATABASE_URL;
if (!url && process.env.CI) throw new Error("DATABASE_URL required in CI");
const skip = url ? false : "DATABASE_URL not set";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "supplier-call-log-wiring-integration-secret";
delete process.env.HOTELBEDS_API_KEY;
delete process.env.HOTELBEDS_SECRET;

const API_KEY = "hb-key-S4-010b-4c81";
const SECRET = "hb-secret-S4-010b-7a05";

let db: Pool, server: any;

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const statusOk = async () => jsonResponse({ audits: [{ requestId: "req-1" }] });

const serverError = async () => new Response("upstream down", { status: 503, headers: { "content-type": "text/plain" } });

const timeout = async () => {
  const error = new Error("the operation was aborted due to timeout");
  error.name = "TimeoutError";
  throw error;
};

const rows = async () =>
  (await db.query(
    "SELECT supplier, operation, method, path, outcome, status_code, duration_ms FROM supplier_call_log ORDER BY created_at",
  )).rows as any[];

/** The sink is fire-and-forget, so wait briefly for the expected number of rows. */
const waitForRows = async (expected: number): Promise<any[]> => {
  const deadline = Date.now() + 2_000;
  for (;;) {
    const found = await rows();
    if (found.length >= expected || Date.now() > deadline) return found;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};

before(async () => {
  if (skip) return;
  db = new Pool({ connectionString: url });
  // Importing the app installs the process-wide supplier call sink (S4-010b wiring).
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
});

after(async () => {
  if (skip) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.end();
});

beforeEach(async () => {
  if (skip) return;
  await db.query("TRUNCATE supplier_call_log");
});

test("S4-010b-1 a real client logs each outbound call without a hand-passed sink and keeps no credentials", { skip }, async () => {
  const { createHotelbedsClient } = await import("../../server/suppliers/hotelbeds/client");
  const client = createHotelbedsClient({ apiKey: API_KEY, secret: SECRET, fetch: statusOk });

  assert.deepEqual(await client.status(), { audits: [{ requestId: "req-1" }] });
  const logged = await waitForRows(1);

  assert.equal(logged.length, 1, "one outbound call writes exactly one call-log row");
  assert.equal(logged[0].supplier, "hotelbeds");
  assert.equal(logged[0].operation, "status");
  assert.equal(logged[0].outcome, "ok");
  assert.equal(logged[0].status_code, 200);
  assert.ok(Number(logged[0].duration_ms) >= 0);

  const all = JSON.stringify((await db.query("SELECT * FROM supplier_call_log")).rows);
  assert.ok(!all.includes(API_KEY), "the call log holds no api key");
  assert.ok(!all.includes(SECRET), "the call log holds no secret");
});

test("S4-010b-2 a supplier error and a timeout are logged with their own outcome", { skip }, async () => {
  const { createHotelbedsClient } = await import("../../server/suppliers/hotelbeds/client");

  await assert.rejects(() =>
    createHotelbedsClient({ apiKey: API_KEY, secret: SECRET, fetch: serverError }).status(),
  );
  await assert.rejects(() =>
    createHotelbedsClient({ apiKey: API_KEY, secret: SECRET, fetch: timeout }).status(),
  );

  const logged = await waitForRows(2);
  assert.equal(logged.length, 2, "both failed calls are logged");
  assert.deepEqual(logged.map((row) => row.outcome), ["error", "timeout"]);
  assert.equal(logged[0].status_code, 503);
  assert.equal(logged[1].status_code, null);
});

test("S4-010b-3 an explicit sink still gets the entry and replaces the default", { skip }, async () => {
  const { createHotelbedsClient } = await import("../../server/suppliers/hotelbeds/client");
  const seen: any[] = [];

  await createHotelbedsClient({ apiKey: API_KEY, secret: SECRET, fetch: statusOk, onCall: (entry) => seen.push(entry) }).status();

  assert.equal(seen.length, 1, "the explicit sink receives the call");
  assert.equal(seen[0].operation, "status");
  assert.equal(seen[0].outcome, "ok");
  assert.deepEqual(await waitForRows(1), [], "an explicit sink replaces the default, so no row is written");

  await createHotelbedsClient({ apiKey: API_KEY, secret: SECRET, fetch: statusOk }).status();
  const defaultRows = await waitForRows(1);
  assert.equal(defaultRows.length, 1, "a client without an explicit sink logs to the default sink again");
  assert.equal(defaultRows[0].operation, "status");
});
