// Mutation M255 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M255",
  "what": "Transfer satışında kredi limiti kontrolü atlanır",
  "expect": [
    "S1-261c a transfer sale over the credit limit waits for approval like a hotel sale"
  ],
  "tests": [
    "tests/server/trf-sale-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-sale-routes.ts",
      "    const awaitingApproval = await creditExceeded(client, agencyId, total, fx.payment.eurPerUnit);",
      "    const awaitingApproval = false;"
    ]
  ]
};
