// Mutation M117 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M117",
  "what": "Case assignee tenant scope dropped: a case accepts an assignee from another DMC, so escalation can leave the book",
  "expect": [
    "S1-185a"
  ],
  "tests": [
    "tests/server/crm4c-case-coverage.test.ts"
  ],
  "edits": [
    [
      "server/crm/cases.ts",
      "        WHERE u.id = $1 AND (ua.id = $2 OR ua.parent_agency_id = $2)`, [b.assigneeId, buyerAgency])).rows[0];",
      "        WHERE u.id = $1 AND $2::uuid IS NOT NULL`, [b.assigneeId, buyerAgency])).rows[0];"
    ]
  ]
};
