import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { createHotelbedsClient, hotelbedsSignature, HotelbedsError, HOTELBEDS_TEST_BASE_URL, TIMEOUT_MS } from "../../server/suppliers/hotelbeds/client";

const KEY = "test-key", SECRET = "test-secret", NOW = 1_700_000_000;
type Call = { url: string; init: RequestInit };
function recorder(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = async (url: any, init: any) => { const call = { url: String(url), init }; calls.push(call); return handler(call); };
  return { calls, fetch };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
// The injected clock is milliseconds; NOW is the expected unix-seconds value.
const client = (fetch: any) => createHotelbedsClient({ apiKey: KEY, secret: SECRET, fetch, now: () => NOW * 1000 });
const holder = { name: "P", surname: "Q" }, guest = { name: "R", surname: "S" };
const clientAt = (fetch: any, baseUrl: string) => createHotelbedsClient({ apiKey: KEY, secret: SECRET, fetch, now: () => NOW * 1000, baseUrl });

test("S4-024 signature is sha256 hex of key+secret+unix seconds at a fixed clock", async () => {
  assert.equal(hotelbedsSignature(KEY, SECRET, NOW), createHash("sha256").update(KEY + SECRET + NOW).digest("hex"));
  const { calls, fetch } = recorder(() => json({ audits: [] }));
  await client(fetch).status();
  const headers = calls[0]!.init.headers as Record<string, string>;
  assert.equal(headers["Api-key"], KEY);
  assert.equal(headers["X-Signature"], hotelbedsSignature(KEY, SECRET, NOW));
  assert.equal(headers["Accept-Encoding"], "gzip");
});

test("S4-024 the secret never appears in errors or logs", async () => {
  const logged: string[] = [];
  const { log, warn, error } = console;
  console.log = console.warn = console.error = (...args: unknown[]) => { logged.push(args.map(String).join(" ")); };
  try {
    const failing = recorder(() => json({ error: { message: "boom" } }, 500));
    const timeout = recorder(() => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); });
    for (const run of [() => client(failing.fetch).status(), () => client(timeout.fetch).status()]) {
      await assert.rejects(run, (e: any) => e instanceof HotelbedsError && !String(e.message).includes(SECRET) && !JSON.stringify(e).includes(SECRET));
    }
  } finally { console.log = log; console.warn = warn; console.error = error; }
  assert.ok(logged.every((line) => !line.includes(SECRET)));
});

test("S4-026 RECHECK runs exactly one CheckRate with one rateKey and books after 200", async () => {
  const { calls, fetch } = recorder((call) => call.url.includes("/checkrates")
    ? json({ hotel: { rooms: [{ rates: [{ rateKey: "rk-1", rateType: "BOOKABLE" }] }] } })
    : json({ booking: { reference: "B-1", clientReference: "CR-1", status: "CONFIRMED" } }));
  const result = await client(fetch).book({ rateKey: "rk-1", rateType: "RECHECK", clientReference: "CR-1", holder, guests: [guest] });
  assert.equal(calls.filter((c) => c.url.includes("/checkrates")).length, 1);
  const check = calls.find((c) => c.url.includes("/checkrates"))!;
  assert.deepEqual(JSON.parse(String(check.init.body)).rooms[0].rates, [{ rateKey: "rk-1" }]);
  assert.equal(calls.filter((c) => c.url.includes("/bookings") && c.init.method === "POST").length, 1);
  assert.equal(result.state, "CONFIRMED");
  assert.equal(result.reference, "B-1");
});

test("S4-026 BOOKABLE skips CheckRate; a failed CheckRate never books", async () => {
  const bookable = recorder((call) => call.url.includes("/bookings")
    ? json({ booking: { reference: "B-2", clientReference: "CR-2", status: "CONFIRMED" } })
    : json({}, 500));
  await client(bookable.fetch).book({ rateKey: "rk-2", rateType: "BOOKABLE", clientReference: "CR-2", holder, guests: [guest] });
  assert.equal(bookable.calls.filter((c) => c.url.includes("/checkrates")).length, 0);
  assert.equal(bookable.calls.filter((c) => c.url.includes("/bookings")).length, 1);

  const failing = recorder(() => json({ error: { message: "rate gone" } }, 500));
  await assert.rejects(client(failing.fetch).book({ rateKey: "rk-2", rateType: "RECHECK", clientReference: "CR-2", holder, guests: [guest] }));
  assert.equal(failing.calls.filter((c) => c.url.includes("/bookings")).length, 0);
});

test("S4-027 rateKey is stored and sent byte-identical", async () => {
  const rateKey = "20190615|20190616|W|75|2035|DBL.ST|RO||1~2~0||N@01~A2~1~0~0~0~0~0";
  const { calls, fetch } = recorder((call) => call.url.includes("/checkrates")
    ? json({ hotel: { rooms: [{ rates: [{ rateKey, rateType: "BOOKABLE" }] }] } })
    : json({ booking: { reference: "B-3", clientReference: "CR-3", status: "CONFIRMED" } }));
  await client(fetch).book({ rateKey, rateType: "RECHECK", clientReference: "CR-3", holder, guests: [guest] });
  const check = calls.find((c) => c.url.includes("/checkrates"))!;
  assert.ok(String(check.init.body).includes(rateKey));
  assert.equal(JSON.parse(String(check.init.body)).rooms[0].rates[0].rateKey, rateKey);
});

