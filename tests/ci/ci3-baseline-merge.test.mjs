// CI POLICY v1 — CI-3 baseline merge resolver (CI3-T7..T7d). Pure Node, no database: `node --test tests/ci/`.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SCRIPT = "infra/scripts/ci3-baseline-merge.mjs";
const MUTATION_CHECK = "infra/scripts/mutation-check.mjs";
const runMerge = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
const tmp = () => mkdtempSync(join(tmpdir(), "ci3merge-"));
const entry = (id, extra = {}) => ({ id, what: `${id} fixture`, expect: ["S1-040"],
  tests: ["tests/server/dmc-onboarding.integration.test.ts"], edits: [["server/http.ts", "a", "b"]], ...extra });
const writeSide = (dir, name, entries) => {
  const p = join(dir, name);
  writeFileSync(p, `${JSON.stringify(entries, null, 1)}\n`);
  return p;
};

test("CI3-T7: disjoint ids from both sides are unioned (first side's order, then the second side's new ids)", () => {
  const d = tmp();
  const ours = writeSide(d, "ours.json", [entry("M9001"), entry("M9002")]);
  const theirs = writeSide(d, "theirs.json", [entry("M9003")]);
  const out = join(d, "out.json");
  const r = runMerge("--ours", ours, "--theirs", theirs, "--out", out);
  assert.equal(r.status, 0, r.stderr);
  const merged = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual(merged.map(m => m.id), ["M9001", "M9002", "M9003"]);
  assert.deepEqual(merged, [entry("M9001"), entry("M9002"), entry("M9003")]);
});

test("CI3-T7b: an identical shared id is kept exactly once", () => {
  const d = tmp();
  const shared = entry("M9001");
  const ours = writeSide(d, "ours.json", [shared, entry("M9002")]);
  const theirs = writeSide(d, "theirs.json", [entry("M9003"), shared]);
  const out = join(d, "out.json");
  const r = runMerge("--ours", ours, "--theirs", theirs, "--out", out);
  assert.equal(r.status, 0, r.stderr);
  const merged = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(merged.filter(m => m.id === "M9001").length, 1);
  assert.deepEqual(merged.map(m => m.id), ["M9001", "M9002", "M9003"]);
});

test("CI3-T7c: the same id with different content exits 1 with \"conflicting mutation id\" and writes nothing", () => {
  const d = tmp();
  const ours = writeSide(d, "ours.json", [entry("M9001", { expect: ["A"] })]);
  const theirs = writeSide(d, "theirs.json", [entry("M9001", { expect: ["B"] })]);
  const out = join(d, "out.json");
  const r = runMerge("--ours", ours, "--theirs", theirs, "--out", out);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /conflicting mutation id M9001/);
  assert.equal(existsSync(out), false, "a conflicting merge must not write a partial file");
});

test("CI3-T7d: merging two halves of the frozen baseline reproduces it and still passes CI3-T6", async () => {
  const base = JSON.parse(readFileSync("tests/ci/ci3-baseline.json", "utf8"));
  const d = tmp();
  const mid = Math.floor(base.length / 2);
  const ours = writeSide(d, "ours.json", base.slice(0, mid));
  const theirs = writeSide(d, "theirs.json", base.slice(mid));
  const out = join(d, "out.json");
  const r = runMerge("--ours", ours, "--theirs", theirs, "--out", out);
  assert.equal(r.status, 0, r.stderr);
  const merged = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual(merged, base, "half + half must reproduce the frozen list in order");
  // Same assertions as CI3-T6: the id set matches the mutation set and every entry is
  // byte-identical to the frozen inline list. The resolver never reads infra/mutations/.
  const ids = JSON.parse(spawnSync(process.execPath, [MUTATION_CHECK, "--list-json"], { encoding: "utf8" }).stdout);
  assert.deepEqual([...ids].sort(), merged.map(m => m.id).sort());
  for (const want of merged) {
    const got = (await import(pathToFileURL(`infra/mutations/${want.id}.mjs`).href)).default;
    assert.deepEqual(got, want, `${want.id} differs from the frozen inline list`);
  }
});
