import test from "node:test";
import assert from "node:assert/strict";
import type { FxRate } from "../../server/fx";
import { buildBenchmarkView, validateImmediateDiscount } from "../../server/rateRelay/benchmarkGate";

const fx = (rates: Record<string, string>) => ({
  capturedAt: "2026-11-20T00:00:00.000Z",
  rates: new Map(Object.entries(rates).map(([currency, eurPerUnit]) => [currency, {
    currency, eurPerUnit, historyId: null, source: "test", validAt: "2026-11-20T00:00:00.000Z",
  } as FxRate])),
});

const rates = fx({ USD: "0.9" });

test("RR-S1-08a benchmark is invisible unless the operator enabled it", () => {
  const entries = [{ hotelId: "h1", dmcId: "own", netMinor: 10000, currency: "EUR" }];
  assert.deepEqual(buildBenchmarkView({ enabled: false, hotelId: "h1", ownDmcId: "own", entries, fx: rates }),
    { visible: false });
  const off = { enabled: false, hotelId: "h1", ownDmcId: "own", entries } as never;
  assert.deepEqual(buildBenchmarkView(off), { visible: false });
});

test("RR-S1-08b entries for other hotels are ignored", () => {
  const view = buildBenchmarkView({
    enabled: true, hotelId: "h1", ownDmcId: "own",
    entries: [
      { hotelId: "h2", dmcId: "rival", netMinor: 100, currency: "EUR" },
      { hotelId: "h1", dmcId: "own", netMinor: 20000, currency: "EUR" },
      { hotelId: "h1", dmcId: "rival", netMinor: 15000, currency: "EUR" },
    ],
    fx: rates,
  });
  assert.deepEqual(view, { visible: true, ownRank: 2, bestPrice: 15000, currency: "EUR" });
});

test("RR-S1-08c operator margin is included in rank and best price", () => {
  const view = buildBenchmarkView({
    enabled: true, hotelId: "h1", ownDmcId: "own",
    entries: [
      { hotelId: "h1", dmcId: "a", netMinor: 10000, currency: "EUR", operatorMarginPct: 0 },
      { hotelId: "h1", dmcId: "b", netMinor: 9600, currency: "EUR", operatorMarginPct: 10 },
      { hotelId: "h1", dmcId: "own", netMinor: 10200, currency: "EUR", operatorMarginPct: 0 },
    ],
    fx: rates,
  });
  assert.equal(view.visible, true);
  assert.equal(view.visible && view.bestPrice, 10000);
  assert.equal(view.visible && view.ownRank, 2);
});

test("RR-S1-08d visible view exposes only rank, best price and currency", () => {
  const view = buildBenchmarkView({
    enabled: true, hotelId: "h1", ownDmcId: "own",
    entries: [
      { hotelId: "h1", dmcId: "own", netMinor: 9000, currency: "EUR" },
      { hotelId: "h1", dmcId: "dmc-rival-7", netMinor: 8000, currency: "EUR" },
      { hotelId: "h1", dmcId: "dmc-rival-9", netMinor: 7000, currency: "EUR" },
    ],
    fx: rates,
  });
  assert.deepEqual(Object.keys(view).sort(), ["bestPrice", "currency", "ownRank", "visible"]);
  const text = JSON.stringify(view);
  assert.equal(text.includes("rival"), false);
  assert.equal(text.includes("dmcId"), false);
  assert.equal(text.includes("count"), false);
  assert.deepEqual(Object.keys(buildBenchmarkView({ enabled: false, hotelId: "h1", ownDmcId: "own", entries: [] })),
    ["visible"]);
});

test("RR-S1-08e immediate discount must be a finite percentage in (0, 100)", () => {
  assert.equal(validateImmediateDiscount(10), true);
  assert.equal(validateImmediateDiscount(0.5), true);
  assert.equal(validateImmediateDiscount(99.99), true);
  assert.equal(validateImmediateDiscount(0), false);
  assert.equal(validateImmediateDiscount(-5), false);
  assert.equal(validateImmediateDiscount(100), false);
  assert.equal(validateImmediateDiscount(101), false);
  assert.equal(validateImmediateDiscount(Number.NaN), false);
  assert.equal(validateImmediateDiscount(Number.POSITIVE_INFINITY), false);
});

test("foreign currency entries are compared in EUR with the captured snapshot", () => {
  const view = buildBenchmarkView({
    enabled: true, hotelId: "h1", ownDmcId: "own",
    entries: [
      { hotelId: "h1", dmcId: "own", netMinor: 9000, currency: "EUR" },
      { hotelId: "h1", dmcId: "usd", netMinor: 10000, currency: "USD" },
    ],
    fx: rates,
  });
  assert.deepEqual(view, { visible: true, ownRank: 1, bestPrice: 9000, currency: "EUR" });
});

test("an entry without a usable FX rate is not compared", () => {
  const view = buildBenchmarkView({
    enabled: true, hotelId: "h1", ownDmcId: "own",
    entries: [
      { hotelId: "h1", dmcId: "own", netMinor: 9000, currency: "EUR" },
      { hotelId: "h1", dmcId: "x", netMinor: 100, currency: "GBP" },
    ],
    fx: rates,
  });
  assert.deepEqual(view, { visible: true, ownRank: 1, bestPrice: 9000, currency: "EUR" });
});

test("own DMC without an entry gets a best price but no rank", () => {
  const view = buildBenchmarkView({
    enabled: true, hotelId: "h1", ownDmcId: "absent",
    entries: [{ hotelId: "h1", dmcId: "other", netMinor: 5000, currency: "EUR" }],
    fx: rates,
  });
  assert.deepEqual(view, { visible: true, ownRank: null, bestPrice: 5000, currency: "EUR" });
});

test("no comparable data keeps the view visible without rank or price", () => {
  const view = buildBenchmarkView({
    enabled: true, hotelId: "h1", ownDmcId: "own",
    entries: [{ hotelId: "h2", dmcId: "other", netMinor: 5000, currency: "EUR" }],
    fx: rates,
  });
  assert.deepEqual(view, { visible: true, ownRank: null, bestPrice: null, currency: null });
});
