// Mutation M17 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M17",
  "what": "Yayın hedefi alt acente şartını kaldır",
  "expect": [
    "C2"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/dmc-credit.integration.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "  if (!target || target.type !== \"sub\" || !target.active) throw httpError(400, \"TARGET_MUST_BE_ACTIVE_SUB_AGENCY\");",
      "  if (!target) throw httpError(400, \"TARGET_MUST_BE_ACTIVE_SUB_AGENCY\");"
    ]
  ]
};
