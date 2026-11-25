import assert from "node:assert/strict";
import test from "node:test";
import { readWorkflow } from "./workflow-model.mjs";

const workflow = ".github/workflows/bed4book-web-ui.yml";
const steps = readWorkflow(workflow).jobs.web.steps;
const isUpload = step => /^actions\/upload-artifact@/i.test(step.uses ?? "");
const isBrowserCheck = step => /\bnode\s+tests\/(?:e2e\/|ui-flow\.js\b)/.test(step.run ?? "");

test("Web UI artifact uploads tolerate failures and expire within seven days", () => {
  const uploads = steps.filter(isUpload);
  assert.ok(uploads.length > 0, "expected web UI artifact uploads");

  const violations = [];
  for (const step of uploads) {
    if (step["continue-on-error"] !== "true") {
      violations.push(`${step.name}: must set continue-on-error: true`);
    }
    const retention = Number(step.with?.["retention-days"]);
    if (!Number.isInteger(retention) || retention < 1 || retention > 7) {
      violations.push(`${step.name}: must set retention-days to an integer from 1 to 7`);
    }
  }
  assert.deepEqual(violations, []);
});

test("Web UI artifact uploads follow all browser checks", () => {
  const lastBrowserCheck = steps.findLastIndex(isBrowserCheck);
  assert.ok(lastBrowserCheck >= 0, "expected web UI browser checks");
  const earlyUploads = steps.slice(0, lastBrowserCheck).filter(isUpload);
  assert.deepEqual(earlyUploads.map(step => step.name), []);
});
