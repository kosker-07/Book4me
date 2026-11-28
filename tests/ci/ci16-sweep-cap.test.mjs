// CI POLICY v3 — CI-16 the nightly sweep must fit its caps and must not be cancelled by pushes (CI16-T1..T4).
// Pure Node, no database: `node --test tests/ci/`.
// Evidence 24 Nov 2026 (dispatch run 45343283773 @db930c3): 3 mutants per shard at a 75-min cap; all 28
// shards were cancelled exactly at the cap (3 x ~23 min per full server suite + ~6 min install = 75 min).
// Second cause: schedule run 45342530452 lost ~25 shards when a push on the base ref started, because the
// workflow-level concurrency group is shared by every event and `cancel-in-progress` is true.
// CI-16 fixes both without dropping a mutant or relaxing any gate.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readWorkflow, evaluateIf, eventContext } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const SCRIPT = "infra/scripts/mutation-shard-plan.mjs";

// Measured cost on the shared self-hosted pool. The old 23 min came from 3-ID shards that were cancelled at
// the 75-min cap under 30-way contention, not from a shard that ran to completion. CI-24 (#1236) measured the
// completed sweeps instead: run 45955101152 ran 47 shards in 6 waves of 8 in ~199 min (~33 min per 2-ID shard),
// and nightly 45756750260 ran every 2-ID shard in 16-19 min (111 min total). Worst case 199/6 = ~33 min per
// shard; with the ~6 min install that is ~13.6 min per mutant, rounded up to 15 for every shard.
const PER_MUTANT_MINUTES = 15;
const INSTALL_MINUTES = 6;
const MIN_HEADROOM = 0.2;
const SWEEP_BUDGET_MINUTES = 6 * 60;
// 20 runners are registered, 13 were busy at 2026-11-24 04:31Z, so the wave must stay small: the wave that
// failed (10 shards x 3 mutants = 30 concurrent suites) is the ceiling, never the target.
const FAILED_WAVE_SUITES = 30;
const MEASURED_BAD_WAVE = 10;

const plan = () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const workflow = () => readWorkflow(WORKFLOW);
const mutation = () => {
  const job = workflow().jobs?.mutation;
  assert.ok(job, `job "mutation" is missing from ${WORKFLOW}`);
  return job;
};
const shardMinutes = chunk => chunk * PER_MUTANT_MINUTES + INSTALL_MINUTES;
const fill = (expr, event) => {
  const context = eventContext(event);
  context.github.workflow = "bed4book-v1-server";
  context.github.ref = "refs/heads/claude/clever-thompson-awnwcc";
  return evaluateIf(String(expr), context);
};
const unbrace = expr => String(expr).replace(/\$\{\{/g, "").replace(/\}\}/g, "").trim();

test("CI16-T1: one shard fits the mutation cap with >= 20% headroom at the measured cost", () => {
  const cap = Number(mutation()["timeout-minutes"]);
  assert.ok(Number.isFinite(cap) && cap >= 120,
    `mutation timeout-minutes must be >= 120, got ${mutation()["timeout-minutes"]}`);
  const chunk = plan().chunk;
  assert.equal(chunk, 2, "a shard carries at most 2 mutants: 3 x 23 + 6 = 75 min exactly exhausted the old 75-min cap");
  const used = shardMinutes(chunk);
  assert.ok(used <= cap * (1 - MIN_HEADROOM),
    `a ${chunk}-mutant shard needs ${used} min, above ${(1 - MIN_HEADROOM) * 100}% of the ${cap}-min cap`);
});

test("CI16-T2: the full sweep ends under 6 h on the free runner capacity", () => {
  const job = mutation();
  const parallel = Number(job.strategy?.["max-parallel"]);
  assert.ok(Number.isInteger(parallel) && parallel >= 1,
    `max-parallel must be a number, got ${job.strategy?.["max-parallel"]}`);
  assert.ok(parallel <= MEASURED_BAD_WAVE,
    `max-parallel ${parallel} is above the ${MEASURED_BAD_WAVE}-shard wave that already failed`);
  const sweep = plan();
  assert.ok(parallel * sweep.chunk < FAILED_WAVE_SUITES,
    `${parallel} shards x ${sweep.chunk} mutants = ${parallel * sweep.chunk} concurrent suites, at the ${FAILED_WAVE_SUITES} that failed`);
  const waves = Math.ceil(sweep.shards.length / parallel);
  const total = waves * shardMinutes(sweep.chunk);
  assert.ok(total <= SWEEP_BUDGET_MINUTES,
    `${sweep.shards.length} shards in waves of ${parallel} need ${total} min, above the ${SWEEP_BUDGET_MINUTES}-min budget`);
});

test("CI16-T3: a push cannot cancel a running schedule or dispatch sweep, push/PR still self-cancel", () => {
  const concurrency = workflow().concurrency;
  assert.ok(concurrency?.group, "the workflow must declare a concurrency group");
  const cancel = event => fill(unbrace(concurrency["cancel-in-progress"]), event);
  for (const event of ["schedule", "workflow_dispatch"]) {
    assert.equal(cancel(event), false, `${event} runs must not be cancelled by a newer run`);
  }
  for (const event of ["push", "pull_request"]) {
    assert.equal(cancel(event), true, `${event} runs must keep cancelling their own older runs`);
  }
  assert.match(String(concurrency.group), /github\.event_name/,
    "the group must include the event, so a push never lands in a sweep's group");
  const groupFor = event => String(concurrency.group).replace(/\$\{\{\s*github\.event_name\s*\}\}/g, event);
  assert.notEqual(groupFor("schedule"), groupFor("push"), "schedule and push must not share a concurrency group");
  assert.notEqual(groupFor("workflow_dispatch"), groupFor("push"), "dispatch and push must not share a concurrency group");
});

test("CI16-T4: the smaller shard drops no mutant and keeps every ID exactly once", () => {
  const ids = plan();
  const assigned = ids.shards.flatMap(shard => shard.only.split(","));
  assert.equal(assigned.length, ids.count, "the sweep must run every selected mutant exactly once");
  assert.equal(new Set(assigned).size, ids.count, "an ID is assigned twice");
  assert.ok(ids.shards.every(shard => shard.only.split(",").length <= 2), "a shard carries more than 2 IDs");
});

test("CI16-T5: the sweep keeps room for 30 more mutants", () => {
  const sweep = plan();
  const parallel = Number(mutation().strategy?.["max-parallel"]);
  assert.ok(Number.isInteger(parallel) && parallel >= 1,
    `max-parallel must be a number, got ${mutation().strategy?.["max-parallel"]}`);
  const waves = Math.floor(SWEEP_BUDGET_MINUTES / shardMinutes(sweep.chunk));
  const capacity = parallel * waves * sweep.chunk;
  const headroom = capacity - sweep.count;
  assert.ok(headroom >= 30,
    `the ${SWEEP_BUDGET_MINUTES}-min budget fits ${capacity} mutants (${parallel} shards x ${waves} waves x ${sweep.chunk}), only ${headroom} above the current ${sweep.count}; need room for 30 more`);
});
