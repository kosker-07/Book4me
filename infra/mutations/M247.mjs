// Mutation M247 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M247",
  "what": "Geçersiz durum geçişi reddedilmez (S1-266)",
  "expect": [
    "S1-266 status transitions are enforced and written to history"
  ],
  "tests": [
    "tests/server/transfer-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "    if (!TRANSITIONS[job.status]!.includes(status)) throw httpError(409, \"INVALID_TRANSITION\", { from: job.status, to: status });",
      "    if (false) throw httpError(409, \"INVALID_TRANSITION\", { from: job.status, to: status });"
    ]
  ]
};
