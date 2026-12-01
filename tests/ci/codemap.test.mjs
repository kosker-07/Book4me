// CODEMAP — the generated code map must stay buildable. Pure Node, no database: `node --test tests/ci/`.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const run = (...args) => spawnSync(process.execPath, ["tools/codemap.mjs", ...args], { encoding: "utf8" });
const count = (stdout, key) => Number((stdout.match(new RegExp(`${key}=(\\d+)`)) || [])[1]);

function walk(dir, pred) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, pred));
    else if (pred(name)) out.push(full.split("\\").join("/"));
  }
  return out;
}

function section(doc, heading) {
  const lines = doc.split("\n");
  const idx = lines.findIndex((l) => l === `### ${heading}`);
  if (idx < 0) return null;
  const body = [];
  for (let j = idx + 1; j < lines.length && !/^#{2,3} /.test(lines[j]); j++) body.push(lines[j]);
  return body;
}

test("CODEMAP-1: --check exits 0 and reports section counts", () => {
  const r = run("--check");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /codemap --check OK/);
  for (const key of ["routes", "modules", "exports", "migrations", "tables", "web", "src", "tests", "workflows"]) {
    assert.ok(Number.isInteger(count(r.stdout, key)), `missing count ${key} in: ${r.stdout}`);
  }
  assert.ok(count(r.stdout, "routes") > 0, "no API routes found");
  assert.ok(count(r.stdout, "modules") > 0, "no server modules found");
});

test("CODEMAP-2: --check renders under the 150 KB limit", () => {
  const r = run("--check");
  assert.equal(r.status, 0, r.stderr);
  const bytes = count(r.stdout, "rendered");
  assert.ok(bytes > 0 && bytes < 150 * 1024, `rendered size out of range: ${bytes}`);
});

test("CODEMAP-3: the committed docs/CODEMAP.md is generated, not hand-written", () => {
  const doc = readFileSync("docs/CODEMAP.md", "utf8");
  assert.match(doc, /^# CODEMAP — generated code map/);
  assert.match(doc, /<!-- generated: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z -->/);
  assert.match(doc, /<!-- source-commit: [0-9a-f]{7,40}|unknown -->/);
});

test("CODEMAP-5 compact caps test refs at 20 and keeps path:line", () => {
  // A real test file with more than REF_CAP (20) repository references, so compact mode
  // must cap the list. The fixture is written for the run and removed afterwards.
  const fixture = join("tests", "ci", "codemap5-refs.mjs");
  const refs = walk("server", (n) => n.endsWith(".ts")).sort().slice(0, 21);
  assert.equal(refs.length, 21, "need 21 server files to build the ref fixture");
  writeFileSync(fixture, refs.map((f) => `export * from "../../${f}";`).join("\n") + "\n");
  try {
    const r = run("--stdout", "--compact");
    assert.equal(r.status, 0, r.stderr);
    const doc = r.stdout;
    const body = section(doc, fixture);
    assert.ok(body, `fixture section missing from compact codemap: ${fixture}`);
    const line = body.find((l) => l.startsWith("- references:"));
    assert.ok(line, "fixture references line missing");
    const more = /… \(\+(\d+) more\)$/.exec(line);
    assert.ok(more, `test refs not capped at 20: ${line.slice(0, 120)}`);
    const listed = line.slice("- references: ".length).replace(/ … \(\+\d+ more\)$/, "").split(", ");
    assert.equal(listed.length, 20, `expected 20 shown refs, got ${listed.length}`);
    assert.equal(Number(more[1]), 1, "expected exactly one hidden ref");
    // Entries that survive compaction still carry path:line.
    assert.match(doc, /^- `[^`]+` — server\/[^\s:]+:\d+$/m, "server exports lost path:line");
    assert.match(doc, /^- (GET|POST|PUT|PATCH|DELETE|ALL) \/api\/\S+ → server\/[^\s:]+:\d+$/m, "routes lost path:line");
  } finally {
    rmSync(fixture, { force: true });
  }
});

test("CODEMAP-6: synthetic large UI tree (60 web files + 300 test files) renders under limit with path:line", () => {
  // Simulate the UI branch growth: 60 distinct web files, 300 distinct test files.
  // The compact mode must hold the 150 KB limit while keeping path:line on all entries.
  // Files are created with unique names under web/ and tests/e2e/ and cleaned up after.
  const webFiles = [];
  const testFiles = [];
  try {
    for (let i = 0; i < 60; i++) {
      const name = `codemap6-ui-${i + 1}.js`;
      writeFileSync(join("web", name), `export function codemap6Foo${i + 1}() {}\n`);
      webFiles.push(join("web", name));
    }
    for (let i = 0; i < 300; i++) {
      const name = `codemap6-ui-${i + 1}.e2e.mjs`;
      writeFileSync(join("tests", "e2e", name), `import * as server from "../../server/app.ts";\ntest("dummy", () => {});\n`);
      testFiles.push(join("tests", "e2e", name));
    }

    const r = run("--check");
    assert.equal(r.status, 0, r.stderr);
    const bytes = count(r.stdout, "rendered");
    assert.ok(bytes > 0 && bytes < 150 * 1024, `rendered size out of range with UI tree: ${bytes}`);
    // Every entry still carries path:line - check with --stdout (no --compact so tighter can engage)
    const r2 = run("--stdout");
    assert.equal(r2.status, 0, r2.stderr);
    assert.match(r2.stdout, /^## Web UI \(web\/\)$/m, "web section missing");
    assert.match(r2.stdout, /^## Tests$/m, "tests section missing");
    // Check path:line is preserved for web exports
    assert.match(r2.stdout, /^- `[^`]+` — web\/codemap6-ui-\d+\.js:\d+$/m, "web exports lost path:line");
    // Check tighter compaction engaged when needed: note shows TIGHTER_SHOWN_CAP/TIGHTER_REF_CAP (3/6)
    assert.match(r2.stdout, /Compact mode: files with more than 20 exports or declarations show the first 3/m, "tighter shown cap not reflected");
    assert.match(r2.stdout, /test reference lists stop at 6\./m, "tighter ref cap not reflected");
  } finally {
    for (const f of webFiles) rmSync(f, { force: true });
    for (const f of testFiles) rmSync(f, { force: true });
  }
});
