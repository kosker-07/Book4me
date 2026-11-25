import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { readWorkflow } from "./workflow-model.mjs";

const directory = ".github/workflows";
const isUpload = step => /^actions\/upload-artifact@/i.test(step.uses ?? "");
const isBrowserCheck = step => /\b(?:node\s+(?:tests\/(?:e2e\/|ui-flow\.js\b)|browser-qa\.cjs\b)|playwright\s+test\b)/.test(step.run ?? "");
const checkedWorkflows = [
  "bed4book-web-ui.yml",
  "corporate-ai-first-qa.yml",
  "corporate-browser.yml",
];

const uploadJobs = readdirSync(directory)
  .filter(file => /\.ya?ml$/.test(file))
  .flatMap(file => Object.entries(readWorkflow(`${directory}/${file}`).jobs ?? {})
    .map(([job, { steps = [] }]) => ({ file, job, steps }))
    .filter(({ steps }) => steps.some(isUpload)));

test("Artifact uploads tolerate failures and expire within seven days", () => {
  for (const file of checkedWorkflows) {
    assert.ok(uploadJobs.some(job => job.file === file), `expected artifact uploads in ${file}`);
  }

  const violations = [];
  for (const { file, job, steps } of uploadJobs) {
    for (const step of steps.filter(isUpload)) {
      const location = `${file} / ${job} / ${step.name ?? step.uses}`;
      if (step["continue-on-error"] !== "true") {
        violations.push(`${location}: must set continue-on-error: true`);
      }
      const retention = Number(step.with?.["retention-days"]);
      if (!Number.isInteger(retention) || retention < 1 || retention > 7) {
        violations.push(`${location}: must set retention-days to an integer from 1 to 7`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("Artifact uploads follow all browser checks in their job", () => {
  for (const file of checkedWorkflows) {
    assert.ok(uploadJobs.some(job => job.file === file && job.steps.some(isBrowserCheck)),
      `expected browser checks in an upload job in ${file}`);
  }

  const earlyUploads = [];
  for (const { file, job, steps } of uploadJobs) {
    const lastBrowserCheck = steps.findLastIndex(isBrowserCheck);
    if (lastBrowserCheck < 0) continue;
    for (const step of steps.slice(0, lastBrowserCheck).filter(isUpload)) {
      earlyUploads.push(`${file} / ${job} / ${step.name ?? step.uses}`);
    }
  }
  assert.deepEqual(earlyUploads, []);
});
