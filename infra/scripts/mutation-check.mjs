#!/usr/bin/env node
// Mutation check M1–M24: each mutation temporarily injects a known defect, runs `npm run test:server` and
// verifies that the expected tests turn red. The source file is restored after every mutation (also on
// Ctrl-C / crash) and `git diff --quiet` proves it is byte-identical to the committed version.
//
// Safety: tests TRUNCATE every table. This script therefore never uses an existing database: it creates a
// fresh, empty database on a LOCAL server (socket, localhost or 127.0.0.1 only), applies the migrations,
// runs everything there and drops it at the end.
//
//   ADMIN_URL=postgres://user@localhost:5432/postgres node infra/scripts/mutation-check.mjs [--only M1,M7] [--dry-run]
//
// --dry-run applies and restores every mutation without running tests (checks that each patch still
// matches the code exactly once). --unit-only needs no database: it runs only the unit test files and checks
// the mutations that a unit test must catch (M2, M3, M8, M10, M19); the others are reported as not verifiable. Exit code 0 only when every mutation was caught and all files restored.
// CI-3 (CI POLICY v1): every mutation lives in its own file infra/mutations/M<nn>.mjs (`export default {id, what,
// expect, unit?, tests, edits}`). This script only loads that directory. A PR that only adds or changes one id file
// runs only that id; a loader/harness change runs the full sweep; nothing selected → PASS.
//   node infra/scripts/mutation-check.mjs --plan --changed-files a,b[,..] [--mutations-dir dir]   → selection JSON
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runnerErrorDetail } from "./mutation-diagnostics.mjs";

const args = process.argv.slice(2);
const argValue = name => { const i = args.indexOf(name); if (i === -1) return undefined;
  const v = args[i + 1]; if (v === undefined || v.startsWith("--")) throw Error(`${name} requires a value`); return v; };
const MUTATIONS_DIR = argValue("--mutations-dir") ?? "infra/mutations";
const ID_FILE_RE = /^M\d+\.mjs$/;

/** Loads every infra/mutations/M<nn>.mjs. Fails closed on a stray file, an id/file-name mismatch, a duplicate
 *  mutation id, a missing tests: declaration or a malformed edit. */
export async function loadMutations(dir = MUTATIONS_DIR) {
  const names = readdirSync(dir).filter(f => f.endsWith(".mjs"));
  const stray = names.filter(f => !ID_FILE_RE.test(f));
  if (stray.length) throw Error(`stray mutation file(s): ${stray.join(", ")} — name each file M<nn>.mjs`);
  const list = [], seen = new Map();
  for (const f of names.sort((a, b) => Number(a.slice(1, -4)) - Number(b.slice(1, -4)))) {
    const m = (await import(pathToFileURL(resolve(dir, f)).href)).default;
    if (!m || typeof m.id !== "string") throw Error(`${f}: missing export default { id, ... }`);
    if (seen.has(m.id)) throw Error(`duplicate mutation id ${m.id} (${seen.get(m.id)}, ${f})`);
    seen.set(m.id, f);
    if (`${m.id}.mjs` !== f) throw Error(`${f}: file name must match its id ${m.id}`);
    if (!Array.isArray(m.tests) || m.tests.length === 0) throw Error(`COVERAGE GUARD: ${m.id} lacks tests: [...]`);
    if (!Array.isArray(m.expect) || m.expect.length === 0) throw Error(`${m.id}: expect must list the tests that turn red`);
    if (!Array.isArray(m.edits) || !m.edits.length || m.edits.some(e => !Array.isArray(e) || e.length !== 3 || e.some(x => typeof x !== "string")))
      throw Error(`${m.id}: edits must be [file, find, replace] string triples`);
    list.push({ ...m, file: join(dir, f).split("\\").join("/") });
  }
  if (!list.length) throw Error(`no mutations found in ${dir}`);
  return list;
}

const M = await loadMutations();
const duplicateIds = 0; // loadMutations() throws "duplicate mutation id" before this line


const dryRun = args.includes("--dry-run"), unitOnly = args.includes("--unit-only");
if (dryRun) console.log(`Duplicate mutation IDs: ${duplicateIds}`);
const skipFinal = args.includes("--skip-final");
const affectedBase = argValue("--affected"), changedArg = argValue("--changed-files");
// Loader/harness files: a change here can alter every mutation, so the full sweep runs.
const HARNESS_TRIGGERS = ["infra/scripts/mutation-check.mjs", ".github/workflows/bed4book-v1-server.yml",
  "package.json", "package-lock.json", "tests/helpers/", "tests/ci/"];
// Registering a mutation in the frozen baseline is data, not harness: the new infra/mutations/M<nn>.mjs file selects its
// own mutation (id-file) and the plan job's CI3-T4..T6 loader contract already validates the baseline on every run.
// Owner order 18 Nov 2026 (Actions minutes): it no longer forces the full sweep.
const NOT_HARNESS = new Set(["tests/ci/ci3-baseline.json"]);
const changed = changedArg !== undefined ? new Set(changedArg.split(",").map(s => s.trim()).filter(Boolean))
  : affectedBase === undefined ? null
  : new Set(execFileSync("git",["diff","--name-only",affectedBase+"...HEAD"],{encoding:"utf8"}).trim().split("\n").filter(Boolean));
