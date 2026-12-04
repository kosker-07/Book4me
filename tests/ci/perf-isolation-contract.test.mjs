import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readWorkflow } from "./workflow-model.mjs";

const workflow = readWorkflow(".github/workflows/bed4book-v1-server.yml");
const prPerf = (workflow.jobs?.server?.steps ?? []).find(step => /performance smoke/i.test(step.name ?? ""));
const run = prPerf?.run ?? "";
const perfSmoke = readFileSync("infra/scripts/perf-smoke.ts", "utf8");

test("PR performance smoke runs under a host-wide lock", () => {
  assert.ok(prPerf, "the server job must keep its performance smoke step");
  assert.match(run, /\bflock\b/, "the measurement must run under flock on the self-hosted host");
  assert.match(run, /\/tmp\/bed4book-perf\.lock/, "the lock file must be /tmp/bed4book-perf.lock");
  assert.match(run, /-w\s+1200\b/, "wait up to 20 minutes for the lock before failing");
});

test("PR performance smoke waits for an idle host and logs the load", () => {
  assert.match(run, /\/proc\/loadavg/, "the 1-minute load average must be read before measuring");
  assert.match(run, /\bnproc\b/, "the load must be compared with nproc");
  assert.match(run, /sleep\s+15\b/, "poll the load every 15 seconds");
  assert.match(run, /\b900\b/, "give up after at most 15 minutes of waiting");
  const uptimeCalls = run.match(/\buptime\b/g) ?? [];
  assert.ok(uptimeCalls.length >= 2, "log uptime before and after the measurement");
});

test("a busy host fails as HOST BUSY, never as a p95 verdict", () => {
  assert.match(run, /HOST BUSY/, "the timeout path must print a clear HOST BUSY message");
  assert.match(run, /HOST BUSY[^\n]*\n\s*exit 1/, "HOST BUSY must exit non-zero");
  assert.doesNotMatch(run, /continue-on-error/, "the perf step must not tolerate failures");
  assert.doesNotMatch(run, /perf-smoke\.ts[^\n]*\|\|\s*true/, "the perf script result must not be swallowed");
});

test("the 500 ms budget and the sample count are unchanged", () => {
  assert.match(perfSmoke, /PERF_SEARCH_P95_MS \|\| 500/, "search p95 budget stays at 500 ms");
  assert.match(perfSmoke, /PERF_SEARCHES \|\| 200/, "the search sample count stays at 200");
  assert.match(perfSmoke, /pct\(searchMs, 95\) > LIMIT_MS/, "the single FAIL verdict must stay in place");
});

test("CI-23-T9: perf smoke also measures search with flexDays=3 (S1-215)", () => {
  assert.match(perfSmoke, /PERF_SEARCH_FLEX_P95_MS \|\| 1500/, "the flex budget defaults to 1500 ms");
  assert.match(perfSmoke, /flexDays:\s*3/, "the flex loop must request the widest window");
  assert.match(perfSmoke, /\.\.\.stay\(/, "the flex loop must reuse the same stays (same seed, same n)");
  assert.match(perfSmoke, /search\+flex3/, "the flex measurement must print its own line");
  assert.match(perfSmoke, /S1-215/, "the flex line must name criterion S1-215");
  assert.match(perfSmoke, /pct\(flexMs, 95\) > FLEX_LIMIT_MS/, "the flex budget must fail the run on its own");
});

test("the nightly perf job and the concurrency block keep working", () => {
  assert.ok(workflow.jobs?.perf, "the nightly perf job must stay");
  assert.ok((workflow.jobs.perf.steps ?? []).some(step => /perf-booking-p95\.ts/.test(step.run ?? "")), "nightly J6 gate must stay");
  const text = readFileSync(".github/workflows/bed4book-v1-server.yml", "utf8");
  assert.match(text, /group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event_name \}\}/, "CI-16 concurrency group must stay intact");
});

test("nightly J6 shares the PR host lock and rejects busy hosts without measuring", () => {
  const j6 = (workflow.jobs?.perf?.steps ?? []).find(step => /J6 100-concurrent/.test(step.name ?? ""))?.run ?? "";
  const lock = /exec 9>\/tmp\/bed4book-perf\.lock[\s\S]*?flock -w 600 9/.exec(j6);
  const load = j6.indexOf("/proc/loadavg");
  const measure = j6.indexOf("npx tsx infra/scripts/perf-booking-p95.ts");
  assert.ok(lock && lock.index < load && load < measure, "lock and idle check must precede J6");
  assert.match(j6, /HOST BUSY[^\n]*J6 not measured[^\n]*\n\s*exit 1/g);
  assert.equal((j6.match(/HOST BUSY[^\n]*\n\s*exit 1/g) ?? []).length, 2);
  assert.match(j6, /sleep 15/);
  assert.match(j6, /perf-booking-p95\.ts \|\| result=\$\?[\s\S]*exit "\$result"/);
});
