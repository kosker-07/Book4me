import test from "node:test";
import assert from "node:assert/strict";
import { compareContractRevision, revisionDecimalIdentity, type RevisionRate } from "../../server/contract-import/revision-diff";

const base: RevisionRate = Object.freeze({ room: "Standard", board: "AI", from: "2027-04-01", to: "2027-04-03",
  combination: "2 AD + 1 child (3–11.99), per room", amount: "1000.00", currency: "EUR", source: Object.freeze({ sheet: "Rates", cell: "B7" }) });

test("S1-432 same workbook is empty; a changed amount keeps both exact sources", () => {
  const existing = Object.freeze([base]);
  const next = { ...base, amount: "1200.00", source: { sheet: "New rates", cell: "C7" } };
  assert.deepEqual(compareContractRevision(existing, [{ ...base, amount: "1000" }]), []);
  assert.deepEqual(compareContractRevision(existing, [next]), [{ kind: "price", system: [base], workbook: [next] }]);
  assert.equal(existing[0]!.amount, "1000.00");
});
test("S1-432 currency changes stay distinct; invalid calendar input is unread", () => {
  assert.equal(compareContractRevision([base], [{ ...base, currency: "USD" }])[0]?.kind, "currency");
  const invalid = { ...base, from: "2027-02-31" };
  assert.deepEqual(compareContractRevision([], [invalid]), [{ kind: "unread", system: [], workbook: [invalid] }]);
  const untraceable = { ...base, source: { sheet: "Rates", cell: "" } };
  assert.deepEqual(compareContractRevision([base],[untraceable]), [{ kind: "unread", system: [], workbook: [untraceable] }]);
});
test("S1-432 board, unit, age band and dates are never merged into a different price", () => {
  for (const next of [{ ...base, board: "HB" }, { ...base, combination: "2 AD + 1 child (3–10.99), per room" },
    { ...base, combination: "2 AD + 1 child (3–11.99), per person" }, { ...base, to: "2027-04-02" }]) {
    const changes = compareContractRevision([base], [next]);
    assert.deepEqual(changes.map(c => c.kind).sort(), ["added", "removed"]);
  }
});
test("S1-432 conflicting prices preserve evidence instead of choosing the first row", () => {
  const a = { ...base, amount: "900.00", source: { sheet: "Rates", cell: "C7" } };
  const b = { ...base, amount: "1200.00", source: { sheet: "Rates", cell: "D7" } };
  assert.deepEqual(compareContractRevision([base], [a,b]), [{ kind: "ambiguous", system: [base], workbook: [a,b] }]);
});

test("S1-432 a price identity ignores decimal formatting without rounding actual drift", () => {
  assert.equal(revisionDecimalIdentity("1000"), revisionDecimalIdentity("1000.00"));
  assert.equal(revisionDecimalIdentity("00070.001000"), "70.001");
  assert.notEqual(revisionDecimalIdentity("1000.001"), revisionDecimalIdentity("1000"));
  assert.notEqual(revisionDecimalIdentity("1000.01"), revisionDecimalIdentity("1000"));
  assert.equal(revisionDecimalIdentity("not an amount"), null);
});
