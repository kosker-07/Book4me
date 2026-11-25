// CI POLICY — CI-15: the test Postgres in CI is disposable, so it trades durability for I/O.
// Two parts: a size cap on the tmpfs data dir, and a tuning step that turns fsync off on the local service only.
// Pure Node, no database, no Docker.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { readWorkflow } from "./workflow-model.mjs";

const SERVER_WORKFLOW = ".github/workflows/bed4book-v1-server.yml";
const WEB_WORKFLOW = ".github/workflows/bed4book-web-ui.yml";
const BASELINE = "tests/ci/ci15-workflow-baseline.json";
const SCRIPT = "scripts/ci-pg-tune.sh";

const TMPFS = /--tmpfs \/var\/lib\/postgresql\/data:(\S+)/;

// A job may keep durable fsync, but only when the workflow explains why in a comment.
// Remote Postgres is never tuned: the script itself refuses any non-local host (CI15-T3).
const PERF_EXEMPT = /CI-15: perf stays durable/;

// The first step that touches the database. Everything that needs a fast Postgres must run after the tune step.
const DB_STEP = /(npm run db:migrate|npm run test:server|db:migrate\b|test:server\b|npx tsx|node --test|mutation-check\.mjs|perf-[\w-]+\.ts|psql\b[^\n]*-f\b)/;

function postgresJobs(workflow) {
  const found = [];
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const [serviceName, service] of Object.entries(job.services ?? {})) {
      if (!String(service.image ?? "").startsWith("postgres")) continue;
      found.push({ jobName, serviceName, service, job });
    }
  }
  return found;
}

// Slice a job block out of the raw workflow text: from the two-space "  <name>:" line to the next
// sibling job at the same indentation. Used only to find the "why" comment on a job that skips tuning.
function jobBlock(raw, jobName) {
  const start = raw.indexOf(`\n  ${jobName}:`);
  if (start === -1) return "";
  const tail = raw.slice(start + 1);
  const next = /\n {2}[a-z0-9_-]+:\s*$|\n {2}[a-z0-9_-]+:\s*\n/m.exec(tail);
  return next ? tail.slice(0, next.index) : tail;
}

function stepsOf(job) {
  return Array.isArray(job.steps) ? job.steps : [];
}

function stepText(step) {
  return `${step.name ?? ""}\n${step.run ?? ""}\n${step.uses ?? ""}`;
}

function tuneStepIndex(steps) {
  return steps.findIndex(step => /scripts\/ci-pg-tune\.sh/.test(stepText(step)));
}

function firstDbStepIndex(steps, after) {
  for (let i = after + 1; i < steps.length; i++) {
    if (DB_STEP.test(String(steps[i].run ?? ""))) return i;
  }
  return -1;
}

test("CI15-T1: every CI Postgres service caps the tmpfs data dir and keeps its health-check options", () => {
  let seen = 0;
  for (const file of [SERVER_WORKFLOW, WEB_WORKFLOW]) {
    const workflow = readWorkflow(file);
    for (const { jobName, serviceName, service } of postgresJobs(workflow)) {
      seen += 1;
      const options = String(service.options ?? "");
      const match = TMPFS.exec(options);
      assert.ok(
        match,
        `${file} ${jobName}/${serviceName}: the tmpfs data dir needs an explicit rw,size= cap; options: ${options}`,
      );
      assert.match(match[1], /(?:^|,)rw(?:,|$)/, `${jobName}/${serviceName}: the tmpfs must be rw`);
      const size = /(?:^|,)size=(\w+)/.exec(match[1]);
      assert.ok(size, `${jobName}/${serviceName}: the tmpfs must carry a size= cap`);
      const cap = size[1].toLowerCase();
      const bytes = cap.endsWith("g") ? Number(cap.slice(0, -1)) * 1024
        : cap.endsWith("m") ? Number(cap.slice(0, -1))
        : cap.endsWith("k") ? Number(cap.slice(0, -1)) / 1024
        : Number(cap) / (1024 * 1024);
      assert.ok(Number.isFinite(bytes) && bytes > 0 && bytes <= 1024, `${jobName}/${serviceName}: tmpfs cap must be at most 1g, got ${cap}`);
      for (const flag of ["--health-cmd", "--health-interval", "--health-timeout", "--health-retries"]) {
        assert.match(options, new RegExp(`${flag}\\b`), `${jobName}/${serviceName}: ${flag} must survive the size cap`);
      }
    }
  }
  assert.ok(seen >= 4, `expected the server, perf, mutation and web Postgres services, found ${seen}`);
});

