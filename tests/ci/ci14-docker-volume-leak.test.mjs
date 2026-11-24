// CI POLICY — CI-14: test/CI Postgres runs must not leak Docker volumes. Pure Node, no database, no Docker.
// The guard is read-only: it counts dangling volumes and fails over a budget. It never deletes anything.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = "scripts/check-docker-volume-leak.sh";

const STUB = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
if [ "$1" = "volume" ] && [ "$2" = "ls" ]; then
  if [ -n "\${FAKE_DOCKER_FAIL:-}" ]; then echo "Cannot connect to the Docker daemon" >&2; exit 1; fi
  i=0
  while [ "$i" -lt "\${FAKE_VOLUME_COUNT:-0}" ]; do echo "vol$i"; i=$((i+1)); done
  exit 0
fi
echo "stub docker: unexpected command: $*" >&2
exit 3
`;

function runGuard({ count = 0, limit = 50, docker = true, failDocker = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ci14-"));
  const log = join(dir, "docker.log");
  writeFileSync(log, "");
  let path = process.env.PATH ?? "";
  if (docker) {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const stub = join(bin, "docker");
    writeFileSync(stub, STUB);
    chmodSync(stub, 0o755);
    path = `${bin}:${path}`;
  }
  const res = spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: path,
      DOCKER: docker ? "docker" : "ci14-no-such-docker",
      DOCKER_VOLUME_LIMIT: String(limit),
      FAKE_VOLUME_COUNT: String(count),
      FAKE_DOCKER_FAIL: failDocker ? "1" : "",
      FAKE_DOCKER_LOG: log,
    },
  });
  return { status: res.status, out: `${res.stdout ?? ""}${res.stderr ?? ""}`, calls: readFileSync(log, "utf8").trim().split("\n").filter(Boolean) };
}

test("CI14-T1: the guard fails above the budget and passes at or below it", () => {
  const over = runGuard({ count: 51, limit: 50 });
  assert.equal(over.status, 1, over.out);
  assert.match(over.out, /51/, "the report must name the dangling-volume count");
  assert.match(over.out, /50/, "the report must name the budget");

  for (const count of [0, 50]) {
    const under = runGuard({ count, limit: 50 });
    assert.equal(under.status, 0, `count ${count}: ${under.out}`);
  }
});

test("CI14-T2: the report is readable and points at the fix", () => {
  const { out } = runGuard({ count: 51, limit: 50 });
  assert.match(out, /dangling Docker volumes: 51/i);
  assert.match(out, /FAIL/i);
  assert.match(out, /--tmpfs \/var\/lib\/postgresql\/data/, "the hint must name the tmpfs data dir");
});

test("CI14-T3: the guard only reads; it never deletes or prunes anything", () => {
  const { calls } = runGuard({ count: 51, limit: 50 });
  assert.ok(calls.length >= 1, "the guard must query docker volume ls");
  for (const call of calls) {
    assert.match(call, /^volume ls\b/, `unexpected docker call: ${call}`);
  }
  const source = readFileSync(SCRIPT, "utf8");
  assert.doesNotMatch(source, /\bvolume\s+prune\b/);
  assert.doesNotMatch(source, /\bvolume\s+rm\b/);
  assert.doesNotMatch(source, /\bsystem\s+prune\b/);
});

test("CI14-T4: no docker on the machine is a skip, not a failure", () => {
  const missing = runGuard({ docker: false });
  assert.equal(missing.status, 0, missing.out);
  assert.match(missing.out, /SKIP/i);
});

test("CI14-T5: an unreachable docker daemon is a skip, not a failure", () => {
  const down = runGuard({ count: 0, failDocker: true });
  assert.equal(down.status, 0, down.out);
  assert.match(down.out, /SKIP/i);
});
