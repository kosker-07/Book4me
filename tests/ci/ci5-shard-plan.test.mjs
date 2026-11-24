// CI POLICY v1 — CI-5 mutation shard packing (CI5-T1..T4). Pure Node, no database: `node --test tests/ci/`.
// Every shard must fit the mutation job cap: at most 2 mutation IDs per shard, on PRs and on the nightly sweep.
// Measured 24 Nov 2026 (CI-16, run 45343283773): one mutation is one full server suite, ~23 min while the pool
// is shared, so 3 IDs + install needed exactly the old 75-min cap and every shard was cancelled. 2 IDs stay
// under it. The workflow job timeout must leave room for the install step on top of the packed mutations (CI5-T5).
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const SCRIPT = "infra/scripts/mutation-shard-plan.mjs";
const ids = count => Array.from({ length: count }, (_, i) => `M${i + 1}`);
const plan = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const list = idList => `--ids=${idList.join(",")}`;
const assigned = shards => shards.flatMap(shard => shard.only.split(","));
const assertPacked = (result, idList) => {
  assert.equal(result.count, idList.length);
  assert.equal(result.shards.length, Math.ceil(idList.length / 2));
  assert.equal(result.chunk, 2);
  for (const shard of result.shards) {
    const members = shard.only.split(",");
    assert.ok(members.length <= 2, `shard ${shard.index} carries ${members.length} IDs`);
    assert.ok(members.every(id => /^M\d+$/.test(id)), `bad ID in shard ${shard.index}`);
  }
  assert.deepEqual([...assigned(result.shards)].sort(), [...idList].sort());
  assert.equal(new Set(assigned(result.shards)).size, idList.length, "an ID is assigned twice");
};

test("CI5-T1: 34 affected IDs pack into 17 shards, none above 2 IDs, union intact", () => {
  const all = ids(34);
  assertPacked(plan(list(all)), all);
});

test("CI5-T2: 70 nightly IDs pack into 35 shards of at most 2 IDs", () => {
  const all = ids(70);
  assertPacked(plan(list(all)), all);
});

test("CI5-T3: 2 IDs make one shard; 0 IDs make no shard at all", () => {
  const three = ids(2);
  const one = plan(list(three));
  assert.equal(one.shards.length, 1);
  assert.deepEqual(one.shards[0].only.split(","), three);
  const none = plan("--ids=");
  assert.equal(none.count, 0);
  assert.deepEqual(none.shards, []);
});

test("CI5-T4: packing is deterministic (same input, same shards)", () => {
  const all = ids(34);
  assert.deepEqual(plan(list(all)), plan(list(all)));
});

test("CI5-T5: the mutation job timeout leaves room for a full shard", async () => {
  const { readFileSync } = await import("node:fs");
  const wf = readFileSync(new URL("../../.github/workflows/bed4book-v1-server.yml", import.meta.url), "utf8");
  const block = wf.split(/\n  mutation:\n/)[1]?.split(/\n  [a-z-]+:\n/)[0] ?? "";
  const timeout = Number((block.match(/timeout-minutes:\s*(\d+)/) ?? [])[1]);
  // Shared laptop: several workers' runs land on the same runners, so budget the measured contended rate
  // (34.5 min, run 45441342777 on cf04845), not the quiet rate.
  const MINUTES_PER_MUTATION = 34.5;
  const INSTALL_MINUTES = 6;
  assert.ok(timeout >= 2 * MINUTES_PER_MUTATION + INSTALL_MINUTES,
    `mutation job timeout ${timeout} min cannot fit 2 mutations + install`);
});
