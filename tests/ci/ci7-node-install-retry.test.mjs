// CI POLICY — CI-7.3 pinned npm installs retry after a corrupt cache (CI7-T1..T3). Pure Node, no database.
// Symptom in CI: `npm install pdfjs-dist@4.10.38` fails once with EINTEGRITY, the step fails the job, and a
// rerun without a cache clear hits the same tarball. Every step that installs the PDF parser must retry with a
// cache clean in between and still fail the job when every attempt fails.
import test from "node:test";
import assert from "node:assert/strict";
import { readWorkflow } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const installSteps = () => {
  const { jobs } = readWorkflow(WORKFLOW);
  const found = [];
  for (const [jobName, job] of Object.entries(jobs)) {
    for (const step of job.steps ?? []) {
      if (typeof step.run === "string" && step.run.includes("pdfjs-dist")) found.push({ jobName, step });
    }
  }
  return found;
};

test("CI7-T1: every pdfjs-dist install lives in a step that retries at least three times", () => {
  const steps = installSteps();
  assert.ok(steps.length >= 2, `expected the PDF parser install in server and mutation shards, found ${steps.length}`);
  for (const { jobName, step } of steps) {
    assert.match(step.run, /for attempt in 1 2 3(?: 4| 5)?; do/, `${jobName}: install must loop over at least three attempts`);
    assert.match(step.run, /if npm install[^;]*; then/, `${jobName}: the install command must be guarded so a failure retries`);
  }
});

test("CI7-T2: the retry clears the npm cache, so a corrupt cached tarball is not reused", () => {
  for (const { jobName, step } of installSteps()) {
    assert.match(step.run, /npm cache clean --force/, `${jobName}: a retry must clear the npm cache (EINTEGRITY is a bad cached tarball)`);
  }
});

test("CI7-T3: exhausting the attempts still fails the job", () => {
  for (const { jobName, step } of installSteps()) {
    assert.match(step.run, /^ {0,10}exit 1$|exit 1$/m, `${jobName}: the step must exit non-zero after the last attempt`);
  }
});
