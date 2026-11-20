// CI POLICY v1 — CI-5 mutation shard packing (CI5-T1..T4). Pure Node, no database: `node --test tests/ci/`.
// Every shard must fit the 45-min job cap: at most 6 mutation IDs per shard, on PRs and on the nightly sweep.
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
  assert.equal(result.shards.length, Math.ceil(idList.length / 6));
  for (const shard of result.shards) {
    const members = shard.only.split(",");
    assert.ok(members.length <= 6, `shard ${shard.index} carries ${members.length} IDs`);
    assert.ok(members.every(id => /^M\d+$/.test(id)), `bad ID in shard ${shard.index}`);
  }
  assert.deepEqual([...assigned(result.shards)].sort(), [...idList].sort());
  assert.equal(new Set(assigned(result.shards)).size, idList.length, "an ID is assigned twice");
};

test("CI5-T1: 34 affected IDs pack into 6 shards, none above 6 IDs, union intact", () => {
  const all = ids(34);
  assertPacked(plan(list(all)), all);
});

test("CI5-T2: 70 nightly IDs pack into 12 shards of at most 6 IDs", () => {
  const all = ids(70);
  assertPacked(plan(list(all)), all);
});

test("CI5-T3: 4 IDs make one shard; 0 IDs make no shard at all", () => {
  const four = ids(4);
  const one = plan(list(four));
  assert.equal(one.shards.length, 1);
  assert.deepEqual(one.shards[0].only.split(","), four);
  const none = plan("--ids=");
  assert.equal(none.count, 0);
  assert.deepEqual(none.shards, []);
});

test("CI5-T4: packing is deterministic (same input, same shards)", () => {
  const all = ids(34);
  assert.deepEqual(plan(list(all)), plan(list(all)));
});
