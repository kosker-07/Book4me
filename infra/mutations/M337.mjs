export default {
  id: "M337",
  what: "Guide cash hand-over skips the open-balance guard, so the office can receipt more than the guide holds (S1-091e, S1-091f)",
  expect: ["S1-091e", "S1-091f"],
  tests: ["tests/server/tour-ops-2.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "        AND collected_minor - handed_over_minor >= $3::bigint",
      "        AND $3::bigint > 0"
    ]
  ]
};
