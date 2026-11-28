export default {
  id: "M336",
  what: "Departure lookup drops the owner scope, so a foreign departure answers instead of 404 (S1-091b)",
  expect: ["S1-091b"],
  tests: ["tests/server/tour-ops-2.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      " WHERE d.id = $1 AND ($2::uuid IS NULL OR t.owner_agency_id = $2::uuid)`;",
      " WHERE d.id = $1 AND ($2::uuid IS NULL OR true)`;"
    ]
  ]
};
