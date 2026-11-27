// CI POLICY v2 — CI-6 nightly-only mutation (CI6-T1..T4). Pure Node, no database: `node --test tests/ci/`.
// Owner order v2 §6: PR CI = server + web fast checks; mutation runs nightly or on the `mutation` label.
import test from "node:test";
import assert from "node:assert/strict";
import { readWorkflow, evaluateIf, eventContext } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const workflow = () => readWorkflow(WORKFLOW);
const job = (name) => {
  const jobs = workflow().jobs;
  assert.ok(jobs[name], `job "${name}" is missing from ${WORKFLOW}`);
  return jobs[name];
};
const stepText = (name) => (job(name).steps ?? []).map(step => [step.name, step.run, step.with?.script].filter(Boolean).join("\n")).join("\n");
const runs = (name, context) => evaluateIf(job(name).if, context);

const PR = eventContext("pull_request");
const PR_LABELLED = eventContext("pull_request", { labels: ["mutation"] });
const PUSH = eventContext("push");
const NIGHTLY = eventContext("schedule");
const DISPATCH = eventContext("workflow_dispatch");
const NIGHTLY_EMPTY = eventContext("schedule", { count: "0" });

test("CI6-T1: a PR without the mutation label runs server only — mutation-plan, mutation, mutation-final and perf are gated off", () => {
  for (const [label, context] of [["pull_request", PR], ["push", PUSH]]) {
    assert.equal(runs("perf", context), false, `perf must not run on ${label}`);
    assert.equal(runs("mutation-plan", context), false, `mutation-plan must not run on ${label}`);
    assert.equal(runs("mutation", context), false, `mutation must not run on ${label}`);
    assert.equal(runs("mutation-final", context), false, `mutation-final must not run on ${label}`);
    assert.equal(job("server").if, undefined, `server must stay ungated on ${label}`);
  }
  assert.equal(runs("mutation-plan", PR_LABELLED), true, "the label must still open the PR mutation path");
  assert.equal(runs("mutation", PR_LABELLED), true, "the label must still open the PR mutation path");
  assert.equal(runs("mutation-final", PR_LABELLED), true, "the label must still open the PR mutation path");
});

test("CI6-T1b: the CI contracts run in the fast PR job, so gating mutation-plan does not lose them", () => {
  const server = stepText("server");
  assert.match(server, /node --test[^\n]*tests\/ci\/?/, "server must run the tests/ci contracts on PRs");
});

test("CI6-T2: nightly schedule and manual dispatch run the full sweep without --affected", () => {
  for (const [label, context] of [["schedule", NIGHTLY], ["workflow_dispatch", DISPATCH]]) {
    assert.equal(runs("mutation-plan", context), true, `mutation-plan must run on ${label}`);
    assert.equal(runs("mutation", context), true, `mutation must run on ${label}`);
    assert.equal(runs("mutation-final", context), true, `mutation-final must run on ${label}`);
  }
  assert.equal(runs("mutation", NIGHTLY_EMPTY), false, "0 selected IDs must still skip the shards");

  const plan = stepText("mutation-plan");
  assert.match(plan, /ARGS=\(\)/, "the plan must start with an empty argument list (full sweep)");
  const affected = plan.split("\n").filter(line => line.includes("--affected") && !line.trim().startsWith("#"));
  assert.equal(affected.length, 1, "the plan must have exactly one --affected site");
  assert.match(affected[0], /if \[ "\$EVENT" = "pull_request" \]/, "--affected must sit behind the pull_request guard");
  assert.match(affected[0], /ARGS\+=\(--affected "\$PR_BASE_SHA"\)/, "the PR branch must pass the PR base sha");

  const shard = stepText("mutation");
  assert.match(shard, /else\s*\n\s*node infra\/scripts\/mutation-check\.mjs --only "\$MUTATION_ONLY" --skip-final/,
    "non-PR runs must invoke mutation-check without --affected");
});

