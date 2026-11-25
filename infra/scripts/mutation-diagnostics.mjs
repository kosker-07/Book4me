// CI-13 (issue #598): a shard that ends as RUNNER_ERROR said only "ran 0 tests in Nms". The cause lives in
// the child's own output (OOM kill, a cancelled baseline, a full disk, a crashed tsx). mutation-check.mjs
// therefore prints the last 40 lines of the child's stdout+stderr plus its exit code or signal.
export const TAIL_LINES = 40;

/** Last `limit` non-trailing lines of the child output, CRLF normalised. */
export function childTail(out, limit = TAIL_LINES) {
  const lines = String(out ?? "").replace(/\r\n/g, "\n").trimEnd().split("\n");
  return lines.slice(-limit).join("\n");
}

/** One diagnostic block for a run that cannot be classified: how it exited and what the tail said. */
export function runnerErrorDetail(r, limit = TAIL_LINES) {
  const exit = r.signal ? `signal ${r.signal}` : `exit ${r.code ?? "none"}`;
  const tail = childTail(r.out, limit);
  return `child ${exit}; last ${limit} lines of stdout+stderr:\n${tail || "(no output)"}`;
}
