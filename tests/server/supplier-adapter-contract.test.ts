import test, { describe } from "node:test";
import assert from "node:assert/strict";
import {
  SupplierAdapterError,
  type SupplierAdapterContractFactory
} from "../../server/suppliers/adapter";
import { createMockSupplierAdapter } from "../../server/suppliers/mock";

// S4-001 supplier adapter contract (docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md).
// One suite, any adapter: pass a factory and the whole search -> price check -> book -> cancel flow is
// exercised. The mock supplier is the reference implementation; a real adapter only has to pass this.
const QUERY = {
  destination: "AYT",
  checkIn: "2026-05-01",
  checkOut: "2026-05-08",
  guests: { adults: 2, children: 0 },
  currency: "EUR"
};

export function runSupplierAdapterContract(name: string, factory: SupplierAdapterContractFactory): void {
  describe(name, () => {
    test("S4-001a search returns priced offers", async () => {
      const { adapter } = factory();
      const result = await adapter.search(QUERY);

      assert.equal(result.supplierCode, adapter.supplierCode);
      assert.ok(result.offers.length > 0, "search must return at least one offer");
      for (const offer of result.offers) {
        assert.ok(offer.offerRef, "every offer carries the supplier's own reference");
        assert.ok(Number.isInteger(offer.priceMinor) && offer.priceMinor > 0, "price is a positive minor amount");
        assert.equal(offer.currency, QUERY.currency);
      }
      assert.equal(new Set(result.offers.map(o => o.offerRef)).size, result.offers.length, "offer refs are unique");

      const again = await adapter.search(QUERY);
      assert.deepEqual(again.offers, result.offers, "a deterministic supplier repeats the same offers");
    });

    test("S4-001b price check detects a changed price", async () => {
      const { adapter, harness } = factory();
      const [offer] = (await adapter.search(QUERY)).offers;

      const stale = await adapter.checkPrice({
        offerRef: offer.offerRef,
        expectedPriceMinor: offer.priceMinor + 1,
        currency: offer.currency
      });
      assert.equal(stale.status, "CHANGED", "a mismatch with the quoted price is never reported as unchanged");
      assert.equal(stale.offer.priceMinor, offer.priceMinor, "the supplier's current price is returned");

      if (harness?.changePrice) {
        harness.changePrice(offer.offerRef, 500);
        const moved = await adapter.checkPrice({
          offerRef: offer.offerRef,
          expectedPriceMinor: offer.priceMinor,
          currency: offer.currency
        });
        assert.equal(moved.status, "CHANGED", "a price the supplier moved after search is detected");
        assert.equal(moved.offer.priceMinor, offer.priceMinor + 500);
        assert.equal(moved.previousPriceMinor, offer.priceMinor);
      }
    });

    test("S4-001c book returns the supplier ref and never double-books one client reference", async () => {
      const { adapter, harness } = factory();
      const [offer] = (await adapter.search(QUERY)).offers;
      const clientReference = "B4B-S4-001-CONFORMANCE-0001";

      const first = await adapter.book({ clientReference, offerRef: offer.offerRef, guests: QUERY.guests });
      assert.ok(first.supplierRef, "a confirmed booking carries the supplier reference");

      const second = await adapter.book({ clientReference, offerRef: offer.offerRef, guests: QUERY.guests });
      assert.equal(second.supplierRef, first.supplierRef, "the same client reference returns the same booking");
      if (harness?.bookAttempts) {
        assert.equal(harness.bookAttempts(clientReference), 1, "the supplier was asked only once");
      }

      const found = await adapter.findByClientReference(clientReference);
      assert.equal(found?.supplierRef, first.supplierRef);
      assert.equal(await adapter.findByClientReference("B4B-S4-001-UNKNOWN-0001"), null);
    });

    test("S4-001d cancel is idempotent", async () => {
      const { adapter } = factory();
      const [offer] = (await adapter.search(QUERY)).offers;
      const clientReference = "B4B-S4-001-CONFORMANCE-0002";
      const booked = await adapter.book({ clientReference, offerRef: offer.offerRef, guests: QUERY.guests });

      const first = await adapter.cancel({ clientReference, supplierRef: booked.supplierRef });
      assert.equal(first.status, "CANCELLED");
      assert.equal(first.supplierRef, booked.supplierRef);

      const second = await adapter.cancel({ clientReference, supplierRef: booked.supplierRef });
      assert.equal(second.status, "CANCELLED", "a repeated cancel is a no-op, not an error");
      assert.equal(second.supplierRef, booked.supplierRef);
    });

    test("S4-001e timeout and unknown outcome are surfaced, not swallowed", async () => {
      const { adapter, harness } = factory();
      assert.ok(harness?.failNextBook, "the contract suite needs a way to simulate a dead supplier");
      const [offer] = (await adapter.search(QUERY)).offers;

      for (const mode of ["TIMEOUT", "UNKNOWN_OUTCOME"] as const) {
        harness!.failNextBook!(mode);
        await assert.rejects(
          adapter.book({ clientReference: `B4B-S4-001-${mode}`, offerRef: offer.offerRef, guests: QUERY.guests }),
          (error: unknown) => {
            assert.ok(error instanceof SupplierAdapterError, `${mode} is a typed adapter error`);
            assert.equal(error.code, mode);
            return true;
          },
          `${mode} must reject: an unknown outcome is never reported as a booking`
        );
      }

      assert.equal(
        await adapter.findByClientReference("B4B-S4-001-TIMEOUT"),
        null,
        "a timed-out attempt leaves no booking behind"
      );
    });
  });
}

runSupplierAdapterContract("mock supplier adapter", createMockSupplierAdapter);
