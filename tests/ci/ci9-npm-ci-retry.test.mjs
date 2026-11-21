// CI POLICY — CI-9 npm ci retries after ETXTBSY (CI9-T1..T3). Pure Node, no database.
// Symptom in nightly run 44862581994: mutation shard 9 died in `npm ci` with
//   spawnSync .../node_modules/esbuild/bin/esbuild ETXTBSY
// before it ran a single mutation. On the self-hosted runners a half-written esbuild binary can still be
// busy when the installer validates it. Every `npm ci` in the server workflow must retry, clear the partial
// install, and still fail the job when every attempt fails.
import test from "node:test";
import assert from "node:assert/strict";
import { readWorkflow } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-v1-server.yml";

const npmCiSteps = () => {
  const { jobs } = readWorkflow(WORKFLOW);
  const found = [];
  for (const [jobName, job] of Object.entries(jobs)) {
    for (const step of job.steps ?? []) {
      if (typeof step.run === "string" && /\bnpm ci\b/.test(step.run)) found.push({ jobName, step });
    }
  }
  return found;
};

test("CI9-T1: every npm ci lives in a step that retries at least three times", () => {
  const steps = npmCiSteps();
  assert.ok(steps.length >= 3, `expected npm ci in server, perf and mutation jobs, found ${steps.length}`);
  for (const { jobName, step } of steps) {
    assert.match(step.run, /for attempt in 1 2 3(?: 4| 5)?; do/, `${jobName}: npm ci must loop over at least three attempts`);
    assert.match(step.run, /if npm ci; then/, `${jobName}: the install command must be guarded so a failure retries`);
  }
});

test("CI9-T2: a retry clears the partial install so a busy esbuild binary is replaced", () => {
  for (const { jobName, step } of npmCiSteps()) {
    assert.match(step.run, /rm -rf node_modules/, `${jobName}: ETXTBSY comes from a half-written esbuild binary; clear node_modules between attempts`);
  }
});

test("CI9-T3: exhausting the attempts still fails the job", () => {
  for (const { jobName, step } of npmCiSteps()) {
    assert.match(step.run, /exit 1$|exit 1$/m, `${jobName}: the step must exit non-zero after the last attempt`);
  }
});
