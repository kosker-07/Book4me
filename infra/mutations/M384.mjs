// Mutation M384 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M384",
  "what": "Owner-only check guards approve only: a back-office role can reject a payout or credit item",
  "expect": [
    "MA1-T21"
  ],
  "tests": [
    "tests/server/ai-ma1.test.ts"
  ],
  "edits": [
    [
      "server/ai/approvals.ts",
      "  if (!opts.policyId && !approverAllowed(a, opts.role)) throw new Error(\"NOT_OWNER\");",
      "  if (decision === \"approve\" && !approverAllowed(a, opts.role)) throw new Error(\"NOT_OWNER\");"
    ]
  ]
};