const harnessChanged = changed !== null && [...changed].some(f => !NOT_HARNESS.has(f) && HARNESS_TRIGGERS.some(t => f === t || f.startsWith(t)));
const reasons = m => changed === null ? ["full-sweep"] : harnessChanged ? ["full-sweep:harness"] : [
  ...(changed.has(m.file) ? ["id-file:"+m.file] : []),
  ...[...new Set(m.edits.map(e=>e[0]))].filter(f=>changed.has(f)).map(f=>"edit:"+f),
  ...m.tests.filter(f=>changed.has(f)).map(f=>"test:"+f)
];
if (args.includes("--plan")) {
  const sel = changed === null || harnessChanged ? M : M.filter(m => reasons(m).length > 0);
  console.log(JSON.stringify({ selected: sel.map(m => m.id), fullSweep: changed === null || harnessChanged,
    reason: changed === null ? "full-sweep" : harnessChanged ? "full-sweep:harness" : sel.length ? "affected" : "none", total: M.length }));
  process.exit(0);
}
// --list-json honours --affected so the plan job shards only the selected IDs.
if (args.includes("--list-json")) {
  const ids = changed === null || harnessChanged ? M : M.filter(m => reasons(m).length > 0);
  console.log(JSON.stringify(ids.map(m => m.id)));
  process.exit(0);
}
const onlyArg = argValue("--only");
const candidates = onlyArg !== undefined ? M.filter(m => onlyArg.split(",").includes(m.id)) : M;
if (onlyArg !== undefined) { const unknown = onlyArg.split(",").filter(id => id && !M.some(m => m.id === id));
  if (unknown.length) throw Error(`--only names unknown mutation id(s): ${unknown.join(",")}`); }
if (harnessChanged) {
  const hits = [...changed].filter(f => !NOT_HARNESS.has(f) && HARNESS_TRIGGERS.some(t => f === t || f.startsWith(t)));
  console.log(`FULL SWEEP: harness change (${hits.join(", ")}): every anchor must be exercised; the plan job spreads this set across the shards.`);
}
const selected = candidates.filter(m=>reasons(m).length>0);
console.log(`AFFECTED: ${selected.length}/${candidates.length} [${selected.map(m=>m.id).join(",") || "0 affected — PASS"}]`);
for (const m of selected) console.log(`SELECT ${m.id}: ${reasons(m).join(", ")}`);
if (!selected.length) process.exit(0);
const files = [...new Set(M.flatMap(m => m.edits.map(e => e[0])))];

// ---- refuse to start on a dirty tree: restoring must yield the committed bytes
for (const f of files) {
  if (spawnSync("git", ["diff", "--quiet", "HEAD", "--", f]).status !== 0) { console.error(`${f} has uncommitted changes; commit or stash first.`); process.exit(2); }
}
const originals = new Map(files.map(f => [f, readFileSync(f, "utf8")]));
const restoreAll = () => { for (const [f, src] of originals) writeFileSync(f, src); };
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { restoreAll(); process.exit(130); });
process.on("exit", restoreAll);

function apply(m) {
  const touched = new Map();
  for (const [f, find, repl] of m.edits) {
    const src = touched.get(f) ?? originals.get(f);
    const n = src.split(find).length - 1;
    if (n !== 1) throw new Error(`${m.id}: patch for ${f} matches ${n} times (expected exactly 1) — update the mutation`);
    touched.set(f, src.replace(find, () => repl));
  }
  for (const [f, src] of touched) writeFileSync(f, src);
  return [...touched.keys()];
}
function restore(touched) {
  for (const f of touched) writeFileSync(f, originals.get(f));
  for (const f of touched) if (spawnSync("git", ["diff", "--quiet", "HEAD", "--", f]).status !== 0) throw new Error(`${f} was not restored`);
}

// ---- throwaway database
let dbUrl = "", adminUrl = "", dbName = "";
function setupDatabase() {
  adminUrl = process.env.ADMIN_URL || "";
  if (!adminUrl) { console.error("ADMIN_URL (local maintenance database, e.g. .../postgres) is required."); process.exit(2); }
  if (process.env.NODE_ENV === "production") { console.error("Refusing to run with NODE_ENV=production."); process.exit(2); }
  const u = new URL(adminUrl);
  const host = u.hostname || u.searchParams.get("host") || "";
  if (!(host === "" || host.startsWith("/") || ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host))) {
    console.error(`Refusing non-local database host "${host}". Mutation tests only run against a local throwaway server.`); process.exit(2);
  }
  dbName = `bed4book_mutation_${process.pid}`;
  execFileSync("psql", [adminUrl, "-v", "ON_ERROR_STOP=1", "-qc", `CREATE DATABASE ${dbName}`]);
  const d = new URL(adminUrl); d.pathname = `/${dbName}`; dbUrl = d.toString();
  execFileSync("npx", ["tsx", "server/migrate.ts"], { env: { ...process.env, DATABASE_URL: dbUrl }, stdio: ["ignore", "ignore", "inherit"] });
  process.on("exit", () => { try { execFileSync("psql", [adminUrl, "-qc", `DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`]); } catch { /* best effort */ } });
}

