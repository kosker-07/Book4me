#!/usr/bin/env node
// CI-12 stale-run janitor: decide which workflow runs to cancel, then (optionally) cancel them.
// Pure decision function plus a thin REST driver, so the policy is testable without a network.
//
// Protected classes are never cancelled: runs on a base branch, schedule (nightly) runs and
// workflow_dispatch runs. Everything else may be cancelled for one of three reasons:
//   branch-deleted  the head branch no longer exists (merged/deleted branch)
//   superseded      a newer head sha exists for the same PR/branch
//   stale-queued    the run has sat in the queue longer than the budget
import { pathToFileURL } from "node:url";

export const DEFAULT_MAX_QUEUED_MS = 2 * 60 * 60 * 1000;
export const LIVE_STATUSES = new Set(["queued", "in_progress", "requested", "pending", "waiting"]);

export function isProtected(run, baseBranches) {
  if (run.event === "schedule" || run.event === "workflow_dispatch") return true;
  if (run.head_branch && baseBranches.includes(run.head_branch)) return true;
  return false;
}

// A run belongs to a PR when it carries a pull request; otherwise to its head branch.
export function runKey(run) {
  const pr = Array.isArray(run.pull_requests) && run.pull_requests.length ? run.pull_requests[0].number : null;
  return pr === null ? `branch:${run.head_branch}` : `pr:${pr}`;
}

function newestHeadByKey(runs) {
  const newest = new Map();
  for (const run of runs) {
    if (!run.head_sha) continue;
    const key = runKey(run);
    const seen = newest.get(key);
    const at = Date.parse(run.created_at ?? 0) || 0;
    if (!seen || at > seen.at) newest.set(key, { sha: run.head_sha, at });
  }
  return newest;
}

/**
 * Decide which runs to cancel.
 * @param {object} options
 * @param {object[]} options.runs        GitHub Actions runs (any status)
 * @param {string[]} options.baseBranches branches whose runs are never cancelled
 * @param {Set<string>|null} options.openBranches branches that still exist; null disables the check
 * @param {number} [options.now]         epoch ms used for the queue-age check
 * @param {number} [options.maxQueuedMs] queue age budget
 * @returns {{cancel: {id:number, run:object, reason:string}[], keep: object[]}}
 */
export function planCancellations({ runs, baseBranches = [], openBranches = null, now = Date.now(), maxQueuedMs = DEFAULT_MAX_QUEUED_MS }) {
  const newest = newestHeadByKey(runs);
  const cancel = [];
  const keep = [];

  for (const run of runs) {
    if (run.status === "completed") { keep.push(run); continue; }
    if (isProtected(run, baseBranches)) { keep.push(run); continue; }

    const branchGone = openBranches !== null && run.head_branch && !openBranches.has(run.head_branch);
    if (branchGone) { cancel.push({ id: run.id, run, reason: "branch-deleted" }); continue; }

    const head = newest.get(runKey(run));
    if (head && run.head_sha && run.head_sha !== head.sha) {
      cancel.push({ id: run.id, run, reason: "superseded" });
      continue;
    }

    const created = Date.parse(run.created_at ?? 0) || 0;
    if (run.status === "queued" && created > 0 && now - created > maxQueuedMs) {
      cancel.push({ id: run.id, run, reason: "stale-queued" });
      continue;
    }

    keep.push(run);
  }
  return { cancel, keep };
}

// ---------------------------------------------------------------------------
// REST driver
// ---------------------------------------------------------------------------

async function api(path, { token, base = "https://api.github.com", method = "GET", body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${method} ${path} -> ${res.status} ${res.statusText} ${text.slice(0, 200)}`);
  }
  return res.status === 204 ? null : res.json();
}

async function paginate(path, { token, base, maxPages }) {
  const items = [];
  for (let page = 1; page <= maxPages; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const data = await api(`${path}${sep}per_page=100&page=${page}`, { token, base });
    const chunk = Array.isArray(data) ? data : data.workflow_runs ?? [];
    items.push(...chunk);
    if (chunk.length < 100) break;
  }
  return items;
}

export async function runJanitor(env = process.env, log = console.log) {
  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  if (!token) throw new Error("GITHUB_TOKEN is required");
  if (!repo) throw new Error("GITHUB_REPOSITORY is required");
  const base = env.GITHUB_API_URL || "https://api.github.com";
  const dryRun = String(env.DRY_RUN ?? "true") !== "false";
  const maxQueuedMs = Number(env.MAX_QUEUED_HOURS ?? 2) * 60 * 60 * 1000;
  const baseBranches = (env.BASE_BRANCHES ?? "main,claude/clever-thompson-awnwcc").split(",").map(s => s.trim()).filter(Boolean);
  const maxPages = Number(env.MAX_PAGES ?? 10);

  // Only live runs can be cancelled, so query each live status instead of one unfiltered list.
  const runs = [];
  for (const status of LIVE_STATUSES) {
    runs.push(...await paginate(`/repos/${repo}/actions/runs?status=${status}`, { token, base, maxPages }));
  }
  // The superseded rule needs each key's newest head across history, not only the live page.
  const recent = await paginate(`/repos/${repo}/actions/runs`, { token, base, maxPages });
  const allForHeads = [...runs, ...recent];
  const branches = await paginate(`/repos/${repo}/branches`, { token, base, maxPages: 20 });
  const openBranches = new Set(branches.map(b => b.name));

  const { cancel, keep } = planCancellations({ runs: allForHeads, baseBranches, openBranches, maxQueuedMs });
  const liveIds = new Set(runs.map(r => r.id));
  const liveCancel = cancel.filter(item => liveIds.has(item.id));

  log(`CI-12 janitor: ${runs.length} live runs, ${allForHeads.length} scanned, ${openBranches.size} branches, dry_run=${dryRun}`);
  for (const item of liveCancel) {
    const run = item.run;
    log(`CANCEL ${item.reason}\t#${run.id}\t${run.event}\t${run.head_branch}#${String(run.head_sha).slice(0, 8)}\t${run.status}`);
  }
  log(`plan: ${liveCancel.length} live cancel, ${cancel.length} total cancel, ${keep.length} keep`);

  let cancelled = 0;
  for (const item of liveCancel) {
    if (dryRun) continue;
    try {
      await api(`/repos/${repo}/actions/runs/${item.id}/cancel`, { token, base, method: "POST" });
      cancelled++;
    } catch (err) {
      log(`FAILED ${item.id}: ${err.message}`);
    }
  }
  if (!dryRun) log(`cancelled ${cancelled}/${liveCancel.length}`);
  return { cancel: liveCancel, keep, cancelled, dryRun };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  runJanitor().catch(err => { console.error(err.message); process.exit(1); });
}
