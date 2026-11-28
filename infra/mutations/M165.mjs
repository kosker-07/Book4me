// Mutation M165 — S1-195 (#654): the panel prices only the input tokens, so the cost indicator undercounts
// every run that produced an answer.
export default {
  "id": "M165",
  "what": "Cost indicator prices input tokens only: output tokens are billed as free, so today's cost is too low",
  "expect": [
    "S1-195b:"
  ],
  "tests": [
    "tests/server/ai-panel-indicator.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/center-routes.ts",
      "    const cost = aiCostEur(String(row.model), Number(tokens_in_today), Number(tokens_out_today));",
      "    const cost = aiCostEur(String(row.model), Number(tokens_in_today), 0);"
    ]
  ]
};
