// Mutation M376 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M376",
  "what": "The owner command is not bound to the typed text: a tool call whose action or target came from mail or chat can ride the owner path",
  "expect": [
    "S2-A3a-T08d",
    "S2-A3a-T08f"
  ],
  "tests": [
    "tests/server/atlas-owner-command.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/atlas-policy.ts",
      "    if (typeof opts.commandText === \"string\") {\n      const parsed = parseOwnerCommand(opts.commandText);\n      const namedAgencyIds = await namedAgencies(db, opts.commandText);\n      if (!commandBinds(a.action, payload, parsed, namedAgencyIds)) return { auto: false, reason: \"COMMAND_MISMATCH\" };\n    }",
      "    // mutation: text binding removed"
    ]
  ]
}
