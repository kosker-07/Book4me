// Mutation M295 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M295",
  "what": "Case escalation writes are no longer atomic: the level row commits before the timeline entry and the audit row, so a failing audit leaves the level marked as escalated",
  "expect": [
    "S1-185e"
  ],
  "tests": [
    "tests/server/crm4a-cases.test.ts"
  ],
  "edits": [
    [
      "server/crm/cases.ts",
      "      const done = await withTransaction<Escalation | null>(async client => {",
      "      const done = await (async (client: any) => {"
    ],
    [
      "server/crm/cases.ts",
      "      });\n      if (done) out.push(done);",
      "      })(db);\n      if (done) out.push(done);"
    ]
  ]
};
