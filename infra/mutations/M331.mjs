// Mutation M331 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M331",
  "what": "Owner commands go through the agent policy again: the K3 limits are not skipped for the owner",
  "expect": [
    "S2-A3a-T08a",
    "S2-A3a-T08b"
  ],
  "tests": [
    "tests/server/atlas-owner-command.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/store.ts",
      "        automatic = commandSource === \"owner_command\"\n          ? (await applyOwnerCommand(db, id, a.commandText === undefined ? {} : { commandText: a.commandText })).auto\n          : (await applyAtlasPolicy(db, id)).auto;",
      "        automatic = (await applyAtlasPolicy(db, id)).auto;"
    ]
  ]
}
