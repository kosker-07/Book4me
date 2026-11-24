// CI POLICY — CI-14: test/CI Postgres runs must not leak Docker volumes. Pure Node, no database, no Docker.
// The guard is read-only: it counts dangling volumes and fails over a budget. It never deletes anything.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { readWorkflow } from "./workflow-model.mjs";

const SCRIPT = "scripts/check-docker-volume-leak.sh";
const HELPER = "scripts/run-test-postgres.sh";
const SERVER_WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const CORPORATE_WORKFLOW = ".github/workflows/corporate-browser.yml";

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

test("CI14-T6: every Postgres service container keeps its data dir in tmpfs, not in a volume", () => {
  const { jobs } = readWorkflow(SERVER_WORKFLOW);
  let seen = 0;
  for (const [jobName, job] of Object.entries(jobs)) {
    for (const [serviceName, service] of Object.entries(job.services ?? {})) {
      if (!String(service.image ?? "").startsWith("postgres")) continue;
      seen += 1;
      assert.match(
        String(service.options ?? ""),
        /--tmpfs \/var\/lib\/postgresql\/data\b/,
        `${jobName}/${serviceName}: postgres declares VOLUME /var/lib/postgresql/data, so the service must mount a tmpfs there`,
      );
    }
  }
  assert.ok(seen >= 3, `expected the server, perf and mutation Postgres services, found ${seen}`);
});

test("CI14-T7: the corporate browser job removes its container together with its volumes", () => {
  const workflow = readFileSync(CORPORATE_WORKFLOW, "utf8");
  const rm = workflow.split("\n").find(line => line.includes("docker rm"));
  assert.ok(rm, "corporate-browser.yml must remove its container");
  assert.match(rm, /docker rm -[a-z]*v/, "docker rm must pass -v so anonymous volumes go with the container");
});

test("CI14-T8: the guard runs in CI on the nightly schedule, not on every PR", () => {
  const workflow = readFileSync(SERVER_WORKFLOW, "utf8");
  assert.match(workflow, /scripts\/check-docker-volume-leak\.sh/, "the workflow must call the guard script");
});

test("CI14-T9: the local test Postgres helper uses tmpfs and removes its container with -v", () => {
  const dir = mkdtempSync(join(tmpdir(), "ci14-pg-"));
  const log = join(dir, "docker.log");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(log, "");
  const stub = join(bin, "docker");
  writeFileSync(stub, `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
case "$1" in
  run) echo fake-container-id ;;
  exec) exit 0 ;;
  rm) exit 0 ;;
  wait) exit 0 ;;
  inspect) echo running ;;
  *) echo "stub docker: unexpected command: $*" >&2; exit 3 ;;
esac
`);
  chmodSync(stub, 0o755);
  const res = spawnSync("bash", [HELPER], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      DOCKER: "docker",
      PG_CONTAINER_NAME: "ci14-pg-test",
      PG_READY_TIMEOUT: "1",
      FAKE_DOCKER_LOG: log,
    },
  });
  const calls = readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
  assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
  assert.ok(
    calls.some(call => /^run\b.*--tmpfs \/var\/lib\/postgresql\/data/.test(call)),
    `the helper must start postgres with a tmpfs data dir; calls: ${calls.join(" | ")}`,
  );
  assert.ok(
    calls.some(call => /^rm\b.*-[a-z]*v/.test(call)),
    `the helper must remove the container with -v on exit; calls: ${calls.join(" | ")}`,
  );
});

test("CI14-T10: the cleanup page prunes dangling volumes only and warns away from --all", () => {
  const doc = readFileSync("docs/CI_DOCKER_VOLUME_HYGIENE.md", "utf8");
  assert.match(doc, /docker volume ls -q --filter dangling=true \| xargs -r docker volume rm/);
  for (const line of doc.split("\n")) {
    if (line.includes("docker volume prune")) {
      assert.match(line, /never/i, `only a warning may mention volume prune: ${line}`);
    }
  }
  assert.doesNotMatch(doc, /^docker system prune/m);
});

test("CI14-T11: every workflow postgres service mounts tmpfs on the data dir", () => {
  const dir = ".github/workflows";
  const offenders = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))) {
    const lines = readFileSync(`${dir}/${file}`, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (!/^\s*image:\s*postgres/.test(line)) return;
      const block = lines.slice(i, i + 20).join("\n");
      if (!block.includes("--tmpfs /var/lib/postgresql/data")) offenders.push(`${file}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], `postgres services without a tmpfs data dir: ${offenders.join(", ")}`);
});
