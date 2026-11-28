// S4.9 (S4-032): quote signing keys are separated from SESSION_SECRET.
// A token names its key id, so a retired key still verifies its old quotes until they expire, and a
// rotation is a deploy that only changes QUOTE_SIGNING_KID. An unknown key id is an invalid quote, never
// a crash and never a fallback to some other key. A quote never outlives the supplier's own validity.
import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";

const mod = "../../server/quotes";
const SECRET = "integration-test-secret-at-least-32-chars";

/** A real q3 token, built the way the deployed code builds it, to prove old tokens still verify. */
function q3Token(payload: Record<string, unknown>): string {
  const key = createHash("sha256").update("bed4book-quote-enc:" + SECRET).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return `q3.${iv.toString("base64url")}.${body.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}`;
}

const payload = (over: Record<string, unknown> = {}) => ({
  agencyId: "a0000000-0000-4000-8000-000000000001",
  ratePlanId: "b0000000-0000-4000-8000-000000000001",
  contractId: "c0000000-0000-4000-8000-000000000001",
  checkIn: "2027-01-10", checkOut: "2027-01-12", rooms: 1, adults: 2, children: 0, childAges: [],
  roomOccupancies: [{ adults: 2, children: 0, childAges: [] }],
  nationalities: ["TR"], ruleIds: [null],
  totalMinor: 20000, currency: "EUR", minorUnits: 2, fxRateId: null,
  paymentCurrency: "EUR", paymentMinorUnits: 2, paymentAmountMinor: 20000, paymentFxRateId: null,
  ...over
});

const key = () => randomBytes(32).toString("base64");
const NOW = 1_800_000_000_000; // fixed clock, ms

test("S4.9 a signed quote names its key id and uses the q4 format", async () => {
  const { quoteKeys, signQuote } = await import(mod);
  const keys = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k7: key() }), QUOTE_SIGNING_KID: "k7" });
  const token = signQuote(payload(), keys, NOW);
  const parts = token.split(".");
  assert.equal(parts[0], "q4", "new tokens are q4");
  assert.equal(parts[1], "k7", "the token carries the signing key id");
});

test("S4.9 a retired key still verifies its old quotes after rotation", async () => {
  const { quoteKeys, signQuote, verifyQuote } = await import(mod);
  const k1 = key(), k2 = key();
  const before = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k1 }), QUOTE_SIGNING_KID: "k1" });
  const token = signQuote(payload(), before, NOW);

  const rotated = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k1, k2 }), QUOTE_SIGNING_KID: "k2" });
  const checked = verifyQuote(token, rotated, NOW + 60_000);
  assert.equal(checked.ok, true, "old token still verifies while its key is kept");
  assert.equal(checked.ok && checked.quote.ratePlanId, payload().ratePlanId);

  const afterDrop = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k2 }), QUOTE_SIGNING_KID: "k2" });
  const dropped = verifyQuote(token, afterDrop, NOW + 60_000);
  assert.deepEqual(dropped, { ok: false, error: "INVALID_QUOTE" }, "dropping a key really drops it");
});

test("S4.9 an unknown key id is an invalid quote, not a fallback", async () => {
  const { quoteKeys, signQuote, verifyQuote } = await import(mod);
  const signer = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ ghost: key() }), QUOTE_SIGNING_KID: "ghost" });
  const token = signQuote(payload(), signer, NOW);
  const verifier = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k1: key() }), QUOTE_SIGNING_KID: "k1" });
  const checked = verifyQuote(token, verifier, NOW);
  assert.equal(checked.ok, false);
  assert.equal(!checked.ok && checked.error, "INVALID_QUOTE", "an unknown kid never verifies with another key");
});

test("S4.9 a tampered key id does not reach another key", async () => {
  const { quoteKeys, signQuote, verifyQuote } = await import(mod);
  const keys = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k1: key(), k2: key() }), QUOTE_SIGNING_KID: "k1" });
  const token = signQuote(payload(), keys, NOW);
  const parts = token.split(".");
  const swapped = ["q4", "k2", parts[2], parts[3], parts[4]].join(".");
  assert.deepEqual(verifyQuote(swapped, keys, NOW), { ok: false, error: "INVALID_QUOTE" });
});

