// Transfer voucher/proforma lines are pure text so both PDFs cannot drift apart.
import test from "node:test";
import assert from "node:assert/strict";
import { transferCancellationText, transferFlightText, transferPassengersText } from "../../server/transfer-document";

test("transfer documents show the saved cancellation type together with its policy", () => {
  const text = transferCancellationText("cancellable", { freeUntilHours: 24, percents: [100, 50, 0] });
  assert.equal(text, "cancellable · free until 24 h before · penalties 100/50/0%");
});

test("transfer documents mark missing terms instead of printing an empty line", () => {
  assert.equal(transferCancellationText(null, null), "Terms not defined");
});

test("the flight line never ends with a dangling separator", () => {
  assert.equal(transferFlightText("TK1234", null, "flight info missing"), "TK1234");
  assert.equal(transferFlightText(null, null, "flight info missing"), "flight info missing");
  assert.equal(transferFlightText("TK1234", "2027-03-10T08:30:00Z", "flight info missing"), "TK1234 · 2027-03-10 08:30 UTC");
});

test("the passenger line uses the document language labels", () => {
  const label = (k: string) => ({ adult: "adult", child: "child", infant: "infant" } as Record<string, string>)[k] ?? k;
  assert.equal(transferPassengersText(2, 1, 0, label), "2 adult, 1 child, 0 infant");
});
