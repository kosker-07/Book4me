// CI POLICY v1 — CI-3 regression contract (CI3-T4..T6).
// Tests-first: these tests intentionally fail until the per-ID loader and planner are implemented.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const script = "infra/scripts/mutation-check.mjs";
function plan(changed) {
  return spawnSync(process.execPath, [script, "--plan", "--changed-files", changed.join(",")], { encoding: "utf8" });
}
test("CI3-T4: adding only M9001 selects M9001 without full sweep", () => {
  const r = plan(["infra/mutations/M9001.mjs"]);
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(r.stdout);
  assert.deepEqual(p.selected, ["M9001"]);
  assert.equal(p.fullSweep, false);
});
test("CI3-T5: duplicate mutation IDs are rejected", () => {
  const files = readdirSync("infra/mutations").filter(x => /^M\\d+\\.mjs$/.test(x));
  const ids = files.map(x => readFileSync(join("infra/mutations", x), "utf8").match(/id:\\s*["'](M\\d+)["']/)?.[1]);
  assert.equal(ids.length, new Set(ids).size, "duplicate mutation id");
});
test("CI3-T6: loader inventory matches frozen inline baseline", () => {
  const baseline = JSON.parse(readFileSync("tests/ci/ci3-baseline.json", "utf8"));
  const files = readdirSync("infra/mutations").filter(x => /^M\\d+\\.mjs$/.test(x)).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1)));
  assert.deepEqual(files.map(x => x.replace(/\\.mjs$/, "")), baseline.ids);
});
