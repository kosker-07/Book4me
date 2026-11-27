// CI POLICY v1 — CI-13 mutation sweep in runner-sized waves (CI13-T1..T2). Pure Node, no database.
// Base run 45186726981 (@f98682be): 20 of 29 shards were cancelled at the 75-min cap while
// max-parallel was 10 and the pool is shared laptops. Nothing is relaxed here: every mutant still runs.
// One controlled wave at a small max-parallel must stay well under the cap, and every shard must
// write its own duration to the job summary so the next wave size is picked from data, not a guess.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readWorkflow, evaluateIf, eventContext } from "./workflow-model.mjs";
import { childTail, runnerErrorDetail } from "../../infra/scripts/mutation-diagnostics.mjs";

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
  // Run 45186726981 cancelled shards 1-20 (grouped 10 at a time) at the 75-min cap, so 10 shards of 3 is above
  // the measured capacity. CI-16 sizes the wave from the 2-ID shard cost (9 shards x 2 = 18 concurrent suites,
  // well under the 30 that failed). Raised from 8 to 9 on 26 Nov: nightly 45756750260 ran every 2-ID shard in
  // 16-19 min, well under the 120-min cap. Raised to 10 on 27 Nov: 55 shards at wave 9 need 7 waves
  // (364 min) over the 6-h budget, 10 x 2 = 20 concurrent suites stays under the 30 that failed.
  assert.ok(parallel <= 10, `max-parallel ${parallel} is above the CI-16 wave of 10`);
});

test("CI13-T2: each shard records its own duration in the job summary and keeps its exit status", () => {
  const shard = stepText("mutation");
  assert.match(shard, /GITHUB_STEP_SUMMARY/, "the shard step must write to the job summary");
  assert.match(shard, /duration:/, "the summary must record a duration for the shard");
  assert.match(shard, /SHARD_INDEX/, "the summary must name the shard index");
  // The wrapper must not swallow a red shard: mutation-check's exit status becomes the step status.
  assert.match(shard, /status=\$\?[\s\S]*exit "\$status"/, "the step must exit with mutation-check's own status");
});

test("CI13-T7: no shard starts unless the server job is green", () => {
  const condition = job().if;
  assert.ok(condition, "the mutation job must keep an explicit if");
  const runs = (name, results, count) => evaluateIf(condition, eventContext(name, { results, count }));
  // Run 45106266596 spent ~3.5 h of shards behind a cancelled baseline: a red, cancelled or
  // skipped server job must start no shard at all, on every event that can trigger the sweep.
  for (const event of ["schedule", "workflow_dispatch", "pull_request"]) {
    const labels = event === "pull_request" ? ["mutation"] : [];
    const at = (results, count) => evaluateIf(condition, eventContext(event, { labels, results, count }));
    assert.equal(at({ server: { result: "failure" } }), false, `${event}: a failed server job must run no shard`);
    assert.equal(at({ server: { result: "cancelled" } }), false, `${event}: a cancelled server job must run no shard`);
    assert.equal(at({ server: { result: "skipped" } }), false, `${event}: a skipped server job must run no shard`);
  }
  assert.equal(runs("schedule", { server: { result: "success" } }), true, "a green server job runs the sweep");
  assert.equal(runs("workflow_dispatch", { server: { result: "success" } }), true, "a green server job runs the sweep");
  assert.equal(runs("schedule", { server: { result: "success" } }, "0"), false, "0 selected mutations runs no shard");

  // The gate must not weaken T1: mutation-final still refuses a red server job, so a skipped
  // sweep behind a red baseline fails the run instead of passing by omission.
  const finalCondition = readWorkflow(WORKFLOW).jobs["mutation-final"].if;
  assert.equal(evaluateIf(finalCondition, eventContext("schedule")), true,
    "mutation-final must still run when the sweep is skipped so the gate reports red");
  const finalRun = (readWorkflow(WORKFLOW).jobs["mutation-final"].steps ?? []).map(step => step.run ?? "").join("\n");
  assert.match(finalRun, /test "\$\{\{ needs\.server\.result \}\}" = "success"/,
    "mutation-final must fail when the server job did not succeed");
});

test("CI13-T8: the mutation comments state the real cap and cause, not a stale 45-min cap", () => {
  const source = readFileSync(WORKFLOW, "utf8");
  const start = source.indexOf("\n  mutation:\n");
  const end = source.indexOf("\n  mutation-final:\n");
  assert.ok(start > 0 && end > start, "the mutation job block must be locatable");
  const block = source.slice(start, end);
  assert.equal((block.match(/timeout-minutes:\s*(\d+)/) ?? [])[1], "120", "the shard cap is 120 minutes");
  assert.doesNotMatch(block, /45-min|45 min/, "the stale 45-min cap claim must go: the cap is 120 minutes");
  assert.match(block, /120\s*min/, "the comment must name the 120-min cap");
  // The real cause, not "shards were cancelled": 3 mutants x one full suite each must fit the cap,
  // and host speed decides how long one suite takes.
  assert.match(block, /full (\w+ )?suite/i, "the comment must name the full suite per mutant");
  assert.match(block, /host/i, "the comment must name host speed as the other limit");
  // CI-13: the wave size was once justified from a fixed runner count ("3 laptops"). The pool is shared with
  // every other worker lane, so the comment must say that and must not justify the wave from a laptop count.
  assert.match(block, /shared/i, "the comment must say the self-hosted pool is shared with other lanes");
  assert.doesNotMatch(block, /shared laptops|3 laptops/, "the wave must not be justified from a stale runner count");
});

