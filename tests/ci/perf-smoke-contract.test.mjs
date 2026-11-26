import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../../infra/scripts/perf-smoke.ts", import.meta.url), "utf8");

test("search smoke defaults to a 500 ms p95 budget", () => {
  assert.match(source, /const LIMIT_MS = Number\(process\.env\.PERF_SEARCH_P95_MS \|\| 500\);/);
});

test("warm-up completes and reports its own samples before measured searches", () => {
  const warmup = source.indexOf("warmupMs.push(");
  const report = source.indexOf("stats(warmupMs)");
  const measuredLoop = source.indexOf("w < SEARCHES / CONCURRENCY");
  const measurement = source.indexOf("searchMs.push(");

  assert.ok(warmup >= 0, "warm-up must record samples separately");
  assert.ok(warmup < report && report < measuredLoop, "report warm-up before the measured loop");
  assert.ok(measuredLoop < measurement, "only the measured loop may record search samples");
  assert.equal([...source.matchAll(/\bsearchMs\.push\(/g)].length, 1);

  const requests = [...source.matchAll(/post\("\/api\/agency\/searches"/g)]
    .filter(({ index }) => index < measurement);
  assert.equal(requests.length, 2, "one request site for warm-up and one for measurement");
  assert.ok(requests[0].index < measuredLoop && measuredLoop < requests[1].index);
});

test("measured searches use one request per sample and a single failing p95 verdict", () => {
  const measuredLoop = source.indexOf("w < SEARCHES / CONCURRENCY");
  const measurement = source.indexOf("searchMs.push(");
  const request = source.indexOf('post("/api/agency/searches"', measuredLoop);

  assert.match(
    source.slice(request, measurement),
    /^post\("\/api\/agency\/searches", stay\(w \* CONCURRENCY \+ k\), token\);\s*$/,
  );
  assert.doesNotMatch(source, /\bretry\w*\b/i);
  assert.equal([...source.matchAll(/pct\(searchMs,\s*95\)/g)].length, 1);
  assert.match(source, /if \(pct\(searchMs, 95\) > LIMIT_MS\) \{[^\n]*process\.exit\(1\);/);
});
