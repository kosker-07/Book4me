// GL2b (task #474) — Railway-side weekly restore drill contracts (owner decision 22 Nov, #60 comment 7078714540).
// The drill must run INSIDE Railway as a cron service: staging Postgres has no TCP proxy and must not get one.
// These contracts pin the Railway drill script shape: dry-run mode, a fixed restore target, the same-source
// guard, the free-disk abort, metadata + 90-day log pruning, failure exit codes and no printed credentials.
// Pure Node, no database, no Railway access: `node --test tests/ci/ci10-railway-restore-drill.test.mjs`.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = "infra/backup/railway-restore-drill.sh";
const RUNBOOK = "docs/RESTORE_DRILL.md";
const GH_DRILL_WORKFLOW = ".github/workflows/bed4book-backup-drill.yml";
const ALLOWED_TARGET = "bed4book_restore_weekly";

const src = () => readFileSync(SCRIPT, "utf8");

// Stub pg toolchain: bin/ holds fake psql, pg_dump, pg_restore and df controlled by env knobs
// (DB_BYTES, FREE_KB, FAIL_RESTORE), so no PostgreSQL, no dump and no Railway are needed.
const stubBin = dir => {
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const stub = (name, body) => {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  // psql: every argument set is recognised by substring; the connection URL is always $1.
  stub("psql", `
    url="$1"
    case "$*" in
      *pg_database_size*) echo "$DB_BYTES" ;;
      *server_version*) echo "16.4" ;;
      *count\\(*)  if [[ -n "$FAIL_QUERY" && "$url" == *"${ALLOWED_TARGET}"* ]]; then echo "tampered"; else echo "rows"; fi ;;
      *) if [[ -n "$FAIL_QUERY" && "$url" == *"${ALLOWED_TARGET}"* ]]; then echo "dst-fingerprint"; else echo "src-fingerprint"; fi ;;
    esac`);
  stub("pg_dump", `echo "fake dump"; exit 0`);
  stub("pg_restore", `if [[ -n "$FAIL_RESTORE" ]]; then echo "pg_restore: error" >&2; exit 1; fi; exit 0`);
  stub("df", `echo "Filesystem 1024-blocks Used Available Capacity Mounted"; echo "stub-fs \${FREE_KB} 1 \${FREE_KB} 1% \${STATE_DIR}"`);
  return bin;
};

// Runs the drill script against the stubs. Extra env wins over the defaults.
const run = (extra = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "gl2b-"));
  const env = {
    ...process.env,
    PATH: `${stubBin(dir)}:${process.env.PATH}`,
    SOURCE_URL: "postgres://u:secret@db.internal:5432/bed4book",
    ADMIN_URL: "postgres://u:secret@db.internal:5432/postgres",
    STATE_DIR: join(dir, "state"),
    TZ: "UTC",
    DB_BYTES: "1000",
    FREE_KB: "100000000",
    ...extra,
  };
  const r = spawnSync("bash", [SCRIPT], { encoding: "utf8", env });
  return { status: r.status, output: `${r.stdout ?? ""}${r.stderr ?? ""}`, dir };
};
const dryRun = extra => run({ DRY_RUN: "1", ...extra });

test("GL2b-T1: dry-run mode performs no dump, no drop, no restore", () => {
  const r = dryRun();
  assert.equal(r.status, 0, r.output);
  assert.match(r.output, /DRY RUN/i, "a dry run must say so");
  for (const line of r.output.split("\n")) {
    if (/pg_dump|pg_restore|DROP DATABASE|CREATE DATABASE/i.test(line)) {
      assert.fail(`dry run must not execute or echo database work: ${line}`);
    }
  }
});

test("GL2b-T2: the restore target is fixed to bed4book_restore_weekly", () => {
  assert.match(src(), new RegExp(`RESTORE_DB=.?${ALLOWED_TARGET}`), "the script must default RESTORE_DB to the weekly target");
  const r = dryRun({ RESTORE_DB: "bed4book" });
  assert.notEqual(r.status, 0, "overriding the target DB must fail");
  assert.match(r.output, new RegExp(ALLOWED_TARGET), "the refusal must name the only allowed target");
});

test("GL2b-T3: the script refuses when source and restore database names are equal", () => {
  const r = dryRun({ SOURCE_URL: `postgres://u:p@h:5432/${ALLOWED_TARGET}` });
  assert.notEqual(r.status, 0, "a same-name restore must exit non-zero");
  assert.match(r.output, /differ|refus/i);
});

test("GL2b-T4: the script aborts when free disk is below 2.2x the database size", () => {
  const low = dryRun({ DB_BYTES: "1000000", FREE_KB: "100" });
  assert.notEqual(low.status, 0, "a low-disk run must exit non-zero");
  assert.match(low.output, /disk/i);
  const ok = dryRun({ DB_BYTES: "1000000", FREE_KB: "100000" });
  assert.equal(ok.status, 0, "enough free disk must not abort the dry run");
});

test("GL2b-T5: a metadata record is written and drill logs older than 90 days are pruned", () => {
  const first = run({});
  assert.equal(first.status, 0, first.output);
  const meta = JSON.parse(readFileSync(join(first.dir, "state", "restore-drill.json"), "utf8"));
  assert.equal(meta.result, "passed");
  assert.ok(meta.timestamp, "metadata must carry a timestamp");
  assert.ok(Number.isFinite(meta.bytes) && meta.bytes >= 0, "metadata must carry the dump size");
  assert.match(meta.sha256, /^[0-9a-f]{64}$/, "metadata must carry the dump sha256");
  const oldLog = join(first.dir, "state", "restore-drill-2025-01-01T000000Z.log");
  writeFileSync(oldLog, "old drill log\n");
  utimesSync(oldLog, new Date("2025-01-01T00:00:00Z"), new Date("2025-01-01T00:00:00Z"));
  const second = run({ STATE_DIR: join(first.dir, "state") });
  assert.equal(second.status, 0, second.output);
  assert.ok(!existsSync(oldLog), "a 90-day-old drill log must be pruned");
});

test("GL2b-T6: a failed drill exits non-zero and records the failure", () => {
  const r = run({ FAIL_RESTORE: "1" });
  assert.notEqual(r.status, 0, "a failing restore must fail the drill");
  const meta = JSON.parse(readFileSync(join(r.dir, "state", "restore-drill.json"), "utf8"));
  assert.equal(meta.result, "failed", "the metadata must record the failure");
});

test("GL2b-T7: credentials are never printed", () => {
  const r = run({});
  assert.equal(r.status, 0, r.output);
  assert.doesNotMatch(r.output, /postgres(?:ql)?:\/\/[^\s"']*:[^\s"']*@/, "no connection string may be echoed");
});

test("GL2b-T8: the GitHub drill workflow that needs DB secrets is gone", () => {
  assert.equal(existsSync(GH_DRILL_WORKFLOW), false, `${GH_DRILL_WORKFLOW} must be removed; the drill now runs inside Railway`);
});

test("GL2b-T9: the runbook documents the Railway cron service and needs owner approval", () => {
  const doc = readFileSync(RUNBOOK, "utf8");
  assert.match(doc, /Railway/i);
  assert.match(doc, /cron/i, "the runbook must explain the cron service schedule");
  assert.match(doc, /owner approval/i, "the runbook must be marked as needing owner approval");
});

test("GL2b-T10: the script keeps the tamper self-test hook and the dry-run hook", () => {
  const body = src();
  assert.match(body, /DRILL_TAMPER_SQL/, "the drill must keep the tamper self-test hook");
  assert.match(body, /DRY_RUN/, "the drill must keep the dry-run hook");
});
