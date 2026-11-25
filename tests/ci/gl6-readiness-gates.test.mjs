// GL6 (§6 gate tracker) — the live readiness gate list must stay machine-checkable.
// Pure Node, no database: `node --test tests/ci/gl6-readiness-gates.test.mjs`.
// Contract: every gate line in docs/PRODUCTION_READINESS.md §6 carries exactly one status
// token, a dated "as of" stamp, and a concrete evidence reference. GREEN claims need
// verifiable evidence (CI run id, PR, issue, test path, or a drill artifact).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const DOC = "docs/PRODUCTION_READINESS.md";
const STATUSES = ["GREEN", "AMBER", "BLOCKED", "PENDING"];

export function section6(markdown) {
  const start = markdown.indexOf("\n## 6. ");
  assert.notEqual(start, -1, "section '## 6. ' is missing from " + DOC);
  const rest = markdown.slice(start + 1);
  const next = rest.slice(4).search(/\n## \d/);
  return next === -1 ? rest : rest.slice(0, next + 4);
}

export function gateLines(body) {
  return body.split("\n").filter((line) => /^\s*-\s\[[ xX]\]\s/.test(line));
}

const doc = () => readFileSync(DOC, "utf8");

test("GL6-1: §6 exists and lists at least the seven mandatory gates", () => {
  const gates = gateLines(section6(doc()));
  assert.ok(gates.length >= 7, `expected >= 7 gate lines in §6, found ${gates.length}`);
});

test("GL6-2: every gate line carries exactly one status token", () => {
  for (const line of gateLines(section6(doc()))) {
    const found = STATUSES.filter((s) => line.includes(`[${s}]`));
    assert.equal(found.length, 1, `gate must carry exactly one of ${STATUSES.join("/")}: ${line.trim()}`);
  }
});

test("GL6-3: every gate line is stamped 'as of YYYY-MM-DD'", () => {
  for (const line of gateLines(section6(doc()))) {
    assert.match(line, /as of \d{4}-\d{2}-\d{2}/, `gate is missing a dated stamp: ${line.trim()}`);
  }
});

test("GL6-4: GREEN gates cite verifiable evidence, not prose", () => {
  const evidence = /(runs\/\d+|workflow run \d+|#\d+|tests\/[\w./-]+|infra\/[\w./-]+|docs\/[\w./-]+)/;
  for (const line of gateLines(section6(doc()))) {
    if (!line.includes("[GREEN]")) continue;
    assert.match(line, evidence, `GREEN gate has no evidence reference: ${line.trim()}`);
  }
});

test("GL6-5: a roll-up line states the pass/blocked counts for the section", () => {
  const body = section6(doc());
  assert.match(body, /\*\*Gate summary:\*\*/);
  assert.match(body, /\d+ GREEN, \d+ AMBER, \d+ BLOCKED, \d+ PENDING/);
  const tally = body.match(/(\d+) GREEN, (\d+) AMBER, (\d+) BLOCKED, (\d+) PENDING/);
  const gates = gateLines(body);
  for (const [i, status] of STATUSES.entries()) {
    const claimed = Number(tally[i + 1]);
    const actual = gates.filter((l) => l.includes(`[${status}]`)).length;
    assert.equal(claimed, actual, `summary says ${claimed} ${status} but ${actual} gate lines carry it`);
  }
});

test("GL6-6: §6 names no secret values", () => {
  const body = section6(doc());
  assert.doesNotMatch(body, /\b(sk-[A-Za-z0-9]{10,}|postgres(?:ql)?:\/\/[^\s`]+:[^\s`]+@|eyJ[A-Za-z0-9_-]{20,})/);
});
