// CI POLICY v1 — CI-13 shard re-run selection (CI13-T3..T6). Pure Node, no database.
// A cancelled shard must be re-runnable alone, without starting a new full sweep. The dispatch input
// `shards` is a comma list of planned shard indexes (empty = all). Every selected shard must still run,
// and mutation-final must never turn a cancelled/skipped shard into a pass.
import test from "node:test";
import assert from "node:assert/strict";
import { readWorkflow } from "./workflow-model.mjs";
import { parseShardIndexes, selectShards } from "../../infra/scripts/mutation-select-shards.mjs";

const WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const plan = (idsPerShard) => ({
  chunk: 3,
  reason: "full-sweep:push",
  count: idsPerShard.reduce((n, ids) => n + ids.length, 0),
  shards: idsPerShard.map((ids, i) => ({ index: i + 1, only: ids.join(",") })),
});

test("CI13-T3: empty selection keeps the whole plan", () => {
  const p = plan([["M1", "M2", "M3"], ["M4"], ["M5", "M6"]]);
  const all = selectShards(p, "");
  assert.equal(all.count, 6);
  assert.deepEqual(all.shards.map(shard => shard.index), [1, 2, 3]);
  assert.deepEqual(parseShardIndexes("  ", 3), [1, 2, 3]);
});

test("CI13-T4: a comma list selects only those shards, with an accurate mutation count", () => {
  const p = plan([["M1", "M2", "M3"], ["M4"], ["M5", "M6"]]);
  const picked = selectShards(p, "3, 1");
  assert.deepEqual(picked.shards.map(shard => shard.index), [1, 3]);
  assert.equal(picked.count, 5, "count must be the IDs in the selected shards, not the plan total");
  assert.deepEqual(picked.shards.map(shard => shard.only), ["M1,M2,M3", "M5,M6"]);
});

test("CI13-T5: an unknown or duplicated shard index fails loudly instead of skipping a mutant", () => {
  const p = plan([["M1"], ["M2"], ["M3"]]);
  assert.throws(() => parseShardIndexes("99", 3), /outside the planned range/);
  assert.throws(() => parseShardIndexes("0", 3), /outside the planned range/);
  assert.throws(() => parseShardIndexes("2,2", 3), /listed twice/);
  assert.throws(() => parseShardIndexes("two", 3), /Invalid shard index/);
});

test("CI13-T6: the workflow exposes the shards input and mutation-final rejects a non-success shard", () => {
  const wf = readWorkflow(WORKFLOW);
  const dispatch = wf.on?.workflow_dispatch;
  assert.ok(dispatch && typeof dispatch === "object", "workflow_dispatch must declare inputs");
  const input = dispatch.inputs?.shards;
  assert.ok(input, "workflow_dispatch.inputs.shards must exist");
  assert.equal(String(input.required), "false", "shards must be optional (empty = all)");
  assert.equal(String(input.default), "", "the shards default must be empty (= all shards)");

  const planStep = (wf.jobs["mutation-plan"].steps ?? []).find(step => step.id === "plan");
  assert.ok(planStep, "mutation-plan must keep the plan step");
  assert.equal(planStep.env?.SHARDS_INPUT, "${{ inputs.shards }}", "the plan step must read the shards input");
  assert.match(planStep.run ?? "", /mutation-select-shards\.mjs/, "the plan step must filter through the selector");

  const finalRun = (wf.jobs["mutation-final"].steps ?? []).map(step => step.run ?? "").join("\n");
  assert.match(finalRun, /test "\$\{\{ needs\.mutation\.result \}\}" = "success"/,
    "mutation-final must require the mutation matrix result to be success (cancelled/skipped fail)");
  assert.doesNotMatch(finalRun, /skipped'?"?\s*(=|==)\s*"?(pass|success)/i,
    "a skipped shard must never count as a pass");
});
