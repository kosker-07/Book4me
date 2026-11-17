// CI POLICY v1 — CI-3 per-ID mutation loader (CI3-T4..T6). Pure Node, no database: `node --test tests/ci/`.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SCRIPT = "infra/scripts/mutation-check.mjs";
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
const copyOfMutations = () => { const d = mkdtempSync(join(tmpdir(), "ci3-")); cpSync("infra/mutations", d, { recursive: true }); return d; };
const idFile = (id, extra = "") => `export default ${JSON.stringify({ id, what: `${id} fixture`, expect: ["S1-040"],
  tests: ["tests/server/dmc-onboarding.integration.test.ts"], edits: [["server/http.ts", "a", "b"]] })};${extra}\n`;

test("CI3-T4: a PR that only adds infra/mutations/M9001.mjs selects only M9001 (no full sweep)", () => {
  const dir = copyOfMutations();
  writeFileSync(join(dir, "M9001.mjs"), idFile("M9001"));
  const r = run("--plan", "--mutations-dir", dir, "--changed-files", `${dir}/M9001.mjs`);
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(r.stdout);
  assert.deepEqual(p.selected, ["M9001"]);
  assert.equal(p.fullSweep, false);
  assert.equal(p.reason, "affected");
});

test("CI3-T4b: a loader/harness change runs the full sweep; an unrelated change selects nothing (0 selected → PASS)", () => {
  const all = JSON.parse(run("--list-json").stdout);
  const harness = JSON.parse(run("--plan", "--changed-files", SCRIPT).stdout);
  assert.equal(harness.fullSweep, true);
  assert.deepEqual(harness.selected, all);
  const none = JSON.parse(run("--plan", "--changed-files", "docs/README.md").stdout);
  assert.deepEqual(none.selected, []);
  assert.equal(none.fullSweep, false);
});

test("CI3-T5: the same id in two files fails the plan with \"duplicate mutation id\"", () => {
  const dir = copyOfMutations();
  writeFileSync(join(dir, "M9001.mjs"), idFile("M60"));
  const r = run("--plan", "--mutations-dir", dir, "--changed-files", "docs/x.md");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /duplicate mutation id M60/);
  const stray = copyOfMutations();
  writeFileSync(join(stray, "helper.mjs"), "export default {};\n");
  const s = run("--plan", "--mutations-dir", stray, "--changed-files", "docs/x.md");
  assert.notEqual(s.status, 0);
  assert.match(s.stderr, /stray mutation file/);
});

test("CI3-T6: loaded ID set + edits are byte-identical to the frozen inline list (incl. M63, M64, M69)", async () => {
  const baseline = JSON.parse(readFileSync("tests/ci/ci3-baseline.json", "utf8"));
  // The script runs on import, so read through --list-json + the id files themselves.
  const ids = JSON.parse(run("--list-json").stdout);
  assert.deepEqual([...ids].sort(), baseline.map(m => m.id).sort());
  for (const id of ["M63", "M64", "M69"]) assert.ok(ids.includes(id), `${id} missing`);
  for (const want of baseline) {
    const got = (await import(pathToFileURL(`infra/mutations/${want.id}.mjs`).href)).default;
    assert.deepEqual(got, want, `${want.id} differs from the frozen inline list`);
  }
});
