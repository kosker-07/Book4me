// Mutation M280 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M280",
  "what": "Kural yokken dönüş alınış saati uçuş saatine düşer (S1-265)",
  "expect": [
    "S1-265d a departure with no airport-region value never falls back to the flight time"
  ],
  "tests": [
    "tests/server/transfer-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "  if (job.direction === \"departure\") return minutes === null ? null : new Date(at - minutes * 60_000).toISOString();",
      "  if (job.direction === \"departure\") return new Date(at - (minutes ?? 0) * 60_000).toISOString();"
    ]
  ]
};
