#!/usr/bin/env node
// CI-5/CI-16: pack mutation IDs into shards of at most 2. One mutation is one full server suite; measured
// 24 Nov 2026 (run 45343283773) a suite costs ~23 min at the contended rate, and every 3-ID shard was
// cancelled exactly at its 75-min cap (3 x 23 + 6 min install). 2 IDs need ~52 min, so one shard fits the
// 120-min cap with >20% headroom. Shard count = ceil(ids / 2).
// Selection itself is unchanged: --affected <base> and the default full sweep still come from mutation-check.mjs.
// Usage:
//   node infra/scripts/mutation-shard-plan.mjs                      # full sweep (all IDs)
//   node infra/scripts/mutation-shard-plan.mjs --affected <sha>     # PR: affected IDs only
//   node infra/scripts/mutation-shard-plan.mjs --ids=M1,M2,M3       # explicit list (tests, replays)
// Prints one JSON object on stdout: {count, chunk, reason, shards:[{index, only}]}.
// With GITHUB_OUTPUT set it also appends the shards/count/reason step outputs.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const MAX_PER_SHARD = 2;
const args = process.argv.slice(2);

function argValue(flag) {
  const hit = args.find(a => a === flag || a.startsWith(flag + "="));
  if (hit === undefined) return undefined;
  return hit.includes("=") ? hit.slice(flag.length + 1) : args[args.indexOf(hit) + 1];
}

function selectedIds() {
  const explicit = argValue("--ids");
  if (explicit !== undefined) return { ids: explicit.split(",").filter(Boolean), reason: "ids" };
  const affected = argValue("--affected");
  const isPR = process.env.EVENT === "pull_request" && !!process.env.PR_BASE_SHA;
  const base = affected ?? (isPR ? process.env.PR_BASE_SHA : undefined);
  const listJson = (...extra) => JSON.parse(execFileSync(process.execPath,
    ["infra/scripts/mutation-check.mjs", ...extra, "--list-json"], { encoding: "utf8" }));
  const all = listJson();
  if (!all.length || new Set(all).size !== all.length || all.some(id => !/^M\d+$/.test(id)))
    throw new Error("Invalid or duplicate mutation IDs");
  if (base === undefined) return { ids: all, reason: "full-sweep:push" };
  const ids = listJson("--affected", base);
  const reason = ids.length === all.length ? "full-sweep:harness" : "affected";
  return { ids, reason };
}

const { ids, reason } = selectedIds();
if (ids.some(id => !/^M\d+$/.test(id))) throw new Error("Invalid mutation ID");
if (new Set(ids).size !== ids.length) throw new Error("Duplicate mutation IDs");

const shards = [];
for (let i = 0; i < ids.length; i += MAX_PER_SHARD)
  shards.push({ index: shards.length + 1, only: ids.slice(i, i + MAX_PER_SHARD).join(",") });

const assigned = shards.flatMap(shard => shard.only.split(","));
if (assigned.length !== ids.length || new Set(assigned).size !== ids.length)
  throw new Error("Mutation coverage mismatch");

const result = { count: ids.length, chunk: MAX_PER_SHARD, reason, shards };
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `shards=${JSON.stringify(shards)}\n`);
  appendFileSync(process.env.GITHUB_OUTPUT, `count=${ids.length}\n`);
  appendFileSync(process.env.GITHUB_OUTPUT, `reason=${reason}\n`);
}
console.log(JSON.stringify(result));
