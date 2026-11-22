// CODEMAP — the generated code map must stay buildable. Pure Node, no database: `node --test tests/ci/`.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const run = (...args) => spawnSync(process.execPath, ["tools/codemap.mjs", ...args], { encoding: "utf8" });
const count = (stdout, key) => Number((stdout.match(new RegExp(`${key}=(\\d+)`)) || [])[1]);

const ROOT = process.cwd();
const DECL_CAP = 10;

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

function section(doc, heading, parent) {
  const lines = doc.split("\n");
  let start = 0, end = lines.length;
  if (parent) {
    start = lines.findIndex((l) => l === parent);
    if (start < 0) return null;
    end = lines.findIndex((l, i) => i > start && /^## /.test(l));
    if (end < 0) end = lines.length;
  }
  let idx = -1;
  for (let i = start; i < end; i++) {
    if (lines[i] === `### ${heading}` || lines[i].startsWith(`### ${heading} (`)) { idx = i; break; }
  }
  if (idx < 0) return null;
  const body = [];
  for (let j = idx + 1; j < end; j++) {
    if (/^#{2,3} /.test(lines[j])) break;
    body.push(lines[j]);
  }
  return { heading: lines[idx], body };
}

const ROUTE_RE = /\.(get|post|put|patch|delete)\(\s*["'`](\/api\/[^"'`]*)["'`]/g;
const EXPORT_RE = /^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/;
const ABSTRACT_RE = /^export\s+abstract\s+class\s+([A-Za-z0-9_$]+)/;
const TOP_DECL_RE = /^(?:export\s+)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/;
const PROP_RE = /^(?:export\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/;

function declCount(file) {
  let n = 0;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (TOP_DECL_RE.test(line)) n++;
    else if (PROP_RE.test(line)) n++;
  }
  return n;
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

test("CODEMAP-4: rendered map leaves real headroom (< 140 KB)", () => {
  const r = run("--check");
  assert.equal(r.status, 0, r.stderr);
  const rendered = count(r.stdout, "rendered");
  assert.ok(rendered > 0 && rendered < 140 * 1024, `too little headroom: ${rendered} bytes`);
});

test("CODEMAP-5: routes and server modules survive, web/src lists are capped", () => {
  const r = run("--stdout");
  assert.equal(r.status, 0, r.stderr);
  const doc = r.stdout;
  assert.match(doc, /^# CODEMAP — generated code map/);

  const serverFiles = walk("server", (n) => n.endsWith(".ts"));

  // Every API route stays listed with its file:line.
  for (const file of serverFiles) {
    const text = readFileSync(file, "utf8");
    const offs = [];
    let idx = 0;
    for (const l of text.split(/\r?\n/)) { offs.push(idx); idx += l.length + 1; }
    const lineOf = (pos) => {
      let lo = 0, hi = offs.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offs[mid] <= pos) lo = mid; else hi = mid - 1; }
      return lo + 1;
    };
    ROUTE_RE.lastIndex = 0;
    let m;
    while ((m = ROUTE_RE.exec(text))) {
      const entry = `- ${m[1].toUpperCase()} ${m[2]} → ${file}:${lineOf(m.index)}`;
      assert.ok(doc.includes(entry), `route missing from codemap: ${entry}`);
    }
  }

  // Every server module stays listed with all of its exports at path:line.
  for (const file of serverFiles) {
    const sec = section(doc, file, "## Server modules");
    assert.ok(sec, `server module missing from codemap: ${file}`);
    readFileSync(file, "utf8").split(/\r?\n/).forEach((line, i) => {
      const m = EXPORT_RE.exec(line) || ABSTRACT_RE.exec(line);
      if (!m) return;
      const entry = `- \`${m[1]}\` — ${file}:${i + 1}`;
      assert.ok(sec.body.includes(entry), `export missing from codemap: ${entry}`);
    });
  }

  // web/ and src/ files list at most DECL_CAP entries and state the real count.
  for (const dir of ["web", "src"]) {
    for (const file of walk(dir, (n) => n.endsWith(".js") || n.endsWith(".mjs"))) {
      const parent = dir === "web" ? "## Web UI (web/)" : "## Demo app (src/)";
      const sec = section(doc, file, parent);
      assert.ok(sec, `${dir} file missing from codemap: ${file}`);
      const total = declCount(file);
      const suffix = sec.heading.slice(`### ${file}`.length).trim();
      const hm = /^\((\d+) declarations(?: — first (\d+) shown)?\)$/.exec(suffix);
      assert.ok(hm, `missing count line for ${file}: ${sec.heading}`);
      assert.equal(Number(hm[1]), total, `wrong declaration count for ${file}`);
      if (total > DECL_CAP) assert.equal(Number(hm[2]), DECL_CAP, `cap not stated for ${file}`);
      else assert.equal(hm[2], undefined, `unexpected cap for ${file}`);
      const shown = sec.body.filter((l) => /^- `[^`]+` — .*:\d+$/.test(l)).length;
      assert.equal(shown, Math.min(total, DECL_CAP), `wrong number of entries for ${file}`);
    }
  }
});
