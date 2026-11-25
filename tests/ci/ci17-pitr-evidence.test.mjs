// CI POLICY — S1-125 evidence pin (S1.12: "Üretim veritabanında PITR ve günlük/haftalık yedekleme
// ile geri yükleme doğrulaması zorunludur"). Pure Node, no database: `node --test tests/ci/`.
//
// S1-125 is a runbook/evidence clause, not a product feature: the drill itself is covered by
// tests/ci/ci7-restore-drill.test.mjs. What is missing is the point-in-time recovery (PITR) half of the
// sentence in the readiness gate list, and any test that keeps it from being deleted again. This file
// pins the wording, not a behaviour.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const READINESS = "docs/PRODUCTION_READINESS.md";
const RUNBOOK = "infra/runbooks/backup-restore.md";

const read = (path) => readFileSync(path, "utf8");

/** The "## 3. Backups and restore drill" section, up to the next "## " heading. */
export function section3(markdown) {
  const start = markdown.indexOf("\n## 3. ");
  assert.notEqual(start, -1, `section '## 3. ' is missing from ${READINESS}`);
  const rest = markdown.slice(start + 1);
  const next = rest.slice(4).search(/\n## \d/);
  return next === -1 ? rest : rest.slice(0, next + 4);
}

const PITR = /PITR|point-in-time/i;

test("S1-125a: the readiness gate list requires PITR next to the daily/weekly backup", () => {
  const body = section3(read("docs/PRODUCTION_READINESS.md"));
  assert.match(body, PITR, `${READINESS} §3 must require PITR for production databases`);
  assert.match(body, /daily/i, "§3 must keep the daily backup cadence");
  assert.match(body, /weekly/i, "§3 must keep the weekly cadence");
  assert.match(body, /restore/i, "§3 must keep the restore requirement");
});

test("S1-125b: the PITR requirement names a verification step and an owner-visible gate", () => {
  const body = section3(read("docs/PRODUCTION_READINESS.md"));
  assert.match(body, /verif/i, "the PITR item must state how it is verified, not only that it exists");
  assert.match(body, /S1-125/, "the PITR item must cite the clause it satisfies");
});

test("S1-125c: the restore runbook keeps the PITR path for a real incident", () => {
  const body = read("infra/runbooks/backup-restore.md");
  assert.match(body, PITR, `${RUNBOOK} must keep the provider PITR requirement`);
  assert.match(body, /zamana dönük geri yükleme|point-in-time/i,
    "the runbook must spell PITR out for the operator who has to use it at 3am");
  assert.match(body, /pg_dump/, "the runbook must keep the logical backup that does not depend on the provider");
});