test("S4-028 booking timeout is SUPPLIER_UNKNOWN, never resent, and a clientReference lookup confirms it", async () => {
  let booked = false;
  const { calls, fetch } = recorder((call) => {
    if (call.init.method === "POST") { booked = true; throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); }
    assert.ok(call.url.includes("clientReference=CR-4"));
    return json({ booking: { reference: "B-4", clientReference: "CR-4", status: "CONFIRMED" } });
  });
  const c = client(fetch);
  const result = await c.book({ rateKey: "rk-4", rateType: "BOOKABLE", clientReference: "CR-4", holder, guests: [guest] });
  assert.equal(result.state, "SUPPLIER_UNKNOWN");
  assert.equal(booked, true);
  assert.equal(calls.filter((x) => x.init.method === "POST").length, 1);
  const recovered = await c.findByClientReference("CR-4");
  assert.equal(recovered?.state, "CONFIRMED");
  assert.equal(recovered?.reference, "B-4");
});

test("S4-029 a clientReference the supplier does not know is FAILED", async () => {
  const { fetch } = recorder(() => json({ error: { message: "not found" } }, 404));
  const result = await client(fetch).findByClientReference("CR-5");
  assert.equal(result?.state, "FAILED");
  assert.equal(result?.reference ?? null, null);
});

test("S4-024b a body already decompressed by fetch with content-encoding: gzip still parses", async () => {
  // Node's fetch (undici) decompresses gzip itself and keeps the header, so the bytes are plain JSON.
  const payload = { audits: [{ id: 1 }] };
  const { fetch } = recorder(() => new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json", "content-encoding": "gzip" } }));
  assert.deepEqual(await client(fetch).status(), payload);
});

test("S4-024c raw gzip bytes with content-encoding: gzip still parse", async () => {
  const payload = { audits: [{ id: 2 }] };
  const { fetch } = recorder(() => new Response(gzipSync(Buffer.from(JSON.stringify(payload))), { status: 200, headers: { "content-type": "application/json", "content-encoding": "gzip" } }));
  assert.deepEqual(await client(fetch).status(), payload);
});

test("S4-024d a truly unreadable body is UNKNOWN unreadable response body", async () => {
  const { fetch } = recorder(() => new Response(Buffer.from("this is not json"), { status: 200, headers: { "content-encoding": "gzip" } }));
  await assert.rejects(client(fetch).status(), (e: any) => e instanceof HotelbedsError && e.code === "UNKNOWN" && /unreadable response body/.test(e.message));
});

test("S4-024 transport errors map to typed codes without retries", async () => {
  const bad = recorder(() => json({ error: { message: "bad" } }, 400));
  await assert.rejects(client(bad.fetch).status(), (e: any) => e instanceof HotelbedsError && e.code === "REQUEST" && bad.calls.length === 1);
  const down = recorder(() => json({}, 500));
  await assert.rejects(client(down.fetch).status(), (e: any) => e instanceof HotelbedsError && e.code === "UNAVAILABLE" && down.calls.length === 1);
  const slow = recorder(() => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); });
  await assert.rejects(client(slow.fetch).status(), (e: any) => e instanceof HotelbedsError && e.code === "UNKNOWN" && slow.calls.length === 1);
});

// HB-CERT G-02 (#499): the host guard is an allowlist. Hotelbeds SANDBOX only is an owner rule, so a
// typo or an injected baseUrl must never put our signature headers on a host we did not allow.
test("HB-CERT G-02 the default base URL is the allowed test host", () => {
  assert.equal(HOTELBEDS_TEST_BASE_URL, "https://api.test.hotelbeds.com");
});

for (const base of ["https://api.test.hotelbeds.com", "https://api-mtls.test.hotelbeds.com"]) {
  test(`HB-CERT G-02 the sandbox host ${base} is allowed`, async () => {
    const { calls, fetch } = recorder(() => json({ audits: [] }));
    await clientAt(fetch, base).status();
    assert.ok(calls[0]!.url.startsWith(`${base}/`), calls[0]!.url);
  });
}

for (const base of [
  "https://api.hotelbeds.com",                    // production
  "https://api-mtls.hotelbeds.com",               // production mTLS
  "https://api-secure.hotelbeds.com",             // production payments
  "https://api.test.hotelbeds.com.attacker.example", // suffix trick on an allowed host
  "https://attacker.example/?to=https://api.test.hotelbeds.com",
  "http://api.test.hotelbeds.com",                // plaintext must not pass either
]) {
  test(`HB-CERT G-02 the host in ${base} is refused before any request`, async () => {
    const { calls, fetch } = recorder(() => json({ audits: [] }));
    assert.throws(() => clientAt(fetch, base), (e: any) => /not an allowed Hotelbeds test host/.test(String(e.message)));
    assert.equal(calls.length, 0, "the guard must fire at construction, not on the first call");
  });
}

test("HB-CERT G-02 only a local test server bypasses the allowlist", async () => {
  const { calls, fetch } = recorder(() => json({ audits: [] }));
  await clientAt(fetch, "http://127.0.0.1:5599").status();
  assert.equal(calls.length, 1);
  assert.throws(() => clientAt(fetch, "http://localhost.attacker.example"), /not an allowed Hotelbeds test host/);
});

// HB-CERT G-03 (#499): owner decision 24 Nov — the booking call keeps 60 s (Hotelbeds cert item 3.11),
// which overrides the 15 s rule for this one call only. These pins stop the budget from drifting.
test("HB-CERT G-03 the booking timeout stays 60 s and no other call inherits it", () => {
  assert.equal(TIMEOUT_MS.book, 60_000);
  assert.equal(TIMEOUT_MS.availability, 3_000);
  assert.equal(TIMEOUT_MS.checkRate, 10_000);
  assert.equal(TIMEOUT_MS.status, 10_000);
  assert.equal(TIMEOUT_MS.lookup, 10_000);
  assert.equal(TIMEOUT_MS.cancel, 30_000);
});
