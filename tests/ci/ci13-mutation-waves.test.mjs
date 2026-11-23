// CI POLICY v1 — CI-13 mutation sweep in runner-sized waves (CI13-T1..T2). Pure Node, no database.
// Base run 45186726981 (@f98682be): 20 of 29 shards were cancelled at the 75-min cap while
// max-parallel was 10 and the pool is shared laptops. Nothing is relaxed here: every mutant still runs.
// One controlled wave at a small max-parallel must stay well under the cap, and every shard must
// write its own duration to the job summary so the next wave size is picked from data, not a guess.
import test from "node:test";
import assert from "node:assert/strict";
import { readWorkflow } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const job = () => {
  const mutation = readWorkflow(WORKFLOW).jobs?.mutation;
  assert.ok(mutation, `job "mutation" is missing from ${WORKFLOW}`);
  return mutation;
};
const stepText = (name) => (job().steps ?? [])
  .map(step => [step.name, step.run].filter(Boolean).join("\n")).join("\n");

test("CI13-T1: the sweep runs in a runner-sized wave and never fails fast", () => {
  const mutation = job();
  assert.equal(mutation.strategy["fail-fast"], "false", "fail-fast false keeps every shard running");
  const parallel = Number(mutation.strategy["max-parallel"]);
  assert.ok(Number.isInteger(parallel) && parallel >= 1, `max-parallel must be a number, got ${mutation.strategy["max-parallel"]}`);
  // Run 45186726981 cancelled shards 1-20 (grouped 10 at a time) at the 75-min cap, so 10 is above the
  // measured capacity. Wave 1 starts at 3; raise it only when the summary shows a shard well under the cap.
  assert.ok(parallel <= 3, `max-parallel ${parallel} is above the measured wave of 3`);
});

test("CI13-T2: each shard records its own duration in the job summary and keeps its exit status", () => {
  const shard = stepText("mutation");
  assert.match(shard, /GITHUB_STEP_SUMMARY/, "the shard step must write to the job summary");
  assert.match(shard, /duration:/, "the summary must record a duration for the shard");
  assert.match(shard, /SHARD_INDEX/, "the summary must name the shard index");
  // The wrapper must not swallow a red shard: mutation-check's exit status becomes the step status.
  assert.match(shard, /status=\$\?[\s\S]*exit "\$status"/, "the step must exit with mutation-check's own status");
});