/** Runs the server test suite; returns the ids of failed tests (first word of the test name) and full names. */
function runTests() {
  const startedAt = Date.now();
  const cmd = unitOnly
    ? ["tsx", ["--test", "--test-concurrency=1", "--test-reporter=tap", "tests/server/rules.test.ts", "tests/server/security.test.ts"]]
    : ["npm", ["run", "test:server"]];
  const r = spawnSync(cmd[0], cmd[1], {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
    env: unitOnly ? { ...process.env, DATABASE_URL: "", CI: "", NODE_ENV: "test" }
                  : { ...process.env, DATABASE_URL: dbUrl, CI: "true", NODE_ENV: "test", TRUST_PROXY: "", NODE_OPTIONS: "--test-reporter=tap" }
  });
  const out = r.stdout + r.stderr;
  const failed = new Set(), names = [];
  for (const line of out.split("\n")) {
    const m = /^\s*not ok \d+ - (.+?)(?:\s+#.*)?$/.exec(line);
    if (!m) continue;
    const name = m[1]; names.push(name);
    if (/no explicit row locks/.test(name)) failed.add("static");
    failed.add(name.split(/\s+/)[0]);
    failed.add(name);
  }
  const total = /# tests (\d+)/.exec(out)?.[1], pass = /# pass (\d+)/.exec(out)?.[1], fail = /# fail (\d+)/.exec(out)?.[1];
  return { failed, names, summary: `tests=${total} pass=${pass} fail=${fail}`, code: r.status, signal: r.signal, out, total: Number(total ?? 0), elapsedMs: Date.now() - startedAt };
}

let allOk = true;
// The server job of the same run already proved the baseline green (mutation-final re-checks that), so a CI shard
// sets MUTATION_BASELINE_PASSED=true and skips the duplicate full baseline run — one baseline per workflow run.
if (!dryRun) {
  if (!unitOnly) setupDatabase();
}
if (!dryRun && process.env.MUTATION_BASELINE_PASSED === "true" && process.env.CI === "true" && !unitOnly) {
  console.log("baseline: reused from the server job of this run (MUTATION_BASELINE_PASSED=true)");
} else if (!dryRun) {
  const base = runTests();
  console.log(`baseline: ${base.summary}`);
  // CI-13: a baseline that dies without a failing test (killed, OOM, cancelled) left only an empty name list.
  if (base.code !== 0 || base.failed.size) { console.error(`baseline is not green: ${[...base.failed].join(", ")}`); console.error(runnerErrorDetail(base)); process.exit(1); }
}
console.log(`| Mutation | Geçici hata | Beklenen kırmızı${unitOnly ? " (entegrasyon)" : ""} | Gerçek kırmızı${unitOnly ? " (birim)" : ""} | Sonuç |\n|---|---|---|---|---|`);
for (const m of selected) {
  let touched = [];
  try {
    touched = apply(m);
    if (dryRun) { console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | (dry run) | patch applies |`); continue; }
    if (unitOnly && !m.unit) { console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | — | DOĞRULANAMADI (veritabanlı test gerekli) |`); continue; }
    const r = runTests();
    if (r.total === 0 || r.elapsedMs < 5000) throw new Error(`RUNNER_ERROR: ${m.id} ran ${r.total} tests in ${r.elapsedMs}ms (${r.summary}); refusing KAÇTI/YAKALANDI classification\n${runnerErrorDetail(r)}`);
    const red = unitOnly ? r.names : [...r.failed];
    const caught = unitOnly ? m.unit.every(u => r.names.some(n => n.startsWith(u))) : m.expect.every(e => r.failed.has(e));
    allOk &&= caught;
    console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | ${red.join(", ") || "—"} | ${caught ? "YAKALANDI" : "KAÇTI"} |`);
  } catch (e) {
    allOk = false; console.log(`| ${m.id} | ${m.what} | ${m.expect.join(", ")} | — | HATA: ${e.message} |`);
  } finally {
    restore(touched);
  }
}
if (spawnSync("git", ["diff", "--quiet", "HEAD", "--", ...files]).status !== 0) { console.error("source files differ from HEAD after the run"); allOk = false; }
else console.log(`\nall mutated files restored: git diff --quiet HEAD -- ${files.join(" ")} → clean`);
if (!dryRun && !skipFinal) {
  const fin = runTests();
  console.log(`final run (no mutation): ${fin.summary}`);
  allOk &&= fin.code === 0 && fin.failed.size === 0;
}
process.exit(allOk ? 0 : 1);
