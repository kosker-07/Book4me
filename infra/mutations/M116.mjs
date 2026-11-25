// Mutation M116 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M116",
  "what": "SLA escalation without an assignee never reaches the DMC owner: a breached case with no assignee is skipped",
  "expect": [
    "S1-185b"
  ],
  "tests": [
    "tests/server/crm4c-case-coverage.test.ts"
  ],
  "edits": [
    [
      "server/crm/cases.ts",
      "      const target = r.manager_id ?? ownerId;",
      "      const target = r.manager_id ?? null;"
    ]
  ]
};
