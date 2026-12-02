#!/usr/bin/env node
// Generates docs/CODEMAP.md: a deterministic map of the repository, so a worker can
// find the file and line of a symbol without re-reading the whole codebase.
// Plain regex parsing on purpose — no dependencies, no TypeScript parser, no AI.
//
//   node tools/codemap.mjs           write docs/CODEMAP.md
//   node tools/codemap.mjs --check   print counts and exit 0 (used by CI)
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from "node:fs";
import { join, relative, resolve, dirname, posix } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs", "CODEMAP.md");
const SIZE_LIMIT = 150 * 1024;
// Compact mode is the fallback when the full map would break the size budget. It keeps
// path:line for every entry it shows and shortens only the per-file lists.
const LIST_CAP = 20;
const SHOWN_CAP = 10;
const REF_CAP = 20;
// Second, tighter compact step: applied only when the first compact render is still
// over SIZE_LIMIT. Every kept entry still carries path:line.
const TIGHTER_SHOWN_CAP = 3;
const TIGHTER_REF_CAP = 6;
const TIGHTER_TABLE_CAP = 3; // cap tables listed per migration in tighter mode

const rel = (p) => relative(ROOT, p).split("\\").join("/");

function walk(dir, filter) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full, filter));
    else if (filter(name)) out.push(full);
  }
  return out;
}

