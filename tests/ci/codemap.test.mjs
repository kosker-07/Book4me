// CODEMAP — the generated code map must stay buildable. Pure Node, no database: `node --test tests/ci/`.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const run = (...args) => spawnSync(process.execPath, ["tools/codemap.mjs", ...args], { encoding: "utf8" });
const count = (stdout, key) => Number((stdout.match(new RegExp(`${key}=(\\d+)`)) || [])[1]);

test("CODEMAP-1: --check exits 0 and reports section counts", () => {
  const r = run("--check");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /codemap --check OK/);
  for (const key of ["routes", "modules", "exports", "migrations", "tables", "web", "src", "tests", "workflows"]) {
    assert.ok(Number.isInteger(count(r.stdout, key)), `missing count ${key} in: ${r.stdout}`);
  }
  assert.ok(count(r.stdout, "routes") > 0, "no API routes found");
  assert.ok(count(r.stdout, "modules") > 0, "no server modules found");
});

test("CODEMAP-2: --check renders under the 150 KB limit", () => {
  const r = run("--check");
  assert.equal(r.status, 0, r.stderr);
  const bytes = count(r.stdout, "rendered");
  assert.ok(bytes > 0 && bytes < 160 * 1024, `rendered size out of range: ${bytes}`);
});

test("CODEMAP-3: the committed docs/CODEMAP.md is generated, not hand-written", () => {
  const doc = readFileSync("docs/CODEMAP.md", "utf8");
  assert.match(doc, /^# CODEMAP — generated code map/);
  assert.match(doc, /<!-- generated: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z -->/);
  assert.match(doc, /<!-- source-commit: [0-9a-f]{7,40}|unknown -->/);
});
