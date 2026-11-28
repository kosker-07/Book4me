// Mutation M330 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M330",
  "what": "An applied owner command is audited as a policy action: source: owner_command is lost",
  "expect": [
    "S2-A3a-T08a"
  ],
  "tests": [
    "tests/server/atlas-owner-command.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/atlas-policy.ts",
      "const detail = { approvalId, actionClass, action: a.action, source: \"owner_command\", undoId: id, impact, emergencyStop };",
      "const detail = { approvalId, actionClass, action: a.action, source: \"policy\", undoId: id };"
    ]
  ]
}
