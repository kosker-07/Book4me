// CI POLICY v2 — GL2 (S1-125) weekly restore-drill contracts (Railway service shape, task #474).
// PRODUCTION_READINESS §3 requires a scheduled drill against the latest backup, a dated artifact,
// checksum/size/server-version metadata and an alert when a drill fails.
//
// The drill no longer runs in GitHub Actions: staging Postgres has no TCP proxy and must not get one,
// so the drill runs as a Railway cron service on the private database network. These contracts pin the
// service definition so a later edit cannot silently turn the drill off or point it at another database.
// The drill script itself is covered by ci10-railway-restore-drill.test.mjs; the reusable dump tooling
// (infra/scripts/backup-restore-drill.sh, infra/scripts/backup-metadata.mjs) is still exercised here.
// Pure Node, no database: `node --test tests/ci/`.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const WORKFLOW = ".github/workflows/bed4book-backup-drill.yml";
const DRILL = "infra/backup/railway-restore-drill.sh";
const DOCKERFILE = "infra/backup/Dockerfile";
const RAILWAY = "infra/backup/railway.json";
const METADATA = "infra/scripts/backup-metadata.mjs";

const railway = () => JSON.parse(readFileSync(RAILWAY, "utf8"));
const text = value => String(value ?? "");

test("GL2-T1: the GitHub drill workflow that needs database secrets is gone", () => {
  assert.equal(readdirSync(".github/workflows").includes("bed4book-backup-drill.yml"), false,
    `${WORKFLOW} must stay removed; the drill now runs inside Railway`);
});

test("GL2-T2: the drill is a single weekly cron service, never a push or pull_request trigger", () => {
  const cron = railway().deploy?.cronSchedule;
  assert.ok(cron, `${RAILWAY} must declare deploy.cronSchedule`);
  assert.match(cron, /^\d+ \d+ \* \* [0-6]$/, `the drill must be weekly, got: ${cron}`);
});

test("GL2-T3: the Railway service builds the drill image and runs the drill script", () => {
  assert.equal(railway().build?.dockerfilePath, DOCKERFILE, `${RAILWAY} must build ${DOCKERFILE}`);
  assert.match(text(railway().deploy?.startCommand), /railway-restore-drill\.sh/, "startCommand must run the drill");
  const dockerfile = readFileSync(DOCKERFILE, "utf8");
  assert.match(dockerfile, /railway-restore-drill\.sh/, `${DOCKERFILE} must copy the drill script`);
  assert.match(dockerfile, /^FROM\s+\S+/m, "the Dockerfile must pin a base image");
});

test("GL2-T4: connection strings come from service variables and the restore database stays separate", () => {
  const drill = readFileSync(DRILL, "utf8");
  const service = `${readFileSync(RAILWAY, "utf8")}\n${readFileSync(DOCKERFILE, "utf8")}`;
  assert.doesNotMatch(service, /postgres(?:ql)?:\/\//, "no literal connection string may be committed");
  assert.match(drill, /SOURCE_URL/, "the source database must come from SOURCE_URL");
  assert.match(drill, /ADMIN_URL/, "the admin connection must come from ADMIN_URL");
  assert.match(drill, /RESTORE_DB=bed4book_restore_weekly/, "the drill must restore into its own database");
});

test("GL2-T5: drill metadata and per-run logs live on the persistent volume and old logs are pruned", () => {
  const drill = readFileSync(DRILL, "utf8");
  assert.match(drill, /restore-drill\.json/, "the drill must write a metadata record");
  assert.match(drill, /-mtime \+90/, "drill logs older than 90 days must be pruned");
});

test("GL2-T6: a failed drill exits non-zero and opens or updates one tracking issue", () => {
  const drill = readFileSync(DRILL, "utf8");
  assert.match(drill, /WEEKLY BACKUP RED — restore drill/, "the alert must name the drill");
  assert.match(drill, /issues/, "the alert must use the GitHub issues API");
  assert.match(drill, /\[\[ "\$RESULT" == "passed" \]\] \|\| exit 1/, "a failed drill must exit non-zero");
});

test("GL2-T7: the reusable drill refuses to restore over its own source database", () => {
  const dir = mkdtempSync(join(tmpdir(), "gl2-guard-"));
  const script = join(dir, "drill.sh");
  writeFileSync(script, readFileSync("infra/scripts/backup-restore-drill.sh", "utf8"));
  const r = spawnSync("bash", [script], {
    encoding: "utf8",
    env: { ...process.env, SOURCE_URL: "postgres://u:p@db:5432/bed4book", ADMIN_URL: "postgres://u:p@db:5432/postgres", RESTORE_DB: "bed4book" },
  });
  assert.equal(r.status, 3, `a same-name restore must exit 3: ${r.stdout}${r.stderr}`);
  assert.match(`${r.stdout}${r.stderr}`, /differ/i);
});

test("GL2-T8: backup metadata records checksum, size, version and result, and retention prunes oldest first", () => {
  const dir = mkdtempSync(join(tmpdir(), "gl2-meta-"));
  const archive = join(dir, "archive");
  mkdirSync(archive);
  const run = (...args) => spawnSync(process.execPath, [METADATA, ...args], { encoding: "utf8" });
  const dumps = [];
  for (let day = 1; day <= 5; day++) {
    const name = join(archive, `bed4book-2026010${day}T000000Z.dump`);
    writeFileSync(name, `dump-${day}`);
    assert.equal(run("record", archive, name).status, 0);
    dumps.push(name);
  }
  const record = run("record", archive, dumps[4], "--server-version", "16.4", "--result", "passed", "--timestamp", "2026-01-05T00:00:00Z");
  assert.equal(record.status, 0, record.stderr);
  const meta = JSON.parse(readFileSync(`${dumps[4]}.json`, "utf8"));
  assert.equal(meta.result, "passed");
  assert.equal(meta.postgresVersion, "16.4");
  assert.equal(meta.timestamp, "2026-01-05T00:00:00Z");
  assert.ok(meta.bytes > 0 && /^[0-9a-f]{64}$/.test(meta.sha256), `metadata must carry size and sha256: ${JSON.stringify(meta)}`);
  assert.match(readFileSync(`${dumps[4]}.sha256`, "utf8"), /^[0-9a-f]{64}\s/, "a sha256 sidecar must be written");

  const prune = run("prune", archive, "--keep", "2");
  assert.equal(prune.status, 0, prune.stderr);
  const left = readdirSync(archive).filter(name => name.endsWith(".dump")).sort();
  assert.deepEqual(left, ["bed4book-20260104T000000Z.dump", "bed4book-20260105T000000Z.dump"]);
  assert.equal(readdirSync(archive).filter(name => name.endsWith(".sha256")).length, 2, "kept dumps must keep their sidecars");
  assert.equal(readdirSync(archive).filter(name => name.endsWith(".json")).length, 2, "pruned dumps must take their metadata");
});
