import assert from "node:assert/strict";
import { test } from "node:test";
import { percentile } from "../../infra/scripts/perf-smoke";

test("search p95 uses nearest rank without reordering the samples", () => {
  const samples = Array.from({ length: 20 }, (_, index) => 20 - index);
  assert.equal(percentile(samples, 95), 19);
  assert.equal(percentile(samples, 50), 10);
  assert.equal(samples[0], 20);
});

test("search p95 uses the maximum when fewer than 20 samples were collected", () => {
  assert.equal(percentile([120, 500, 140], 95), 500);
});
