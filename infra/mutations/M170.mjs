// Mutation M170 — S1-192 (#663): the panel record lookup drops the owning-agency predicate, so a
// sub-agency can read another sub-agency's or another DMC's record.
export default {
  "id": "M170",
  "what": "Panel record lookup ignores the owning agency and serves any booking by id",
  "expect": [
    "S1-192a"
  ],
  "tests": [
    "tests/server/ai-panel-scope-s1-191-193.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/owner-routes.ts",
      "  const row=(await pool.query(`SELECT id FROM ${scope.table} WHERE id=$1 AND ${scope.column}=$2`,[recordId,agencyId])).rows[0];",
      "  const row=(await pool.query(`SELECT id FROM ${scope.table} WHERE id=$1`,[recordId])).rows[0];"
    ]
  ]
};