test("CI15-T2: each database job tunes Postgres after the service starts and before the first DB step", () => {
  const tuned = [];
  for (const file of [SERVER_WORKFLOW, WEB_WORKFLOW]) {
    const workflow = readWorkflow(file);
    const raw = readFileSync(file, "utf8");
    for (const { jobName, job } of postgresJobs(workflow)) {
      const steps = stepsOf(job);
      const tuneAt = tuneStepIndex(steps);
      if (tuneAt === -1) {
        assert.match(jobBlock(raw, jobName), PERF_EXEMPT, `${file} ${jobName}: a job without the tune step must explain why (comment "CI-15: perf stays durable ...")`);
        assert.equal(jobName, "perf", `${file} ${jobName}: only the perf job may skip tuning`);
        continue;
      }
      tuned.push(`${jobName}`);
      const tune = steps[tuneAt];
      assert.equal(tune.if ?? null, null, `${file} ${jobName}: the tune step must not be gated by an if, or CI could skip it`);
      assert.ok(tuneAt > 0, `${file} ${jobName}: the tune step must come after the job sets its DATABASE_URL`);
      const dbAt = firstDbStepIndex(steps, tuneAt);
      assert.ok(dbAt > tuneAt, `${file} ${jobName}: the tune step must run before the first database/test step`);
      assert.match(String(tune.run ?? ""), /\$\{?DATABASE_URL\}?|\$DATABASE_URL/, `${file} ${jobName}: the tune step must pass the job DATABASE_URL`);
    }
  }
  assert.deepEqual(tuned.sort(), ["mutation", "server", "web"], `jobs that must tune Postgres, got ${tuned.sort().join(", ")}`);
});

test("CI15-T3: the tuning lives in one script that refuses any non-local database host", () => {
  for (const file of [SERVER_WORKFLOW, WEB_WORKFLOW]) {
    const workflow = readWorkflow(file);
    for (const { jobName, job } of postgresJobs(workflow)) {
      for (const step of stepsOf(job)) {
        const run = String(step.run ?? "");
        assert.doesNotMatch(run, /ALTER SYSTEM SET\s+fsync/i, `${file} ${jobName}: the tuning SQL must live in ${SCRIPT}, not inline`);
      }
    }
  }
  const source = readFileSync(SCRIPT, "utf8");
  for (const setting of ["fsync=off", "synchronous_commit=off", "full_page_writes=off", "pg_reload_conf()"]) {
    assert.match(source, new RegExp(setting.replace(/[()]/g, "\\$&")), `${SCRIPT} must set ${setting}`);
  }
  assert.match(source, /localhost|127\.0\.0\.1/, `${SCRIPT} must accept only the local service host`);

  const dir = mkdtempSync(join(tmpdir(), "ci15-"));
  const log = join(dir, "psql.log");
  writeFileSync(log, "");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const stub = join(bin, "psql");
  writeFileSync(stub, `#!/usr/bin/env bash\necho "$*" >> "$FAKE_PSQL_LOG"\nexit 0\n`);
  chmodSync(stub, 0o755);

  const run = url => spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}`, DATABASE_URL: url, FAKE_PSQL_LOG: log },
  }).status;

  for (const remote of [
    "postgres://bed4book:bed4book@db.example.com:5432/bed4book_test",
    "postgres://bed4book:bed4book@10.0.0.7:5432/bed4book_test",
    "postgres://bed4book:bed4book@localhost.example.com:5432/bed4book_test",
  ]) {
    assert.notEqual(run(remote), 0, `${SCRIPT} must refuse ${remote}`);
  }
  assert.equal(readFileSync(log, "utf8").trim(), "", "the script must not reach psql for a non-local host");

  assert.equal(run("postgres://bed4book:bed4book@localhost:5432/bed4book_test"), 0, "a local service must be tuned");
  assert.equal(run("postgres://bed4book:bed4book@127.0.0.1:5432/bed4book_test"), 0, "127.0.0.1 must be accepted");
  const calls = readFileSync(log, "utf8");
  assert.match(calls, /fsync=off/);
  assert.match(calls, /synchronous_commit=off/);
  assert.match(calls, /full_page_writes=off/);
  assert.match(calls, /pg_reload_conf\(\)/);
});

test("CI15-T4: no job, step, mutation shard or if-gate was removed or weakened", () => {
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  for (const [file, expected] of Object.entries(baseline.workflows)) {
    const workflow = readWorkflow(file);
    const jobs = workflow.jobs ?? {};
    for (const [jobName, before] of Object.entries(expected.jobs)) {
      const job = jobs[jobName];
      assert.ok(job, `${file}: job ${jobName} must not be removed (only the owner may shrink the gate)`);
      const steps = stepsOf(job);
      const names = steps.map(step => step.name ?? step.uses ?? "<unnamed>");
      for (const name of before.stepNames) {
        assert.ok(names.includes(name), `${file} ${jobName}: step "${name}" must not be removed`);
      }
      const ifCount = steps.filter(step => step.if !== undefined && step.if !== null).length;
      assert.ok(ifCount >= before.ifCount, `${file} ${jobName}: if-gates dropped from ${before.ifCount} to ${ifCount}`);
    }
  }
  const workflow = readWorkflow(SERVER_WORKFLOW);
  assert.match(String(workflow.jobs.mutation.if ?? ""), /contains\(github\.event\.pull_request\.labels\.\*\.name, 'mutation'\)/, "the mutation label gate must stay");
  const strategy = workflow.jobs.mutation.strategy ?? {};
  assert.match(String(strategy.matrix?.shard ?? ""), /fromJSON/, "the mutation shard matrix must stay dynamic");
  // CI-9 set the hard ceiling (10). CI-13 (issue #598) tightened the live value to waves of 3; that
  // rule lives in tests/ci/ci13-mutation-waves.test.mjs, so here only the ceiling and the floor hold.
  const parallel = Number(strategy["max-parallel"]);
  assert.ok(Number.isInteger(parallel) && parallel >= 1 && parallel <= 10, `max-parallel must stay an integer in [1, 10] (CI-9 ceiling; CI-13 pins the live wave), got ${strategy["max-parallel"]}`);
});
