// Mutation M372 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M372",
  "what": "ATLAS findRecord riski TOOL_RISKS listesinden çıkarılınca owner assistant INVALID_TOOL_RISK ile kurulamaz",
  "expect": [
    "S2-A3a-T20: the owner assistant builds through runner with findRecord in its tool list"
  ],
  "tests": [
    "tests/server/ai-owner.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/registry.ts",
      "  findRecord: \"low\",\n",
      ""
    ]
  ]
};
