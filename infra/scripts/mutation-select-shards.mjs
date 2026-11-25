#!/usr/bin/env node
// CI-13: select a subset of the planned mutation shards for a workflow_dispatch re-run.
// The input is a comma list of planned shard indexes (empty = every shard). An index outside the plan,
// a duplicate or a non-integer is an error: a typo must never silently drop a mutant, because that
// would let a shard "pass" by never running. mutation-final still requires every selected shard green.
// Usage: node infra/scripts/mutation-select-shards.mjs --plan /tmp/shard-plan.json --shards 3,7
// With GITHUB_OUTPUT set it appends the shards/count/reason step outputs.
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function parseShardIndexes(text, plannedCount) {
  const trimmed = String(text ?? "").trim();
  if (trimmed === "") return Array.from({ length: plannedCount }, (_, i) => i + 1);
  const parts = trimmed.split(",").map(part => part.trim()).filter(Boolean);
  if (!parts.length) return Array.from({ length: plannedCount }, (_, i) => i + 1);
  const indexes = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) throw new Error(`Invalid shard index "${part}" (expected a positive integer)`);
    const index = Number(part);
    if (index < 1 || index > plannedCount) throw new Error(`Shard ${index} is outside the planned range 1..${plannedCount}`);
    if (indexes.includes(index)) throw new Error(`Shard ${index} is listed twice`);
    indexes.push(index);
  }
  return indexes;
}

export function selectShards(plan, selection) {
  const planned = plan?.shards ?? [];
  const indexes = parseShardIndexes(selection, planned.length);
  const shards = planned.filter(shard => indexes.includes(shard.index));
  const count = shards.reduce((n, shard) => n + shard.only.split(",").filter(Boolean).length, 0);
  return { count, chunk: plan?.chunk, reason: plan?.reason, shards };
}

function argValue(args, flag) {
  const hit = args.find(a => a === flag || a.startsWith(flag + "="));
  if (hit === undefined) return undefined;
  return hit.includes("=") ? hit.slice(flag.length + 1) : args[args.indexOf(hit) + 1];
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = process.argv.slice(2);
  const planPath = argValue(args, "--plan");
  if (!planPath) throw new Error("--plan <path> is required");
  const selection = argValue(args, "--shards") ?? process.env.SHARDS_INPUT ?? "";
  const result = selectShards(JSON.parse(readFileSync(planPath, "utf8")), selection);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `shards=${JSON.stringify(result.shards)}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, `count=${result.count}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, `reason=${result.reason}\n`);
  }
  console.log(JSON.stringify(result));
}
