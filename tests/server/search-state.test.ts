// SEARCH-STATE (#796) — pure truth table for §8 "no offer / partial" search result state.
// Tests first (M225): the helper lands in step 3.
//
// Contract:
//   searchState({ ownCount, supplierAsked, supplier }) -> { state, sources }
//     state: "ok" | "no_offer" | "partial"
//     sources: [{ source: "own", status: "ok" }, { source: "supplier_test", status: "ok" | "skipped" }]
//              the supplier_test entry appears only when supplierAsked is true.
//     no_offer: ownCount 0 and no supplier rows (0/0 with the supplier not asked or asked-but-empty).
//     partial : a requested source was skipped; an empty result with a skipped source is partial.
//     ok      : anything else.
import test from "node:test";
import assert from "node:assert/strict";
import { searchState } from "../../server/search-state";

test("SEARCH-STATE-1: own winners with the supplier not asked is ok", () => {
  const result = searchState({ ownCount: 2, supplierAsked: false, supplier: null });
  assert.equal(result.state, "ok");
  assert.deepEqual(result.sources, [{ source: "own", status: "ok" }]);
});

test("SEARCH-STATE-2: an empty search with the supplier not asked is no_offer", () => {
  const result = searchState({ ownCount: 0, supplierAsked: false, supplier: null });
  assert.equal(result.state, "no_offer");
  assert.deepEqual(result.sources, [{ source: "own", status: "ok" }]);
});

test("SEARCH-STATE-3: an empty search with a skipped supplier is partial, not no_offer", () => {
  const result = searchState({ ownCount: 0, supplierAsked: true, supplier: { offers: 0, skipped: true } });
  assert.equal(result.state, "partial");
  assert.deepEqual(result.sources, [
    { source: "own", status: "ok" },
    { source: "supplier_test", status: "skipped" }
  ]);
});

test("SEARCH-STATE-4: own winners with a skipped supplier is partial", () => {
  const result = searchState({ ownCount: 3, supplierAsked: true, supplier: { offers: 0, skipped: true } });
  assert.equal(result.state, "partial");
  assert.deepEqual(result.sources, [
    { source: "own", status: "ok" },
    { source: "supplier_test", status: "skipped" }
  ]);
});

test("SEARCH-STATE-5: supplier offers alone are ok when the supplier answered", () => {
  const result = searchState({ ownCount: 0, supplierAsked: true, supplier: { offers: 2, skipped: false } });
  assert.equal(result.state, "ok");
  assert.deepEqual(result.sources, [
    { source: "own", status: "ok" },
    { source: "supplier_test", status: "ok" }
  ]);
});