test("CI13-T9: a RUNNER_ERROR prints the child tail (40 lines) plus its exit code or signal", () => {
  const lines = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`);
  const detail = runnerErrorDetail({ code: 137, signal: null, total: 0, elapsedMs: 12, out: `${lines.join("\n")}\n` });
  assert.match(detail, /child exit 137/, "the exit code must be printed");
  assert.match(detail, /last 40 lines/, "the bounded tail size must be stated");
  const tail = detail.split("\n").slice(1);
  assert.equal(tail.length, 40, "exactly the last 40 lines must be printed");
  assert.equal(tail[0], "line 61");
  assert.equal(tail[39], "line 100");

  const killed = runnerErrorDetail({ code: null, signal: "SIGKILL", total: 0, elapsedMs: 3, out: "" });
  assert.match(killed, /child signal SIGKILL/, "a killed child has no exit code, so the signal must be printed");
  assert.match(killed, /\(no output\)/, "empty output must be visible, not a blank block");

  assert.match(childTail("a\r\nb\r\n\r\n"), /^a\nb$/, "CRLF is normalised and trailing blank lines dropped");

  const script = readFileSync("infra/scripts/mutation-check.mjs", "utf8");
  assert.match(script, /RUNNER_ERROR[\s\S]{0,200}runnerErrorDetail\(r\)/, "the RUNNER_ERROR throw must use the detail");
  assert.match(script, /baseline is not green[\s\S]{0,200}runnerErrorDetail\(base\)/, "a dead baseline must print the same detail");
});

test("CI13-T10: server, perf and each mutation shard snapshot the host at start and end (read-only)", () => {
  const wf = readWorkflow(WORKFLOW);
  for (const name of ["server", "perf", "mutation"]) {
    const steps = wf.jobs?.[name]?.steps ?? [];
    const snaps = steps.filter(s => s.uses === "./.github/actions/host-snapshot");
    assert.deepEqual(snaps.map(s => s.with?.phase), ["start", "end"], `${name} needs exactly one start and one end snapshot`);
    for (const s of snaps) {
      assert.equal(String(s["continue-on-error"]).trim(), "true", "a missing tool must never fail the job");
      assert.equal(String(s.if).trim(), "always()", "a failed step before it must not skip the snapshot");
    }
    const ci = steps.findIndex(s => /^actions\/checkout@/.test(s.uses ?? ""));
    assert.ok(ci >= 0, `${name} checks out`);
    assert.equal(steps[ci + 1].uses, "./.github/actions/host-snapshot", "the start snapshot goes before any install");
  }
  const shard = wf.jobs.mutation.steps.findIndex(s => /Mutation shard/.test(s.name ?? ""));
  assert.ok(shard >= 0, "the mutation shard step is found");
  assert.equal(wf.jobs.mutation.steps.at(-1).name, "Host snapshot (end)", "the end snapshot closes the shard");
  assert.ok(wf.jobs.mutation.steps.at(-1).uses && shard < wf.jobs.mutation.steps.length - 1);
  assert.equal(wf.jobs.server.steps.at(-1).name, "Host snapshot (end)", "the end snapshot closes the server job");

  const action = readFileSync(".github/actions/host-snapshot/action.yml", "utf8");
  for (const probe of ["uptime", "free -m", "df -h", "docker system df", "iostat -x"])
    assert.ok(action.includes(probe), `the snapshot must report ${probe}`);
  assert.match(action, /GITHUB_STEP_SUMMARY/, "the snapshot lands in the job summary next to the shard timing");
  assert.match(action, /hostname|date -u/, "the snapshot says which host and when");
  assert.doesNotMatch(action, /prune|rm -rf|docker restart|kill /, "the snapshot is read-only");
});

test("CI13-T11: the server job gets a 60-min cap while the shard cap stays 120", () => {
  // Runs 45326944152 and 45323500055: `test:server` was cancelled by the 35-min cap at 33.5 / 30 min,
  // while #608 run 45315445913 passed in 31.1 min. The slowness is pool load (#607 P-3), not the job.
  const wf = readWorkflow(WORKFLOW);
  const server = Number(wf.jobs.server?.["timeout-minutes"]);
  assert.ok(Number.isFinite(server) && server >= 60, `server timeout-minutes must be >= 60, got ${wf.jobs.server?.["timeout-minutes"]}`);
  const shard = Number(wf.jobs.mutation?.["timeout-minutes"]);
  assert.equal(shard, 120, `the mutation shard cap must stay 120, got ${wf.jobs.mutation?.["timeout-minutes"]}`);
});