test("S4.9 the quote TTL is 30 minutes unless the supplier validity is shorter", async () => {
  const { quoteKeys, signQuote, verifyQuote, QUOTE_TTL_SECONDS } = await import(mod);
  const keys = quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k1: key() }), QUOTE_SIGNING_KID: "k1" });
  assert.equal(QUOTE_TTL_SECONDS, 30 * 60);

  const nowSec = Math.floor(NOW / 1000);
  const plain = verifyQuote(signQuote(payload(), keys, NOW), keys, NOW);
  assert.equal(plain.ok && plain.quote.exp, nowSec + QUOTE_TTL_SECONDS, "default TTL is 30 minutes");

  const soon = nowSec + 120; // supplier price valid for two more minutes
  const short = signQuote(payload(), keys, NOW, soon);
  assert.equal(verifyQuote(short, keys, (soon - 1) * 1000).ok, true, "still valid one second before supplier expiry");
  assert.deepEqual(verifyQuote(short, keys, (soon + 1) * 1000), { ok: false, error: "QUOTE_EXPIRED" });

  const far = signQuote(payload(), keys, NOW, nowSec + 24 * 3600);
  assert.equal(verifyQuote(far, keys, NOW).ok && verifyQuote(far, keys, NOW).quote.ratePlanId, payload().ratePlanId,
    "a long supplier validity does not lengthen the quote past 30 minutes");
  assert.deepEqual(verifyQuote(far, keys, (nowSec + QUOTE_TTL_SECONDS + 1) * 1000), { ok: false, error: "QUOTE_EXPIRED" });
});

test("S4.9 without QUOTE_SIGNING_KEYS the key still derives from SESSION_SECRET", async () => {
  const { quoteKeys, signQuote, verifyQuote } = await import(mod);
  const keys = quoteKeys({ SESSION_SECRET: SECRET });
  const token = signQuote(payload(), keys, NOW);
  assert.equal(verifyQuote(token, keys, NOW).ok, true, "staging keeps working before the env var exists");
  const other = quoteKeys({ SESSION_SECRET: "another-secret-with-at-least-32-chars!!" });
  assert.deepEqual(verifyQuote(token, other, NOW), { ok: false, error: "INVALID_QUOTE" });
});

test("S4.9 q3 tokens issued before the rotation still verify until they expire", async () => {
  const { quoteKeys, verifyQuote } = await import(mod);
  const keys = quoteKeys({ SESSION_SECRET: SECRET });
  const nowSec = Math.floor(NOW / 1000);
  const live = verifyQuote(q3Token({ v: 2, ...payload(), exp: nowSec + 60 }), keys, NOW);
  assert.equal(live.ok, true, "a q3 token in flight across the deploy keeps working");
  assert.deepEqual(verifyQuote(q3Token({ v: 2, ...payload(), exp: nowSec - 60 }), keys, NOW), { ok: false, error: "QUOTE_EXPIRED" });
  assert.deepEqual(verifyQuote(q3Token({ v: 2, ...payload(), exp: nowSec + 60 }), quoteKeys({ SESSION_SECRET: "other-secret-32-chars-minimum-length!!!!" }), NOW),
    { ok: false, error: "INVALID_QUOTE" }, "q3 is still bound to the session secret");
});

test("S4.9 a malformed signing key set is rejected at startup, not per request", async () => {
  const { quoteKeys } = await import(mod);
  assert.throws(() => quoteKeys({ QUOTE_SIGNING_KEYS: "not json", QUOTE_SIGNING_KID: "k1" }), /QUOTE_SIGNING_KEYS/);
  assert.throws(() => quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k1: key() }), QUOTE_SIGNING_KID: "k2" }), /QUOTE_SIGNING_KID/);
  assert.throws(() => quoteKeys({ QUOTE_SIGNING_KEYS: JSON.stringify({ k1: "short" }), QUOTE_SIGNING_KID: "k1" }), /QUOTE_SIGNING_KEYS/);
  assert.throws(() => quoteKeys({}), /SESSION_SECRET/, "no keys and no secret is a configuration error");
});
