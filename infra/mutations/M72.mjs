// Mutation M72 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M72",
  "what": "DMC credit available balance ignores the open exposure: available reports the full limit instead of limit minus exposure",
  "expect": [
    "S1-030b"
  ],
  "tests": [
    "tests/server/dmc-credit.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "    available: row.credit_limit === null ? null : money(Number(row.credit_limit) - Number(exposure))",
      "    available: row.credit_limit === null ? null : money(Number(row.credit_limit))"
    ]
  ]
};
