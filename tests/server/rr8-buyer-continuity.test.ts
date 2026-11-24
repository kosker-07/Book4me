import test from "node:test";
import assert from "node:assert/strict";
import {
  assertBuyerContinuity,
  buyerFacingPayload,
  BUYER_CONTINUITY_VIOLATION,
} from "../../server/rateRelay/continuity";
import type { BuyerContinuitySnapshot } from "../../server/rateRelay/continuity";

// RR8 / S1-134 (RR-S1-07): the buyer's sale price, booking number and voucher never change when a
// rebooking happens behind the scenes. The snapshot also carries supplier-side fields; they must never
// reach the buyer-facing payload.
const before: BuyerContinuitySnapshot = {
  salePrice: "1250.00",
  currency: "EUR",
  minorUnits: 2,
  bookingNo: "B4B-2026-000123",
  voucherHash: "9f2c1d4b7a6e5803c1b2a3d4e5f60718293a4b5c6d7e8f9012345678abcdef01",
  supplierId: "hotelbeds",
  supplierName: "Hotelbeds",
  netCost: "990.00",
};

test("RR-S1-07a unchanged sale price, booking number and voucher hash pass", () => {
  assert.equal(assertBuyerContinuity(before, { ...before }), undefined);

  // Same value written differently is not a change: compare in minor units, never through floats.
  assert.equal(assertBuyerContinuity(before, { ...before, salePrice: "1250", currency: "EUR" }), undefined);
  assert.equal(assertBuyerContinuity(before, { ...before, salePrice: 1250 }), undefined);

  // Currency minor units are respected (JPY has none).
  const jpy: BuyerContinuitySnapshot = { salePrice: "180000", currency: "JPY", minorUnits: 0, bookingNo: "B4B-2026-000124", voucherHash: "ab".repeat(32) };
  assert.equal(assertBuyerContinuity(jpy, { ...jpy, salePrice: "180000.0" }), undefined);
});

test("RR-S1-07b a sale price drift of one minor unit throws BUYER_CONTINUITY_VIOLATION", () => {
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, salePrice: "1250.01" }),
    (err: Error) => err.message.startsWith(BUYER_CONTINUITY_VIOLATION) && /sale price/i.test(err.message),
  );
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, salePrice: "1249.99" }),
    new RegExp(BUYER_CONTINUITY_VIOLATION),
  );
  // A different currency or precision makes the two prices incomparable: fail closed.
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, currency: "USD" }),
    new RegExp(BUYER_CONTINUITY_VIOLATION),
  );
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, minorUnits: 3 }),
    new RegExp(BUYER_CONTINUITY_VIOLATION),
  );
});

test("RR-S1-07c a booking number change throws BUYER_CONTINUITY_VIOLATION", () => {
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, bookingNo: "B4B-2026-000999" }),
    (err: Error) => err.message.startsWith(BUYER_CONTINUITY_VIOLATION) && /booking number/i.test(err.message),
  );
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, bookingNo: "" }),
    new RegExp(BUYER_CONTINUITY_VIOLATION),
  );
});

test("RR-S1-07d a voucher hash change throws BUYER_CONTINUITY_VIOLATION", () => {
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, voucherHash: "ff".repeat(32) }),
    (err: Error) => err.message.startsWith(BUYER_CONTINUITY_VIOLATION) && /voucher/i.test(err.message),
  );
  // Case and surrounding whitespace are not a change; the hash itself is.
  assert.equal(assertBuyerContinuity(before, { ...before, voucherHash: ` ${before.voucherHash.toUpperCase()} ` }), undefined);
  assert.throws(
    () => assertBuyerContinuity(before, { ...before, voucherHash: "" }),
    new RegExp(BUYER_CONTINUITY_VIOLATION),
  );
});

test("RR-S1-07e the buyer-facing payload carries no supplier identity", () => {
  const payload = buyerFacingPayload(before);
  assert.deepEqual(Object.keys(payload).sort(), ["bookingNo", "currency", "salePrice", "supplier", "voucherHash"]);
  assert.equal(payload.supplier, "BED4BOOK", "the buyer only ever sees BED4BOOK as the supplier");
  assert.equal(payload.salePrice, "1250.00");
  assert.equal(payload.bookingNo, "B4B-2026-000123");
  assert.equal(payload.voucherHash, before.voucherHash);

  const text = JSON.stringify(payload).toLowerCase();
  for (const leak of ["hotelbeds", "supplierid", "suppliername", "netcost", "net_cost", "990.00", "contractid", "contract_id"]) {
    assert.equal(text.includes(leak), false, `buyer payload must not contain ${leak}`);
  }

  // Extra supplier fields on the input never survive into the payload.
  const withMore = buyerFacingPayload({ ...before, contractCode: "HB-2026-77", agencyName: "Acme Travel" });
  assert.deepEqual(withMore, payload);
});