const lines = (file) => readFileSync(file, "utf8").split(/\r?\n/);
const clip = (s, n = 120) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// ---------------------------------------------------------------- API routes
const ROUTE_RE = /\.(get|post|put|patch|delete)\(\s*["'`](\/api\/[^"'`]*)["'`]/g;

function apiRoutes() {
  const files = walk(join(ROOT, "server"), (n) => n.endsWith(".ts")).sort();
  const byFile = new Map();
  for (const file of files) {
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
      const entry = `${m[1].toUpperCase()} ${m[2]} → ${rel(file)}:${lineOf(m.index)}`;
      if (!byFile.has(rel(file))) byFile.set(rel(file), []);
      byFile.get(rel(file)).push(entry);
    }
  }
  return byFile;
}

// ------------------------------------------------------------ server modules
function serverModules() {
  const files = walk(join(ROOT, "server"), (n) => n.endsWith(".ts")).sort();
  const out = new Map();
  for (const file of files) {
    const exports = [];
    lines(file).forEach((line, i) => {
      const m = /^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z0-9_$]+)/.exec(line)
        || /^export\s+abstract\s+class\s+([A-Za-z0-9_$]+)/.exec(line);
      if (m) exports.push({ name: m[1], line: i + 1 });
    });
    out.set(rel(file), exports);
  }
  return out;
}

// ------------------------------------------------------------------ database
const COLUMN_SKIP = /^(primary|constraint|unique|foreign|check|exclude|like|key)\b/i;

function migrations() {
  const dir = join(ROOT, "server", "migrations");
  const files = readdirSync(dir).filter((n) => n.endsWith(".sql")).sort();
  const perFile = new Map();
  const tableIndex = new Map();

  const touch = (table, file) => {
    if (!tableIndex.has(table)) tableIndex.set(table, new Set());
    tableIndex.get(table).add(file);
  };

  for (const name of files) {
    const file = join(dir, name);
    const text = readFileSync(file, "utf8");
    const tables = new Map(); // table -> { columns:Set, alters:Set }
    const entry = (table) => {
      if (!tables.has(table)) tables.set(table, { columns: new Set(), alters: new Set() });
      return tables.get(table);
    };

    // CREATE TABLE blocks: capture columns until the closing parenthesis at column 0.
    const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_."]+)\s*\(([\s\S]*?)\n\s*\);/gi;
    let m;
    while ((m = createRe.exec(text))) {
      const table = m[1].replace(/"/g, "");
      const e = entry(table);
      touch(table, name);
      for (const raw of m[2].split(/\r?\n/)) {
        const col = raw.trim();
        if (!col || COLUMN_SKIP.test(col)) continue;
        const cm = /^"?([A-Za-z_][A-Za-z0-9_]*)"?/.exec(col);
        if (cm) e.columns.add(cm[1]);
      }
    }

    // ALTER TABLE ... ADD COLUMN / ADD CONSTRAINT / DROP COLUMN
    const alterRe = /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?([A-Za-z0-9_."]+)([^;]*);/gi;
    while ((m = alterRe.exec(text))) {
      const table = m[1].replace(/"/g, "");
      touch(table, name);
      const e = entry(table);
      const body = m[2];
      const addCol = /ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
      let a;
      while ((a = addCol.exec(body))) e.columns.add(a[1]);
      const dropCol = /DROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
      while ((a = dropCol.exec(body))) e.alters.add(`-${a[1]}`);
      const addCon = /ADD\s+(?:CONSTRAINT\s+"?([A-Za-z0-9_]+)"?)?\s*(PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK|EXCLUDE)/gi;
      while ((a = addCon.exec(body))) e.alters.add(a[1] ? `+constraint ${a[1]}` : `+${a[2].replace(/\s+/g, "_").toLowerCase()}`);
    }

    // CREATE [UNIQUE] INDEX ... ON table
    const idxRe = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([A-Za-z0-9_]+)"?\s+ON\s+"?([A-Za-z0-9_]+)"?/gi;
    while ((m = idxRe.exec(text))) {
      touch(m[2], name);
      entry(m[2]).alters.add(`+index ${m[1]}`);
    }

    perFile.set(name, tables);
  }

  return { perFile, tableIndex };
}

// ---------------------------------------------------- web UI and demo (src)
const TOP_DECL_RE = /^(?:export\s+)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/;

const PROP_RE = /^(?:export\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/;

function topLevelDecls(dir) {
  const files = walk(join(ROOT, dir), (n) => n.endsWith(".js") || n.endsWith(".mjs")).sort();
  const out = new Map();
  for (const file of files) {
    const decls = [];
    const views = new Set();
    lines(file).forEach((line, i) => {
      const m = TOP_DECL_RE.exec(line);
      if (m) decls.push({ name: m[1], line: i + 1 });
      else {
        const p = PROP_RE.exec(line);
        if (p) decls.push({ name: `${p[1]}.${p[2]}`, line: i + 1 });
      }
      for (const vm of line.matchAll(/B4M\.(v[A-Za-z0-9_]+)/g)) views.add(vm[1]);
    });
    out.set(rel(file), { decls, views: [...views].sort() });
  }
  return out;
}

// --------------------------------------------------------------------- tests
const REPO_PREFIX = /^(?:server|web|src|tests|tools|infra|docs)\//;

function tests() {
  const files = walk(join(ROOT, "tests"), (n) => /\.(ts|js|mjs)$/.test(n)).sort();
  const out = new Map();
  const EXTS = ["", ".ts", ".js", ".mjs", ".tsx", ".jsx"];
  // Resolve a repo-relative spec to the real file path (or null). Directories are skipped:
  // a worker needs a file it can open.
  const resolveFile = (spec) => {
    const base = resolve(ROOT, spec);
    for (const ext of EXTS) {
      const candidate = base + ext;
      if (existsSync(candidate) && statSync(candidate).isFile()) return rel(candidate);
    }
    return null;
  };
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const refs = new Set();
    for (const m of text.matchAll(/(?:from|import|require)\s*\(?\s*["']([^"']+)["']/g)) {
      if (!m[1].startsWith(".")) continue;
      const found = resolveFile(posix.normalize(posix.join(posix.dirname(rel(file)), m[1])));
      if (found) refs.add(found);
    }
    // Repo-relative paths quoted anywhere in the test (fixtures, scripts, expected files).
    for (const m of text.matchAll(/["'`]([A-Za-z0-9_./-]+)["'`]/g)) {
      const repoRel = m[1].replace(/^(?:\.\.\/)+/, "");
      if (!REPO_PREFIX.test(repoRel)) continue;
      const found = resolveFile(repoRel);
      if (found) refs.add(found);
    }
    out.set(rel(file), [...refs].sort());
  }
  return out;
}

