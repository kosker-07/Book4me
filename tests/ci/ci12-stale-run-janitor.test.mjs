// CI POLICY — CI-12 stale-run janitor: auto-cancel superseded and stuck-queued runs.
// Pure Node, no database, no network. Exercises the decision function and the workflow contract.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planCancellations, isProtected, runKey, DEFAULT_MAX_QUEUED_MS } from "../../scripts/ci-stale-run-janitor.mjs";
import { readWorkflow } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-ci-janitor.yml";
const BASE = "claude/clever-thompson-awnwcc";
const BRANCHES = ["main", BASE];
const NOW = Date.parse("2026-11-25T00:00:00Z");
const H = 60 * 60 * 1000;

const run = (over = {}) => ({
  id: over.id ?? 1,
  status: "completed",
  event: "pull_request",
  head_branch: "feature/x",
  head_sha: "sha-a",
  created_at: "2026-11-24T20:00:00Z",
  pull_requests: [{ number: 42 }],
  ...over,
});

test("CI12-T1: base-branch, nightly and manual runs are never cancelled", () => {
  const runs = [
    run({ id: 1, event: "push", head_branch: BASE, head_sha: "sha-old", status: "queued", created_at: "2026-11-23T00:00:00Z" }),
    run({ id: 2, event: "schedule", head_branch: "main", head_sha: "sha-old", status: "queued", created_at: "2026-11-23T00:00:00Z" }),
    run({ id: 3, event: "workflow_dispatch", head_branch: "feature/y", head_sha: "sha-old", status: "queued", created_at: "2026-11-23T00:00:00Z" }),
  ];
  for (const r of runs) assert.equal(isProtected(r, BRANCHES), true, `run #${r.id} (${r.event}) must be protected`);

  const { cancel } = planCancellations({ runs, baseBranches: BRANCHES, openBranches: new Set(), now: NOW });
  assert.equal(cancel.length, 0, "no protected run may be cancelled");
});

test("CI12-T2: a live run is cancelled only when a newer head exists for the same PR", () => {
  const runs = [
    run({ id: 10, head_sha: "sha-new", status: "in_progress", created_at: "2026-11-24T23:59:00Z" }),
    run({ id: 11, head_sha: "sha-old", status: "queued", created_at: "2026-11-24T23:00:00Z" }),
  ];
  const { cancel, keep } = planCancellations({ runs, baseBranches: BRANCHES, openBranches: new Set(["feature/x"]), now: NOW });
  assert.deepEqual(cancel.map(c => [c.id, c.reason]), [[11, "superseded"]]);
  assert.deepEqual(keep.map(r => r.id), [10], "the newest head must be kept");
});

test("CI12-T2b: PR key and branch key are separate, so one PR's new head does not cancel another branch", () => {
  assert.equal(runKey(run({ pull_requests: [{ number: 7 }] })), "pr:7");
  assert.equal(runKey(run({ pull_requests: [] , head_branch: "feature/z" })), "branch:feature/z");
  const runs = [
    run({ id: 20, head_sha: "sha-a", pull_requests: [{ number: 7 }], status: "in_progress" }),
    run({ id: 21, head_sha: "sha-b", pull_requests: [], head_branch: "feature/other", status: "in_progress" }),
  ];
  const { cancel } = planCancellations({ runs, baseBranches: BRANCHES, openBranches: new Set(["feature/other", "feature/x"]), now: NOW });
  assert.equal(cancel.length, 0, "different keys must not supersede each other");
});

test("CI12-T3: a run queued past the budget is cancelled, a fresh queued run is kept", () => {
  const runs = [
    run({ id: 30, head_sha: "sha-a", status: "queued", created_at: new Date(NOW - 3 * H).toISOString() }),
    run({ id: 31, head_sha: "sha-b", status: "queued", created_at: new Date(NOW - H).toISOString(), pull_requests: [{ number: 99 }] }),
  ];
  const { cancel } = planCancellations({ runs, baseBranches: BRANCHES, openBranches: new Set(["feature/x"]), now: NOW, maxQueuedMs: DEFAULT_MAX_QUEUED_MS });
  assert.deepEqual(cancel.map(c => [c.id, c.reason]), [[30, "stale-queued"]]);
});

test("CI12-T4: a run on a deleted branch is cancelled; the branch check is disabled when openBranches is null", () => {
  const runs = [run({ id: 40, head_branch: "feature/gone", head_sha: "sha-a", status: "queued", created_at: "2026-11-24T23:59:00Z" })];
  const deleted = planCancellations({ runs, baseBranches: BRANCHES, openBranches: new Set(["feature/live"]), now: NOW });
  assert.deepEqual(deleted.cancel.map(c => [c.id, c.reason]), [[40, "branch-deleted"]]);

  const disabled = planCancellations({ runs, baseBranches: BRANCHES, openBranches: null, now: NOW });
  assert.equal(disabled.cancel.length, 0, "null openBranches must disable the deleted-branch rule");
});

test("CI12-T5: completed runs are always left alone", () => {
  const runs = [run({ id: 50, status: "completed", head_sha: "sha-old", created_at: "2026-11-20T00:00:00Z", head_branch: "feature/gone" })];
  const { cancel, keep } = planCancellations({ runs, baseBranches: BRANCHES, openBranches: new Set(), now: NOW });
  assert.equal(cancel.length, 0);
  assert.deepEqual(keep.map(r => r.id), [50]);
});

test("CI12-T6: the workflow is scheduled every 30 min, is manually dispatchable, and holds actions: write", () => {
  const raw = readFileSync(WORKFLOW, "utf8");
  const wf = readWorkflow(WORKFLOW);
  const on = typeof wf.on === "object" ? wf.on : {};
  const crons = (on.schedule ?? []).map(s => s.cron);
  assert.ok(crons.length >= 1, "the janitor must run on a schedule");
  for (const cron of crons) assert.match(String(cron), /^\*\/30 \* \* \* \*$/, `cron "${cron}" must fire every 30 minutes`);
  assert.ok(on.workflow_dispatch, "the janitor must be manually dispatchable");
  assert.equal(wf.permissions?.actions, "write", "the janitor needs actions: write to cancel runs");
  assert.match(raw, /ci-stale-run-janitor\.mjs/, "the workflow must run the janitor script");
});

test("CI12-T7: the workflow defaults to dry-run and needs no secrets beyond the built-in token", () => {
  const raw = readFileSync(WORKFLOW, "utf8");
  assert.match(raw, /DRY_RUN/, "the workflow must expose DRY_RUN");
  assert.match(raw, /default:\s*["']?true/i, "DRY_RUN must default to true so a dispatch is safe");
  assert.match(raw, /secrets\./, "GITHUB_TOKEN is passed through the secrets context");
  assert.doesNotMatch(raw, /secrets\.[A-Z_]*KEY|secrets\.[A-Z_]*SECRET/, "the janitor must not use product secrets");
});
