// Mutation M332 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M332",
  "what": "Every run is recorded as a tool call: the owner's command stops being its own approval",
  "expect": [
    "S2-A3a-T08d"
  ],
  "tests": [
    "tests/server/atlas-owner-command.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/runtime.ts",
      "commandSource: input.ownerCommand === true ? \"owner_command\" : \"tool\", ...(input.commandText === undefined",
      "commandSource: \"tool\", ...(amountEur === undefined"
    ]
  ]
}
