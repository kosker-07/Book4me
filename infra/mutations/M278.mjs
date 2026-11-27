// Mutation M278 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M278",
  "what": "An owner command is recorded as if a policy decided it: the audit no longer shows the owner's own command",
  "expect": [
    "S2-A3a-T08a"
  ],
  "tests": [
    "tests/server/atlas-owner-command.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/approvals.ts",
      "decided_actor = CASE WHEN $5::boolean THEN 'owner_command'",
      "decided_actor = CASE WHEN $5::boolean THEN 'atlas'"
    ]
  ]
}