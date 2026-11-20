// CI POLICY v2 — CI-7 backup/restore drill step (CI7-T1..T3). Pure Node, no database: `node --test tests/ci/`.
// The drill step printed "RESTORE DRILL FAILED: restored copy differs" on every green run, with nothing that
// told a reader (or the job) whether that came from the tampered self-test or from a broken drill.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readWorkflow } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const DRILL = "infra/scripts/backup-restore-drill.sh";

const drillStep = () => {
  const server = readWorkflow(WORKFLOW).jobs.server;
  const step = (server.steps ?? []).find(entry => String(entry.name ?? "").startsWith("Backup → restore drill"));
  assert.ok(step, `the backup → restore drill step is missing from the server job in ${WORKFLOW}`);
  return step;
};

const STUB = `#!/usr/bin/env bash
set -euo pipefail
case "\${STUB_MODE:-ok}" in
  ok)
    if [[ -n "\${DRILL_TAMPER_SQL:-}" ]]; then echo "RESTORE DRILL FAILED: restored copy differs"; exit 1; fi
    echo "RESTORE DRILL PASSED"; exit 0 ;;
  pristine-fails)
    echo "RESTORE DRILL FAILED: restored copy differs"; exit 1 ;;
  wrong-reason)
    if [[ -n "\${DRILL_TAMPER_SQL:-}" ]]; then echo "PostgreSQL 16 service container not found"; exit 2; fi
    echo "RESTORE DRILL PASSED"; exit 0 ;;
  *) echo "unknown STUB_MODE"; exit 9 ;;
esac
`;

// Runs the step body as the runner would (bash --noprofile --norc -eo pipefail), with the drill script
// replaced by a stub so no PostgreSQL is needed.
const runStep = (mode) => {
  const dir = mkdtempSync(join(tmpdir(), "ci7-"));
  const stub = join(dir, "drill-stub.sh");
  writeFileSync(stub, STUB);
  chmodSync(stub, 0o755);
  const body = String(drillStep().run).split(DRILL).join(stub);
  assert.ok(body.includes(stub), `the step must call ${DRILL}`);
  const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", body], {
    encoding: "utf8",
    env: { ...process.env, PGPORT: "5432", RUNNER_TEMP: dir, STUB_MODE: mode },
  });
  return { ...r, output: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};

test("CI7-T1: the real drill runs unguarded — no `|| true`, no `set +e`, no shell override", () => {
  const step = drillStep();
  assert.equal(step.shell, undefined, "the drill step must keep the default shell (bash -eo pipefail)");
  const body = String(step.run);
  assert.doesNotMatch(body, /set \+e/, "the drill step must not disable errexit");
  const pristine = body.split("\n").filter(line => line.includes(DRILL) && !line.includes("DRILL_TAMPER_SQL"));
  assert.equal(pristine.length, 1, "the step must call the drill once without tampering");
  assert.doesNotMatch(pristine[0], /\|\|\s*(true|exit\s+0|:)\s*$/, "a genuine drill failure must fail the job");
});

test("CI7-T2: the tampered self-test is detected and its output is labelled as the self-test", () => {
  const r = runStep("ok");
  assert.equal(r.status, 0, r.output);
  assert.match(r.output, /RESTORE DRILL PASSED/, "the pristine drill must pass");
  assert.match(r.output, /Self-test passed/);
  assert.doesNotMatch(r.output, /^RESTORE DRILL FAILED/m, "a green run must not print an unlabelled failure line");
  assert.match(r.output, /^\[[^\]]*self-test[^\]]*\] RESTORE DRILL FAILED/m, "the self-test output must be prefixed");
});

test("CI7-T3: a failure for another reason, or a pristine failure, fails the job", () => {
  const wrong = runStep("wrong-reason");
  assert.notEqual(wrong.status, 0, "a failure without the difference must fail the job");
  assert.doesNotMatch(wrong.output, /Self-test passed/, "an unrelated failure must not count as a passing self-test");
  const pristine = runStep("pristine-fails");
  assert.notEqual(pristine.status, 0, "a failing pristine drill must fail the job");
  assert.doesNotMatch(pristine.output, /Self-test passed/);
});
