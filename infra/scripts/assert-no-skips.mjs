import { createInterface } from 'node:readline';
import { PassThrough } from 'node:stream';

const report = new PassThrough();
const lines = createInterface({ input: report, crlfDelay: Infinity });
process.stdin.pipe(process.stdout, { end: false });
process.stdin.pipe(report);

const totals = new Map();
const flaggedTests = [];
for await (const line of lines) {
  const summary = /^# (skipped|todo) (\d+)$/.exec(line);
  if (summary) {
    const [, kind, count] = summary;
    totals.set(kind, (totals.get(kind) ?? 0) + Number(count));
  }
  if (/^\s*(?:not )?ok \d+ - .* # (?:SKIP|TODO)(?:\s|$)/i.test(line)) {
    flaggedTests.push(line.trim());
  }
}

if (!totals.has('skipped') || !totals.has('todo')) {
  console.error('Zero-skip gate: missing TAP summary (# skipped and # todo).');
  process.exitCode = 1;
} else if (totals.get('skipped') > 0 || totals.get('todo') > 0 || flaggedTests.length > 0) {
  console.error(`Zero-skip gate: ${totals.get('skipped')} skipped, ${totals.get('todo')} todo.`);
  for (const test of flaggedTests) {
    console.error(test);
  }
  process.exitCode = 1;
}
