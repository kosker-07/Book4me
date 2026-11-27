// Mutation M302 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M302",
  "what": "Transfer cancellation penaltyType is no longer checked, so 'percentage' passes as percent (S1-202)",
  "expect": [
    "S1-202 e each policy field is bound: free window integer >= 0, penalty type in the two SQL values, value > 0"
  ],
  "tests": [
    "tests/server/tr2a-transfer-contracts.test.ts"
  ],
  "edits": [
    [
      "server/validation.ts",
      "  if (needsPenalty || has(\"penaltyType\")) {\n    if (p.penaltyType !== \"percent\" && p.penaltyType !== \"nights\") errors[key(\"penaltyType\")] = \"NIGHTS_OR_PERCENT\";\n  }",
      ""
    ]
  ]
};
