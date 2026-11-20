// CI POLICY — CI-8. Adding the label `mutation` to a pull request starts ONE exact-head run with the
// affected mutations only; any other label (`in-progress`, `blocked`, …) starts nothing. Pure Node, no
// database. Before CI-8 `pull_request.types` lacked `labeled`, so applying the label changed nothing until
// the next push. CI8-T1..T4 pin the trigger, the per-job gate, the affected-only selection and the
// untouched schedule/dispatch/push behaviour (CI-6).
import test from "node:test";
import assert from "node:assert/strict";
import { readWorkflow, evaluateIf, eventContext } from "./workflow-model.mjs";

const SERVER = ".github/workflows/bed4book-v1-server.yml";
const WEB = ".github/workflows/bed4book-web-ui.yml";
const MUTATION_JOBS = ["server", "mutation-plan", "mutation", "mutation-final"];

const pullRequest = (options = {}) => {
  const context = eventContext("pull_request", options);
  if (options.action) context.github.event.action = options.action;
  if (options.label) context.github.event.label = { name: options.label };
  return context;
};
const labeled = label => pullRequest({ labels: [label], action: "labeled", label });

test("CI8-T1: the server workflow subscribes to the `labeled` pull_request event", () => {
  const { on } = readWorkflow(SERVER);
  const types = on.pull_request.types;
  assert.ok(Array.isArray(types), `pull_request.types must be a list, got: ${JSON.stringify(types)}`);
  assert.ok(types.includes("labeled"), `pull_request.types must include labeled, got: ${types.join(", ")}`);
  for (const type of ["opened", "synchronize", "reopened", "ready_for_review"]) {
    assert.ok(types.includes(type), `CI-8 must not drop the ${type} trigger, got: ${types.join(", ")}`);
  }
});

test("CI8-T2: a labeled event starts a job only when the added label is `mutation`", () => {
  const { jobs } = readWorkflow(SERVER);
  for (const name of MUTATION_JOBS) {
    assert.ok(jobs[name], `missing job ${name}`);
    assert.equal(evaluateIf(jobs[name].if, labeled("in-progress")), false, `${name}: label "in-progress" must not start a run`);
    assert.equal(evaluateIf(jobs[name].if, labeled("blocked")), false, `${name}: label "blocked" must not start a run`);
    assert.equal(evaluateIf(jobs[name].if, labeled("review-this")), false, `${name}: an unrelated label must not start a run`);
  }
  for (const name of MUTATION_JOBS) {
    assert.equal(evaluateIf(jobs[name].if, labeled("mutation")), true, `${name}: the "mutation" label must start the run`);
  }
  // A label-free push to the PR must behave as before: the server job runs, mutations stay off (CI-6).
  const pushed = pullRequest({ action: "synchronize" });
  assert.equal(evaluateIf(jobs.server.if, pushed), true, "server: synchronize must still run");
  assert.equal(evaluateIf(jobs["mutation-plan"].if, pushed), false, "mutation-plan: unlabelled PR must not run mutations");
  assert.equal(evaluateIf(jobs["mutation-plan"].if, pullRequest({ labels: ["mutation"], action: "synchronize" })), true, "mutation-plan: a labelled PR must run on push");
});

test("CI8-T2b: the web workflow never reruns on a label event", () => {
  const { jobs } = readWorkflow(WEB);
  for (const [name, job] of Object.entries(jobs)) {
    for (const label of ["mutation", "in-progress", "blocked"]) {
      assert.equal(evaluateIf(job.if, labeled(label)), false, `${name}: label "${label}" must not start the web checks`);
    }
    assert.equal(evaluateIf(job.if, pullRequest({ action: "synchronize" })), true, `${name}: a normal PR push must still run the web checks`);
  }
});

test("CI8-T3: the mutation plan keeps selecting only affected IDs from the PR base sha", () => {
  const { jobs } = readWorkflow(SERVER);
  const plan = (jobs["mutation-plan"].steps ?? []).find(step => step.id === "plan");
  assert.ok(plan, "mutation-plan must keep its `plan` step");
  assert.equal(plan.env?.PR_BASE_SHA, "${{ github.event.pull_request.base.sha }}", "the planner needs the PR base sha");
  assert.match(plan.run, /--affected "\$PR_BASE_SHA"/, "the planner must pass --affected on PR events");
  assert.match(plan.run, /"\$EVENT" = "pull_request"/, "--affected is a PR-only argument");
});

test("CI8-T4: nightly schedule, manual dispatch and push keep their current behaviour", () => {
  const { jobs } = readWorkflow(SERVER);
  for (const name of MUTATION_JOBS) {
    assert.equal(evaluateIf(jobs[name].if, eventContext("schedule")), true, `${name}: the nightly sweep must still run`);
    assert.equal(evaluateIf(jobs[name].if, eventContext("workflow_dispatch")), true, `${name}: a manual dispatch must still run`);
    assert.equal(evaluateIf(jobs[name].if, eventContext("push")), name === "server", `${name}: push behaviour must stay unchanged (server only)`);
  }
  assert.equal(evaluateIf(jobs.perf.if, eventContext("schedule")), true, "perf: the nightly must still run");
  assert.equal(evaluateIf(jobs.perf.if, eventContext("workflow_dispatch")), true, "perf: a manual dispatch must still run");
  assert.equal(evaluateIf(jobs.perf.if, eventContext("push")), false, "perf: must not run on push");
  assert.equal(evaluateIf(jobs["nightly-alert"].if, eventContext("schedule")), true, "nightly-alert: must report the nightly");
  assert.equal(evaluateIf(jobs["nightly-alert"].if, labeled("mutation")), false, "nightly-alert: must never run on a label event");
});
