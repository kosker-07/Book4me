// Mutation M180 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M180",
  "what": "A loss-making action is queued without the warning that reaches the owner: the model is never told the action loses money or is owner-only",
  "expect": [
    "S1-204"
  ],
  "tests": [
    "tests/server/ai-ma2-management-assistant.test.ts"
  ],
  "edits": [
    [
      "server/ai/runtime.ts",
      "          const ownerNote = ownerOnly ? \" WARNING: loss-making action; only the owner may approve it.\" : \"\";",
      "          const ownerNote = \"\"; // (mutant) M180: loss warning dropped"
    ]
  ]
};
