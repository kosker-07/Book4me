#!/usr/bin/env node
// CI-3 baseline merge resolver.
//
// A merge or rebase conflict on tests/ci/ci3-baseline.json is normal: both sides
// append new mutation entries at the tail. This reads the two sides, unions the
// entries by `id` and writes the file in the baseline's append order (the first
// side's order, then ids that only exist on the second side). The same id with
// different content is a hard error: it never picks a side.
//
// It deliberately never reads infra/mutations/. The baseline is a frozen list;
// CI3-T6 (tests/ci/ci3-loader.test.mjs) still proves it matches the mutation files.
//
// Usage:
//   node infra/scripts/ci3-baseline-merge.mjs                     # git stages :2:/:3:
//   node infra/scripts/ci3-baseline-merge.mjs --path tests/ci/ci3-baseline.json
//   node infra/scripts/ci3-baseline-merge.mjs --ours A.json --theirs B.json --out F.json
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const DEFAULT_PATH = "tests/ci/ci3-baseline.json";

// Stable deep compare: key order must not turn identical entries into a conflict.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = canonical(value[k]);
    return out;
  }
  return value;
}
const fingerprint = (entry) => JSON.stringify(canonical(entry));

export function parseBaseline(text, label) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`${label}: invalid JSON (${e.message})`);
  }
  if (!Array.isArray(data)) throw new Error(`${label}: baseline must be a JSON array`);
  const seen = new Set();
  for (const entry of data) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || entry.id === "") {
      throw new Error(`${label}: entry without a string id`);
    }
    if (seen.has(entry.id)) throw new Error(`${label}: duplicate mutation id ${entry.id}`);
    seen.add(entry.id);
  }
  return data;
}

// Union both sides, keeping the first side's order and appending ids that only
// the second side has. A shared id must be identical on both sides.
export function mergeBaselines(ours, theirs) {
  const merged = [];
  const index = new Map();
  for (const entry of ours) {
    merged.push(entry);
    index.set(entry.id, entry);
  }
  for (const entry of theirs) {
    const existing = index.get(entry.id);
    if (existing) {
      if (fingerprint(existing) !== fingerprint(entry)) throw new Error(`conflicting mutation id ${entry.id}`);
      continue;
    }
    index.set(entry.id, entry);
    merged.push(entry);
  }
  return merged;
}

function readFileOrThrow(path, label) {
  try {
    return readFileSync(path, "utf8");
  } catch (e) {
    throw new Error(`${label}: cannot read ${path} (${e.message})`);
  }
}

// Unmerged index stages: :2: is ours (current branch), :3: is theirs (the side
// being merged in). Outside a conflict those stages do not exist, so fall back
// to the index copy (:0:) — a clean run then merges the file with itself.
function gitShow(stage, path) {
  const show = (spec) => spawnSync("git", ["show", spec], { encoding: "utf8" });
  const staged = show(`:${stage}:${path}`);
  if (staged.status === 0) return staged.stdout;
  const indexed = show(`:0:${path}`);
  if (indexed.status === 0) return indexed.stdout;
  throw new Error(`cannot read :${stage}:${path} or :0:${path} (${(staged.stderr || staged.stdout || "").trim()})`);
}

function parseArgs(argv) {
  const opts = { ours: null, theirs: null, out: null, path: DEFAULT_PATH, stdout: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--ours") opts.ours = argv[++i];
    else if (arg === "--theirs") opts.theirs = argv[++i];
    else if (arg === "--out") opts.out = argv[++i];
    else if (arg === "--path") opts.path = argv[++i];
    else if (arg === "--stdout") opts.stdout = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv);
  if ((opts.ours && !opts.theirs) || (!opts.ours && opts.theirs)) {
    throw new Error("pass both --ours and --theirs (or neither to read git stages :2:/:3:)");
  }
  let oursText;
  let theirsText;
  if (opts.ours) {
    oursText = readFileOrThrow(opts.ours, "ours");
    theirsText = readFileOrThrow(opts.theirs, "theirs");
  } else {
    oursText = gitShow(2, opts.path);
    theirsText = gitShow(3, opts.path);
  }
  const merged = mergeBaselines(parseBaseline(oursText, "ours"), parseBaseline(theirsText, "theirs"));
  const text = `${JSON.stringify(merged, null, 1)}\n`;
  if (opts.stdout) {
    process.stdout.write(text);
    return;
  }
  const outPath = opts.out || opts.path;
  writeFileSync(outPath, text);
  process.stderr.write(`ci3-baseline-merge: ${merged.length} entries written to ${outPath}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  }
}
