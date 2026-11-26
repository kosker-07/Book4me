// Transfer voucher/proforma lines are pure text so both PDFs cannot drift apart.
import test from "node:test";
import assert from "node:assert/strict";
import { transferCancellationText, transferFlightText, transferPassengersText } from "../../server/transfer-document";
import { t } from "../../server/documents-i18n";

const label = (lang: "en" | "tr" | "ar" | "ru") => (key: string, params?: Record<string, string>) => t(lang, key, params);

test("transfer documents show the saved cancellation type together with its policy", () => {
  const text = transferCancellationText("cancellable", { freeUntilHours: 24, percents: [100, 50, 0] }, label("en"));
  assert.equal(text, "cancellable · free until 24 h before · penalties 100/50/0%");
});

test("transfer documents mark missing terms instead of printing an empty line", () => {
  assert.equal(transferCancellationText(null, null, label("en")), "Terms not defined");
});

test("transfer cancellation terms follow the document language (AR and RU, not English)", () => {
  assert.equal(transferCancellationText("cancellable", { freeUntilHours: 24 }, label("ar")),
    "cancellable · مجاناً حتى 24 ساعة قبل");
  assert.equal(transferCancellationText("cancellable", { percents: [100, 50] }, label("ru")),
    "cancellable · штрафы 100/50%");
  assert.equal(transferCancellationText(null, null, label("ru")), "Условия не определены");
  assert.equal(transferCancellationText(null, null, label("tr")), "Koşullar tanımlı değil");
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