// ----------------------------------------------------------------- workflows
function workflows() {
  const dir = join(ROOT, ".github", "workflows");
  if (!existsSync(dir)) return new Map();
  const out = new Map();
  for (const name of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    const text = readFileSync(join(dir, name), "utf8");
    const nameM = /^name:\s*(.+)$/m.exec(text);
    const triggers = [];
    const onIdx = text.search(/^on:\s*$/m);
    if (onIdx >= 0) {
      const tail = text.slice(onIdx).split(/\r?\n/).slice(1);
      for (const line of tail) {
        if (!line.trim()) continue;
        if (!/^\s/.test(line)) break;
        const tm = /^\s{2}([A-Za-z0-9_-]+):/.exec(line);
        if (tm) triggers.push(tm[1]);
      }
    }
    const actions = [];
    const commands = [];
    const wfLines = text.split(/\r?\n/);
    for (let i = 0; i < wfLines.length; i++) {
      const line = wfLines[i];
      const uses = /^\s*uses:\s*(\S+)/.exec(line);
      if (uses) { actions.push(uses[1]); continue; }
      const run = /^(\s*)run:\s*(.*)$/.exec(line);
      if (!run) continue;
      const indent = run[1].length;
      const value = run[2].trim();
      if (value && value !== "|" && value !== ">" && !/^[|>][-+]?$/.test(value)) { commands.push(value); continue; }
      // Block scalar: take the first non-empty, non-comment line of the block.
      for (let j = i + 1; j < wfLines.length; j++) {
        const next = wfLines[j];
        if (!next.trim()) continue;
        if (next.search(/\S/) <= indent) break;
        const body = next.trim();
        if (!body.startsWith("#")) { commands.push(body); break; }
      }
    }
    out.set(rel(join(dir, name)), {
      name: nameM ? nameM[1].trim() : name,
      triggers: [...new Set(triggers)].sort(),
      actions: [...new Set(actions)].sort(),
      commands: [...new Set(commands)].map((c) => clip(c, 100)),
    });
  }
  return out;
}

// -------------------------------------------------------------------- render
function build({ compact, tighter }) {
  const routes = apiRoutes();
  const modules = serverModules();
  const { perFile: migs, tableIndex } = migrations();
  const web = topLevelDecls("web");
  const src = topLevelDecls("src");
  const testRefs = tests();
  const wfs = workflows();

  const shownCap = tighter ? TIGHTER_SHOWN_CAP : SHOWN_CAP;
  const refCap = tighter ? TIGHTER_REF_CAP : REF_CAP;

  const sha = (() => {
    try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(); }
    catch { return "unknown"; }
  })();
  const generated = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  const L = [];
  L.push("# CODEMAP — generated code map", "");
  L.push("<!-- generated: " + generated + " -->");
  L.push("<!-- source-commit: " + sha + " -->");
  L.push("");
  L.push("> Generated by `tools/codemap.mjs`. Do not edit by hand. Every entry is `path:line`.");
  L.push("> Find the symbol here, then open only the file and line it points to.");
  L.push("");

  // 1. API routes
  L.push("## API routes", "", `${[...routes.values()].reduce((n, a) => n + a.length, 0)} routes.`, "");
  for (const [file, entries] of [...routes.entries()].sort()) {
    L.push(`### ${file}`, "");
    for (const e of entries.sort()) L.push(`- ${e}`);
    L.push("");
  }

  // 2. Server modules
  L.push("## Server modules", "", "Exported functions, consts, classes, types and interfaces.", "");
  for (const [file, exports] of [...modules.entries()].sort()) {
    const many = compact && exports.length > LIST_CAP;
    const shown = many ? exports.slice(0, shownCap) : exports;
    const label = many
      ? ` (${exports.length} exports — first ${shownCap} shown, function list capped for size)`
      : exports.length ? ` (${exports.length})` : "";
    L.push(`### ${file}${label}`, "");
    if (!exports.length) L.push("- _no named exports_");
    for (const e of shown) L.push(`- \`${e.name}\` — ${file}:${e.line}`);
    L.push("");
  }

  // 3. DB
  L.push("## Database (server/migrations)", "", `${migs.size} migration files.`, "");
  const tableCap = tighter ? TIGHTER_TABLE_CAP : Infinity;
  for (const [file, tables] of [...migs.entries()].sort()) {
    const tableEntries = [...tables.entries()].sort();
    const cappedTables = tableEntries.slice(0, tableCap);
    const hiddenTables = tableEntries.length - tableCap;
    L.push(`### ${file}`, "");
    if (!tables.size) L.push("- _no schema changes detected_");
    for (const [table, info] of cappedTables) {
      const cols = [...info.columns].sort();
      const alters = [...info.alters].sort();
      const parts = [];
      if (cols.length) parts.push(`columns: ${cols.join(", ")}`);
      if (alters.length) parts.push(`other: ${alters.join(", ")}`);
      L.push(`- \`${table}\` — ${parts.join("; ") || "referenced"}`);
    }
    if (hiddenTables > 0) L.push(`- _${hiddenTables} more tables in ${file} (tighter compact step)_`);
    L.push("");
  }
  L.push("### Table → migrations that touch it", "");
  for (const [table, files] of [...tableIndex.entries()].sort()) {
    L.push(`- \`${table}\`: ${[...files].sort().join(", ")}`);
  }
  L.push("");

  // 4. Web UI + demo — keep every file listed; tighter only caps declarations per file.
  for (const [title, map] of [["Web UI (web/)", web], ["Demo app (src/)", src]]) {
    L.push(`## ${title}`, "", "Top-level declarations; view names where present.", "");
    const entries = [...map.entries()].sort();
    for (const [file, info] of entries) {
      const many = tighter ? info.decls.length > shownCap : compact && info.decls.length > LIST_CAP;
      const shown = many ? info.decls.slice(0, shownCap) : info.decls;
      const label = many ? ` (${info.decls.length} declarations — first ${shownCap} shown)` : "";
      L.push(`### ${file}${label}`, "");
      if (info.views.length) L.push(`- views: ${info.views.join(", ")}`);
      for (const d of shown) L.push(`- \`${d.name}\` — ${file}:${d.line}`);
      if (!info.decls.length && !info.views.length) L.push("- _no top-level declarations_");
      L.push("");
    }
  }

  // 5. Tests
  L.push("## Tests", "", "Each test file → repository files it imports or names.", "");
  for (const [file, refs] of [...testRefs.entries()].sort()) {
    L.push(`### ${file}`, "");
    const capped = compact && refs.length > refCap ? refs.slice(0, refCap) : refs;
    const hidden = refs.length - capped.length;
    L.push(refs.length
      ? `- references: ${capped.join(", ")}${hidden ? ` … (+${hidden} more)` : ""}`
      : "- _no repository imports_");
    L.push("");
  }

  // 6. Workflows
  L.push("## Workflows (.github/workflows)", "", "Name, triggers and what each runs.", "");
  for (const [file, wf] of [...wfs.entries()].sort()) {
    L.push(`### ${file}`, "");
    L.push(`- name: ${wf.name}`);
    L.push(`- triggers: ${wf.triggers.join(", ") || "(none detected)"}`);
    if (wf.actions.length) L.push(`- actions: ${wf.actions.join(", ")}`);
    for (const c of wf.commands) L.push(`- runs: ${c}`);
    L.push("");
  }

  const body = L.join("\n");
  const counts = {
    routes: [...routes.values()].reduce((n, a) => n + a.length, 0),
    routeFiles: routes.size,
    modules: modules.size,
    exports: [...modules.values()].reduce((n, a) => n + a.length, 0),
    migrations: migs.size,
    tables: tableIndex.size,
    webFiles: web.size,
    srcFiles: src.size,
    tests: testRefs.size,
    workflows: wfs.size,
  };
  return { body, counts, sha, generated };
}

