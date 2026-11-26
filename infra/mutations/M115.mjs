// Mutation M115 — GL5 (#415): the platform budget gate is bypassed, so a capped run still calls the model.
export default {
  "id": "M115",
  "what": "Platform budget gate ignored: a run past the token ceiling or EUR cap still calls the model",
  "expect": [
    "GL5-1",
    "GL5-1b",
    "GL5-5"
  ],
  "tests": [
    "tests/server/gl5-ai-budget-caps.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/runner.ts",
      "  if (budget.halted) {",
      "  if (false && budget.halted) {"
    ]
  ]
};
