// CI POLICY v2 — GL2 (S1-125) weekly backup / restore-drill automation contracts.
// PRODUCTION_READINESS §3 requires a scheduled drill against the latest backup, a dated artifact,
// checksum/size/server-version metadata and an alert when a drill fails. These contracts pin the
// workflow shape so a later edit cannot silently turn the drill off, point it at production, or leave
// a red drill unseen. Pure Node, no database: `node --test tests/ci/`.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readWorkflow } from "./workflow-model.mjs";

const WORKFLOW = ".github/workflows/bed4book-backup-drill.yml";
const DRILL = "infra/scripts/backup-restore-drill.sh";
const METADATA = "infra/scripts/backup-metadata.mjs";

const raw = () => readFileSync(WORKFLOW, "utf8");
const workflow = () => readWorkflow(WORKFLOW);
const job = () => {
  const jobs = Object.entries(workflow().jobs ?? {});
  assert.equal(jobs.length, 1, `${WORKFLOW} must keep one drill job`);
  return jobs[0][1];
};
const steps = () => job().steps ?? [];
const step = pattern => {
  const found = steps().find(entry => pattern.test(String(entry.name ?? "")));
  assert.ok(found, `missing step ${pattern} in ${WORKFLOW}`);
  return found;
};

test("GL2-T1: the drill runs weekly on a schedule and by hand, never on push or pull_request", () => {
  const on = workflow().on;
  assert.ok(on, `${WORKFLOW} must declare triggers`);
  assert.ok(on["workflow_dispatch"] !== undefined, "workflow_dispatch must stay available for a manual drill");
  const crons = (on.schedule ?? []).map(entry => entry.cron);
  assert.equal(crons.length, 1, "exactly one weekly schedule");
  assert.match(crons[0], /^\d+ \d+ \* \* [0-6]$/, `the drill must be weekly, got: ${crons[0]}`);
  assert.equal(on.push, undefined, "a push must not start a drill");
  assert.equal(on.pull_request, undefined, "a pull request must not start a drill");
});

test("GL2-T2: connection strings come from secrets, are never printed, and the restore database stays separate", () => {
  const text = raw();
  assert.doesNotMatch(text, /postgres(?:ql)?:\/\//, "no literal connection string may be committed");
  assert.match(text, /secrets\.BACKUP_SOURCE_URL/, "the source database must come from secrets.BACKUP_SOURCE_URL");
  assert.match(text, /secrets\.BACKUP_ADMIN_URL/, "the admin connection must come from secrets.BACKUP_ADMIN_URL");
  assert.doesNotMatch(text, /echo\s+[^\n]*\$\{\{\s*secrets\./, "secrets must never be echoed");
  const drill = step(/restore drill/i);
  assert.equal(drill.env?.RESTORE_DB, "bed4book_restore_weekly", "the drill must restore into its own database");
});

test("GL2-T3: the drill step runs unguarded against the real script", () => {
  const drill = step(/restore drill/i);
  assert.equal(drill.shell, undefined, "the drill step must keep bash -eo pipefail");
  const body = String(drill.run);
  assert.match(body, new RegExp(DRILL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `the step must run ${DRILL}`);
  assert.doesNotMatch(body, /set \+e/, "the drill must not disable errexit");
  assert.doesNotMatch(body, /\|\|\s*(true|exit\s+0|:)\s*$/, "a genuine drill failure must fail the job");
});

test("GL2-T4: a missing configuration is a notice, not a silent green pass", () => {
  const config = step(/configuration/i);
  assert.equal(config.id, "config", "the configuration step must expose an id for later conditions");
  assert.match(text(config.run), /configured=true/, "a complete configuration must be recorded");
  assert.match(text(config.run), /configured=false/, "a missing configuration must be recorded");
  assert.match(text(config.run), /::notice/, "a missing configuration must show a notice");
  assert.match(text(step(/restore drill/i).if ?? ""), /configured/, "the drill must only run when configured");
});

test("GL2-T5: the drill keeps a dated artifact and a drill-log summary", () => {
  const upload = step(/artifact/i);
  assert.match(String(upload.uses ?? ""), /^actions\/upload-artifact@v\d+/, "the artifact step must use actions/upload-artifact");
  assert.match(String(upload.if ?? ""), /always\(\)/, "the artifact must be kept even when the drill fails");
  const retention = Number(upload.with?.["retention-days"]);
  assert.ok(Number.isInteger(retention) && retention >= 1 && retention <= 7,
    "the drill artifact must follow the artifact-quota policy (1 to 7 days; the 30/12 ledger lives in the drill script)");
  const paths = String(upload.with?.path ?? "");
  assert.match(paths, /restore-drill\.log/, "the drill log must be in the artifact");
  assert.match(paths, /backup-archive|\.json/, "the backup metadata must be in the artifact");
  const summary = steps().find(entry => /summary/i.test(String(entry.name ?? "")));
  assert.ok(summary, "a job summary must state the drill outcome");
  assert.match(text(summary.run), /GITHUB_STEP_SUMMARY/, "the summary must be written to GITHUB_STEP_SUMMARY");
});

test("GL2-T6: a failed drill opens or updates one tracking issue", () => {
  const alert = step(/alert|red/i);
  assert.match(String(alert.if ?? ""), /failure\(\)/, "the alert must run when the drill fails");
  const body = text(alert.script ?? alert.run ?? alert.with?.script ?? alert.with?.run);
  assert.match(body, /github\.rest\.issues\.(create|update|createComment)/, "the alert must use the issues API");
  assert.match(body, /restore drill|backup/i, "the alert must name the drill");
  assert.match(body, /context\.runId|runId/, "the alert must link the failing run");
});

test("GL2-T7: the drill refuses to restore over its own source database", () => {
  const dir = mkdtempSync(join(tmpdir(), "gl2-guard-"));
  const script = join(dir, "drill.sh");
  writeFileSync(script, readFileSync(DRILL, "utf8"));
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

const text = value => String(value ?? "");