const mode = process.argv.includes("--check")
  ? "check"
  : process.argv.includes("--stdout") ? "stdout" : "write";
// --compact forces the compact render even when the full map still fits; tests use it.
const forceCompact = process.argv.includes("--compact");

try {
  let out = build({ compact: false });
  let tighterUsed = false;
  if (forceCompact || Buffer.byteLength(out.body) > SIZE_LIMIT) {
    out = build({ compact: true });
    // --compact is a test-only override requesting pure compact mode (REF_CAP=20);
    // the tighter fallback is a production safety net and is not applied under it.
    if (!forceCompact && Buffer.byteLength(out.body) > SIZE_LIMIT) {
      out = build({ compact: true, tighter: true });
      tighterUsed = true;
    }
    const shownCap = tighterUsed ? TIGHTER_SHOWN_CAP : SHOWN_CAP;
    const refCap = tighterUsed ? TIGHTER_REF_CAP : REF_CAP;
    out.body = out.body.replace(
      "Every entry is `path:line`.",
      "Every entry is `path:line`. Compact mode: files with more than " + LIST_CAP + " exports or declarations show the first " +
      shownCap + ", and test reference lists stop at " + refCap + "."
    );
  }
  if (mode === "check") {
    const c = out.counts;
    console.log("codemap --check OK");
    console.log(`routes=${c.routes} (files ${c.routeFiles}) modules=${c.modules} exports=${c.exports}`);
    console.log(`migrations=${c.migrations} tables=${c.tables} web=${c.webFiles} src=${c.srcFiles} tests=${c.tests} workflows=${c.workflows}`);
    console.log(`rendered=${out.body.length} bytes`);
    process.exit(0);
  }
  if (mode === "stdout") {
    process.stdout.write(out.body);
  } else {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, out.body);
    const c = out.counts;
    console.log(`wrote ${rel(OUT)} (${out.body.length} bytes, sha ${out.sha})`);
    console.log(`routes=${c.routes} modules=${c.modules} exports=${c.exports} migrations=${c.migrations} tables=${c.tables} tests=${c.tests}`);
  }
} catch (err) {
  console.error("codemap failed:", err && err.stack ? err.stack : err);
  process.exit(1);
}
