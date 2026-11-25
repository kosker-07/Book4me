// CI POLICY — CI-18 (issue #679): the CI-15 tune step must connect to a database that already exists.
// The mutation job's service starts with POSTGRES_DB=postgres and its shard harness creates its own
// databases, yet the job exports DATABASE_URL=.../bed4book_test. On base the tune step therefore ran
// `psql .../bed4book_test` before anything created that database and died with
// `FATAL: database "bed4book_test" does not exist` on every mutation shard.
// ALTER SYSTEM is cluster-wide, so the tune only needs a database that the postgres image always has.
// Pure Node, no database, no Docker: the script is run against a psql stub.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { readWorkflow } from "./workflow-model.mjs";

const SCRIPT = "scripts/ci-pg-tune.sh";
const WORKFLOWS = [".github/workflows/bed4book-v1-server.yml", ".github/workflows/bed4book-web-ui.yml"];
const TUNE_STEP = /scripts\/ci-pg-tune\.sh/;

// The postgres image creates these in every container, whatever POSTGRES_DB is set to.
const MAINTENANCE_DBS = new Set(["postgres", "template1"]);

function dbOf(url) {
  const match = /^postgres(?:ql)?:\/\/[^/]+\/([^?\s]+)/i.exec(String(url));
  return match ? match[1] : "";
}

function stubPsql() {
  const dir = mkdtempSync(join(tmpdir(), "ci18-"));
  const log = join(dir, "psql.log");
  writeFileSync(log, "");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "psql"), `#!/usr/bin/env bash\necho "$*" >> "$FAKE_PSQL_LOG"\nexit 0\n`);
  chmodSync(join(bin, "psql"), 0o755);
  return { bin, log };
}

// Run the real script with a local URL and report the database its psql call actually connects to.
function tunedDatabase(url) {
  const { bin, log } = stubPsql();
  const result = spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}`, DATABASE_URL: url, FAKE_PSQL_LOG: log },
  });
  assert.equal(result.status, 0, `${SCRIPT} must tune a local service, got exit ${result.status}: ${result.stderr}`);
  const calls = readFileSync(log, "utf8").trim().split("\n")[0] ?? "";
  const target = calls.split(/\s+/).find(arg => /^postgres(?:ql)?:\/\//i.test(arg));
  assert.ok(target, `the psql call must carry a URL; got: ${calls}`);
  const db = dbOf(target);
  assert.ok(db, `the psql URL must name a database; got: ${target}`);
  return db;
}

// The URL a job hands the tune step: an explicit argument when the step passes one, else the job's
// exported DATABASE_URL (the base shape: `bash scripts/ci-pg-tune.sh "$DATABASE_URL"`).
function jobTuneUrl(job, tuneStep) {
  const run = String(tuneStep.run ?? "");
  const explicit = /scripts\/ci-pg-tune\.sh\s+["']?(postgres(?:ql)?:\/\/[^"'\s]+)/i.exec(run);
  if (explicit) return explicit[1];
  for (const step of job.steps ?? []) {
    const exported = /DATABASE_URL=(postgres(?:ql)?:\/\/[^\s"]+)/.exec(String(step.run ?? ""));
    if (exported) return exported[1];
  }
  return "";
}

function tunedJobs() {
  const found = [];
  for (const file of WORKFLOWS) {
    const workflow = readWorkflow(file);
    for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
      const tuneStep = (job.steps ?? []).find(step => TUNE_STEP.test(String(step.run ?? "")));
      if (!tuneStep) continue;
      found.push({
        file,
        jobName,
        job,
        serviceDb: String(job.services?.postgres?.env?.POSTGRES_DB ?? ""),
        url: jobTuneUrl(job, tuneStep),
      });
    }
  }
  return found;
}

test("CI18-T1: the tune step connects to a database the postgres image always has", () => {
  // Same shape as the mutation job: local service, database that only exists after a later step.
  const db = tunedDatabase("postgres://bed4book:bed4book@localhost:5432/bed4book_test");
  assert.ok(
    MAINTENANCE_DBS.has(db),
    `${SCRIPT} must tune through the always-present maintenance database, but it connected to "${db}"`,
  );
  const other = tunedDatabase("postgres://bed4book:bed4book@127.0.0.1:55432/bed4book_e2e");
  assert.equal(other, db, `${SCRIPT} must pick the maintenance database whatever the job database is named`);
});

test("CI18-T2: every job that tunes Postgres targets a database that exists at that step", () => {
  const jobs = tunedJobs();
  assert.ok(jobs.length >= 3, `expected the server, mutation and web tune steps, found ${jobs.length}`);
  const db = tunedDatabase("postgres://bed4book:bed4book@localhost:5432/does_not_exist_yet");
  for (const { file, jobName, serviceDb, url } of jobs) {
    assert.ok(url, `${file} ${jobName}: the tune step must pass a URL (explicit argument or DATABASE_URL)`);
    const jobDb = dbOf(url);
    assert.ok(
      serviceDb || MAINTENANCE_DBS.has(db),
      `${file} ${jobName}: no service database is declared, so the tune must use a maintenance database`,
    );
    const exists = MAINTENANCE_DBS.has(db) || jobDb === serviceDb;
    assert.ok(
      exists,
      `${file} ${jobName}: the tune connects to "${db}"; the job's URL names "${jobDb}" but the service creates "${serviceDb}"`,
    );
  }
  const mutation = jobs.find(entry => entry.jobName === "mutation");
  assert.ok(mutation, "the mutation job must keep its tune step (CI-15)");
  assert.equal(mutation.serviceDb, "postgres", "the mutation service keeps the maintenance database (the harness creates its own)");
});
