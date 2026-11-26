import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const gate = fileURLToPath(new URL('../../infra/scripts/assert-no-skips.mjs', import.meta.url));

function check(tap) {
  return spawnSync(process.execPath, [gate], { input: tap, encoding: 'utf8' });
}

test('accepts a complete TAP report with zero skipped and todo tests', () => {
  const tap = 'TAP version 13\nok 1 - completed test\n1..1\n# todo 0\n# skipped 0\n';
  const result = check(tap);
  assert.equal(result.stdout, tap);
  assert.equal(result.status, 0, result.stderr);
});

test('fails on a skipped test and prints its name', () => {
  const result = check(
    'TAP version 13\nok 1 - requires a database # SKIP missing DATABASE_URL\n1..1\n# todo 0\n# skipped 1\n',
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /requires a database/);
});

test('fails on a todo test and prints its name', () => {
  const result = check(
    'TAP version 13\nnot ok 1 - pending coverage # TODO\n1..1\n# todo 1\n# skipped 0\n',
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /pending coverage/);
});

test('fails when a TAP report has no skipped/todo summary', () => {
  const result = check('TAP version 13\nok 1 - completed test\n');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing TAP summary/);
});

test('adds skipped and todo totals across TAP reports', () => {
  const result = check(
    'TAP version 13\n# skipped 4\n# todo 2\nTAP version 13\n# skipped 0\n# todo 0\n',
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /4 skipped, 2 todo/);
});