test("CI6-T3: a PR labelled mutation keeps the affected-only path", () => {
  assert.equal(runs("mutation-plan", PR_LABELLED), true);
  const plan = stepText("mutation-plan");
  assert.match(plan, /--affected "\$PR_BASE_SHA"/, "the plan must pass the PR base sha on the labelled PR path");
  const shard = stepText("mutation");
  assert.match(shard, /if \[ "\$\{\{ github\.event_name \}\}" = "pull_request" \][\s\S]*--affected "\$PR_BASE_SHA"[\s\S]*else/,
    "the shard must use --affected only on pull_request");
});

test("CI6-T4: a red nightly opens or updates ONE NIGHTLY RED issue and comments on #753; green closes it; never on PRs", () => {
  const alert = job("nightly-alert");
  assert.equal(runs("nightly-alert", PR), false, "the alert must never run on an unlabelled PR");
  assert.equal(runs("nightly-alert", PR_LABELLED), false, "the alert must never run on a labelled PR");
  assert.equal(runs("nightly-alert", NIGHTLY), true, "the alert must run after the nightly sweep");
  assert.equal(runs("nightly-alert", DISPATCH), true, "the alert must run after a manual sweep");
  for (const need of ["server", "mutation-plan", "mutation", "mutation-final"]) {
    assert.ok((alert.needs ?? []).includes(need), `nightly-alert must need ${need}`);
  }

  assert.deepEqual(alert.permissions, { contents: "read", issues: "write", actions: "read" },
    "nightly-alert needs issues: write only on itself");
  for (const [name, other] of Object.entries(workflow().jobs)) {
    if (name === "nightly-alert") continue;
    assert.notEqual(other.permissions?.issues, "write", `${name} must not hold issues: write`);
  }

  assert.equal((alert.steps ?? []).length, 1, "nightly-alert is one github-script step");
  assert.match(alert.steps[0].uses ?? "", /actions\/github-script@v\d+/, "the alert uses actions/github-script");
  const script = alert.steps[0].with?.script ?? "";

  assert.match(script, /NIGHTLY RED — mutation/, "the issue title is exact");
  assert.match(script, /state: "open"/, "the alert looks up the open NIGHTLY RED issue");
  assert.match(script, /issues\.createComment\(\{[^}]*issue_number: existing\.number/, "a red run must update the existing issue");
  assert.match(script, /issues\.create\(\{[^}]*title/, "a red run must open the issue when it is missing");
  assert.match(script, /TRACKING_ISSUE/, "#753 is addressed through one constant");
  assert.match(alert.steps[0].env?.TRACKING_ISSUE ?? "", /^753$/, "the tracking issue is #753");
  assert.match(script, /issues\.update\(\{[^}]*state: "closed"/, "a green nightly must close the issue");
  assert.match(script, /KAÇTI/, "escaped mutations must be named from the shard logs");
  assert.ok(script.includes("(M\\d+)"), "the log scan must extract mutation IDs");
  assert.match(script, /actions\/runs\/\$\{context\.runId\}|context\.serverUrl[^\n]*runId/, "the body must link the run");
  assert.match(script, /context\.sha/, "the body must carry the base sha");
  assert.doesNotMatch(script, /pull_request/, "the alert must not branch on pull_request");
});

test("CI6-T5: every mutation patch still applies exactly once to the current tree", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const dir = new URL("../../infra/mutations/", import.meta.url);
  const bad = [];
  for (const f of readdirSync(dir).filter(name => name.endsWith(".mjs")).sort()) {
    const { default: m } = await import(new URL(f, dir).href);
    for (const [file, find] of m.edits ?? []) {
      const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
      const hits = src.split(find).length - 1;
      if (hits !== 1) bad.push(`${m.id} ${file}: ${hits} matches`);
    }
  }
  assert.deepEqual(bad, [], "stale mutation patches would fail the sweep with 'matches 0 times'");
});
